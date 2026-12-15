import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { MAILPIT_URL, PLATFORM_URL, unique } from './support/env';
import { inquire, listed, Portal, reachable, registerVerified, type Person } from './support/platform';

/**
 * The customer conversation from the staff's side (root docs/36): a person
 * writes to the business from the platform, and staff answer from the
 * contact's page. The person's side is played from Node through the CRM's
 * portal API, with the portal token the platform issues; what this suite
 * watches is the panel receiving it live, through the real Pusher.
 *
 * Skipped, saying so, when the platform or its Mailpit is not running.
 */
const run = unique();
let api: Api;
let platformUp = false;
let person: Person;
let portal: Portal;
let contactId: string;

test.beforeAll(async () => {
  api = await Api.owner();
  platformUp = await reachable(`${PLATFORM_URL}/v1/directory`) && await reachable(`${MAILPIT_URL}/api/v1/messages?limit=1`);
  if (!platformUp) return;

  // The business is in the directory (scripts/e2e.sh takes it out after the run).
  await api.call('PUT', '/public-profile', { listed: true, name: `E2E venue ${run}`, kind: 'venues', city: 'Lisboa', description: 'A conversation test.' });
  await listed();

  person = await registerVerified(`Conversa ${run}`, `conversation-${run}@example.test`);
  await inquire(person, `Is 12 June free for 120 guests? (${run})`);
  portal = await Portal.for(person);

  const found = await api.call('GET', `/contacts?q=${encodeURIComponent(person.email)}`);
  contactId = found.data[0].id;
});

test.afterAll(async () => {
  await api.dispose();
});

test('staff answer a prospect from the contact page, and the thread is live both ways', async ({ page }) => {
  test.skip(!platformUp, `the customer platform (${PLATFORM_URL}) or its Mailpit (${MAILPIT_URL}) is not running`);

  await page.goto(`/contacts/${contactId}`);
  const card = page.getByTestId('conversation');
  const bubbles = card.getByTestId('conversation-message');

  // The inquiry opened the thread; seeing it marks it read.
  await expect(bubbles).toHaveCount(1);
  await expect(bubbles.first()).toHaveAttribute('data-direction', 'in');
  await expect(bubbles.first()).toContainText(`Is 12 June free for 120 guests? (${run})`);
  await expect.poll(async () => (await api.call('GET', `/contacts/${contactId}/messages`)).data.unread).toBe(0);
  await expect(card.getByTestId('conversation-unread')).toHaveCount(0);

  // A reply: on the page at once, and in the person's portal by the owner's name.
  await card.getByTestId('conversation-input').locator('textarea').first().fill('Yes, 12 June is free. Shall we book a visit?');
  await card.getByTestId('conversation-send').click();
  // Found by text, not place: messages in the same second are ordered by a
  // time-ordered id, and this machine's clock can step backwards (docs/36 §9).
  const bubble = (text: string) => bubbles.filter({ hasText: text });
  await expect(bubbles).toHaveCount(2);
  await expect(bubble('Yes, 12 June is free. Shall we book a visit?')).toHaveAttribute('data-direction', 'out');
  await expect(card.getByTestId('conversation-input').locator('textarea').first()).toHaveValue('');

  const theirs = await portal.call('GET', '/messages');
  expect(theirs.unread).toBe(1);
  const reply = (theirs.data as Array<Record<string, unknown>>).find(m => m.body === 'Yes, 12 June is free. Shall we book a visit?');
  expect(reply).toMatchObject({ mine: false });
  expect(reply?.author_name).toBeTruthy();

  // The person writes back: it appears without a reload.
  await portal.call('POST', '/messages', { body: `Saturday morning works (${run}).` });
  await expect(bubbles).toHaveCount(3, { timeout: 20_000 });
  await expect(bubble(`Saturday morning works (${run}).`)).toHaveAttribute('data-direction', 'in');

  // The person reads the reply: the tick appears without a reload.
  await expect(card.getByTestId('conversation-read')).toHaveCount(0);
  await portal.call('POST', '/messages/read');
  await expect(card.getByTestId('conversation-read')).toHaveCount(1, { timeout: 20_000 });

  // The same thread from the deal's page.
  const deal = (await api.call('GET', `/contacts/${contactId}`)).deals[0];
  await page.goto(`/deals/${deal.id}`);
  await expect(page.getByTestId('conversation')).toHaveAttribute('data-scope', 'contact');
  await expect(page.getByTestId('conversation').getByTestId('conversation-message')).toHaveCount(3);
});

test('a contact with no portal account has no conversation box', async ({ page }) => {
  const contact = (await api.call('POST', '/contacts', { name: `Phoned in ${run}` })).data;
  const thread = (await api.call('GET', `/contacts/${contact.id}/messages`)).data;
  expect(thread).toMatchObject({ can_reply: false, reply_blocked: 'no_account', messages: [] });

  // The card reads the thread on load: wait for that answer before saying it stayed hidden.
  const read = page.waitForResponse(response => response.url().includes(`/contacts/${contact.id}/messages`));
  await page.goto(`/contacts/${contact.id}`);
  await read;
  await expect(page.getByTestId('contact-portal')).toBeVisible();
  await expect(page.getByTestId('conversation')).toHaveCount(0);
});
