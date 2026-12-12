import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { MAILPIT_URL, PLATFORM_URL, TENANT, unique } from './support/env';

/**
 * The admin side of the customer portal (root docs/29 §5.4–5.6): the Portal
 * box on a contact, Settings > Public profile, and an adaptable space.
 *
 * Two tests go beyond the CRM: the invitation is delivered by the customer
 * platform (:8010) through its Mailpit (:8025), and the profile lands in the
 * platform's directory. Both are reached from Node, never from the page, and
 * are skipped, saying so, when the platform is not running. The CRM's outbox
 * is delivered by Horizon on the `platform` queue, so each is polled.
 */
const run = unique();
let api: Api;
let platformUp = false;

const reachable = async (url: string): Promise<boolean> => {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(3000) })).status < 500;
  } catch {
    return false;
  }
};

/** How many e-mails Mailpit holds for this address. */
const inbox = async (address: string): Promise<number> => {
  const response = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}&limit=50`);
  if (!response.ok) return 0;
  const body = await response.json() as { messages?: { To?: { Address: string }[] }[] };
  return (body.messages ?? []).filter(m => (m.To ?? []).some(to => to.Address.toLowerCase() === address.toLowerCase())).length;
};

test.beforeAll(async () => {
  api = await Api.owner();
  platformUp = await reachable(`${PLATFORM_URL}/v1/directory`) && await reachable(`${MAILPIT_URL}/api/v1/messages?limit=1`);
});

test.afterAll(async () => {
  await api.dispose();
});

test('a contact is invited from the Portal box, and the invitation e-mail arrives', async ({ page }) => {
  test.skip(!platformUp, `the customer platform (${PLATFORM_URL}) or its Mailpit (${MAILPIT_URL}) is not running`);

  const email = `portal-${run}@example.test`;
  const contact = (await api.call('POST', '/contacts', { name: `Invitee ${run}`, email })).data;

  await page.goto(`/contacts/${contact.id}`);
  const box = page.getByTestId('contact-portal');
  await expect(box).toHaveAttribute('data-state', 'none');

  await page.getByTestId('portal-invite').click();
  await expect(box).toHaveAttribute('data-state', 'invited');
  await expect(page.getByTestId('portal-status')).toHaveAttribute('data-state', 'invited');

  const portal = (await api.call('GET', `/contacts/${contact.id}`)).data.portal;
  expect(portal.status).toBe('invited');
  expect(portal.invited_at).toBeTruthy();

  await expect.poll(() => inbox(email), { timeout: 60_000, intervals: [1_000, 2_000, 3_000] }).toBeGreaterThan(0);

  // Every invitation is a new one, so sending another asks first.
  await page.getByTestId('portal-invite').click();
  await expect(page.getByTestId('portal-confirm')).toBeVisible();
  await page.getByTestId('portal-confirm-ok').click();
  await expect(page.getByTestId('portal-confirm')).toBeHidden();
  await expect(page.getByTestId('portal-error')).toBeHidden();
  await expect(box).toHaveAttribute('data-state', 'invited');
});

test('a contact without an e-mail cannot be invited, and the Portal box says why', async ({ page }) => {
  const contact = (await api.call('POST', '/contacts', { name: `No mail ${run}` })).data;

  await page.goto(`/contacts/${contact.id}`);
  await page.getByTestId('portal-invite').click();

  await expect(page.getByTestId('portal-error')).toBeVisible();
  await expect(page.getByTestId('contact-portal')).toHaveAttribute('data-state', 'none');
  expect((await api.call('GET', `/contacts/${contact.id}`)).data.portal.invited_at).toBeNull();
});

test('the public profile is published from Settings and appears in the directory', async ({ page }) => {
  test.skip(!platformUp, `the customer platform (${PLATFORM_URL}) is not running`);

  const name = `E2E venue ${run}`;

  await page.goto('/settings/public-profile');
  await page.getByTestId('profile-listed').locator('input').check();
  await page.getByTestId('profile-name').locator('input').fill(name);
  // A suggestion typed as its key is stored as that key, in any language.
  await page.getByTestId('profile-kind').locator('input').fill('venues');
  await page.getByTestId('profile-kind').locator('input').press('Tab');
  await page.getByTestId('profile-description').locator('textarea').first().fill('Rooftop terrace for up to 200 guests.');
  await page.getByTestId('profile-city').locator('input').fill('Lisboa');
  await page.getByTestId('profile-save').click();

  await expect(page.getByTestId('profile-published')).toHaveAttribute('data-published', 'yes');

  const profile = (await api.call('GET', '/public-profile')).data;
  expect(profile).toMatchObject({ listed: true, name, kind: 'venues', city: 'Lisboa' });
  expect(profile.published_at).toBeTruthy();

  await expect.poll(async () => {
    const response = await fetch(`${PLATFORM_URL}/v1/directory?q=${encodeURIComponent(name)}`);
    if (!response.ok) return null;
    const body = await response.json() as { data: { tenant: string; name: string; kind: string | null; city: string | null }[] };
    return body.data.find(entry => entry.tenant === TENANT) ?? null;
  }, { timeout: 60_000, intervals: [1_000, 2_000, 3_000] }).toMatchObject({ name, kind: 'venues', city: 'Lisboa' });

  // What was saved is what the screen shows again.
  await page.reload();
  await expect(page.getByTestId('profile-name').locator('input')).toHaveValue(name);
  await expect(page.getByTestId('profile-listed').locator('input')).toBeChecked();
});

test('a space is marked adaptable for clients, and it stays so', async ({ page }) => {
  const space = (await api.call('POST', '/resources', { name: `Hall ${run}` })).data;
  expect(space.customer_can_rearrange).toBe(false);

  await page.goto(`/settings/spaces/${space.id}`);
  const box = page.getByTestId('space-rearrange').locator('input');
  await expect(box).not.toBeChecked();
  await box.check();
  await page.getByTestId('resource-save').click();

  await expect.poll(async () => (await api.call('GET', `/resources/${space.id}`)).data.customer_can_rearrange).toBe(true);

  await page.reload();
  await expect(page.getByTestId('space-rearrange').locator('input')).toBeChecked();
});
