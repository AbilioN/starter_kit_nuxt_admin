import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';

/**
 * Lead forms (root docs/35 §7, the panel part): a form built in Settings,
 * sent from its public page like a visitor would, the lead and its possible
 * duplicate found in the panel, and a regenerated link that kills the old one.
 *
 * Spam, consent, fallbacks and the custom fields are the backend's (its
 * PHPUnit suite).
 */
const run = unique();
let api: Api;

test.beforeAll(async () => {
  api = await Api.owner();
});

test.afterAll(async () => {
  await api.dispose();
});

test('a form built in Settings brings a lead in, flags the duplicate, and a new link kills the old one', async ({ page, browser }) => {
  const email = `ana-${run}@example.test`;
  const existing = (await api.call('POST', '/contacts', { name: `Ana existing ${run}`, email })).data as { id: string };

  // Build the form.
  await page.goto('/settings/lead-forms');
  await page.getByTestId('lead-form-new').click();
  await expect(page.getByTestId('lead-form-save-first')).toBeVisible();
  await page.getByTestId('lead-form-name').locator('input').fill(`Website ${run}`);
  await page.getByTestId('lead-form-text-title').locator('input').fill(`Book a visit ${run}`);
  await page.getByTestId('lead-form-save').click();

  await expect(page).toHaveURL(/\/settings\/lead-forms\/[0-9a-f-]{36}/);
  const link = page.getByTestId('lead-form-link');
  await expect(link).toContainText('/forms/');
  const firstUrl = (await link.textContent())!.trim();
  await expect(page.getByTestId('lead-form-script')).toContainText('/embed.js');

  // A visitor sends it, from a browser with no panel session.
  const visitor = await browser.newContext();
  const form = await visitor.newPage();
  await form.goto(`${firstUrl}&utm_source=e2e`);
  await expect(form.getByRole('heading', { name: `Book a visit ${run}` })).toBeVisible();
  await form.getByLabel('Name').fill(`Ana from the form ${run}`);
  await form.getByLabel('E-mail').fill(email.toUpperCase());
  await form.getByLabel('Message').fill('A wedding for 120 guests next June.');
  await form.locator('#f_consent').check();
  await form.getByRole('button', { name: 'Send' }).click();
  await expect(form.getByTestId('form-sent')).toContainText('Thank you');

  // A new contact, never the existing one; the page flags the match.
  const found = (await api.call('GET', `/contacts?search=${encodeURIComponent(email)}&source=form`)).data as { id: string; name: string }[];
  expect(found).toHaveLength(1);
  expect(found[0].id).not.toBe(existing.id);

  await page.goto(`/contacts/${found[0].id}`);
  await expect(page.getByTestId('contact-title')).toHaveText(`Ana from the form ${run}`);
  await expect(page.getByTestId('contact-duplicates')).toBeVisible();
  await expect(page.getByTestId('contact-duplicate-email')).toContainText(`Ana existing ${run}`);

  // The deal says where it came from.
  await page.getByTestId('contact-deals').getByRole('link').first().click();
  await expect(page.getByTestId('deal-lead-form')).toContainText(`Website ${run}`);
  await expect(page.getByTestId('deal-lead-utm')).toContainText('source: e2e');

  // The list counts it.
  await page.goto('/settings/lead-forms');
  await expect(page.getByTestId(`lead-form-row-Website ${run}`).getByTestId('lead-form-count')).toHaveText('1');

  // A new link: the old one stops answering at once.
  await page.getByTestId(`lead-form-row-Website ${run}`).click();
  await page.getByTestId('lead-form-regenerate').click();
  await page.getByTestId('lead-form-regenerate-confirm').click();
  await expect(link).not.toHaveText(firstUrl);
  const secondUrl = (await link.textContent())!.trim();

  const old = await form.goto(firstUrl);
  expect(old?.status()).toBe(404);
  await expect(form.getByTestId('form-unavailable')).toBeVisible();
  await form.goto(secondUrl);
  await expect(form.getByRole('heading', { name: `Book a visit ${run}` })).toBeVisible();

  await visitor.close();
});
