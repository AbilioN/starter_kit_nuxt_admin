import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';

let api: Api;

test.beforeAll(async () => {
  api = await Api.owner();
});

test.afterAll(async () => {
  await api.dispose();
});

test('a language added to a system e-mail becomes part of it', async ({ page }) => {
  const welcome = (await api.templates()).find((template) => template.key === 'welcome_email');
  expect(welcome, 'the tenant has a welcome e-mail').toBeTruthy();

  await page.goto(`/templates/${welcome!.id}/edit`);
  await page.locator('.locale-tabs .v-tab', { hasText: 'ES' }).click();

  // The editor moves to the new translation.
  await expect(page).not.toHaveURL(new RegExp(welcome!.id));
  const id = page.url().match(/templates\/([^/]+)\/edit/)![1];

  // Saved as a language of the same system e-mail, so it is the one sent to
  // a Spanish reader (it was saved without the key until 2026-12-08).
  const spanish = await api.template(id);
  expect(spanish.key).toBe('welcome_email');
  expect(spanish.locale).toBe('es');
  expect(spanish.translation_group_id).toBe(welcome!.translation_group_id);

  // And, like the rest of a system e-mail, it can be deactivated but not deleted.
  await expect(page.locator('button:has(.mdi-delete-outline)')).toHaveCount(0);
});

test('an ordinary template can be deleted from its editor', async ({ page }) => {
  const name = `Quote ${unique()}`;
  const created = (await api.call('POST', '/templates', {
    name, type: 'text_email', body_format: 'text', subject: 'Your quote', body: 'Hello',
  })).data;

  await page.goto(`/templates/${created.id}/edit`);
  await page.locator('button:has(.mdi-delete-outline)').click();
  await page.getByRole('dialog').locator('.v-card-actions button').last().click();

  await expect(page).toHaveURL(/\/templates(\?|$)/);
  expect((await api.templates()).some((template) => template.id === created.id)).toBe(false);
});
