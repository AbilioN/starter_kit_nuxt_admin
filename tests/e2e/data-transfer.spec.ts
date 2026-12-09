import { readFileSync } from 'node:fs';
import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';

/**
 * Import & export (CRM roadmap Phase 3), through the screen: a spreadsheet is
 * read, matched, checked, imported and undone; an export comes back as a zip
 * nobody can open without the password.
 */
let api: Api;

test.beforeAll(async () => {
  api = await Api.owner();
});

test.afterAll(async () => {
  await api.dispose();
});

test('a spreadsheet is checked, imported, and undone in one click', async ({ page }) => {
  const tag = unique();
  // What Excel set to Portuguese writes: semicolons. The last row has no e-mail.
  const csv = [
    'Nome;E-mail',
    `Ana ${tag};ana-${tag}@example.test`,
    `Bruno ${tag};bruno-${tag}@example.test`,
    `Sem email ${tag};`,
  ].join('\r\n');

  await page.goto('/data');
  await page.getByTestId('import-file').locator('input[type=file]').setInputFiles({
    name: `people-${tag}.csv`, mimeType: 'text/csv', buffer: Buffer.from(csv),
  });
  await page.getByTestId('import-upload').click();

  // Both columns are read, and matched from their Portuguese names.
  const mapping = page.getByTestId('import-mapping');
  await expect(mapping.locator('tbody tr')).toHaveCount(2);
  await page.getByTestId('import-check').click();

  // The dry run writes nothing and names the line it refuses.
  await expect(page.getByTestId('import-errors').locator('tr')).toHaveCount(1);
  await expect(page.getByTestId('import-errors')).toContainText('4');

  await page.getByTestId('import-run').click();
  await expect(page.getByTestId('import-undo')).toBeVisible();

  const imported = (await api.call('GET', '/imports')).data[0];
  expect(imported.original_name).toBe(`people-${tag}.csv`);
  expect(imported.created_count).toBe(2);

  await page.getByTestId('import-undo').click();
  await page.getByTestId('import-undo-confirm').click();

  await expect.poll(async () => (await api.call('GET', '/imports')).data[0].state).toBe('undone');
  expect((await api.call('GET', '/imports')).data[0].undo_summary.removed).toBe(2);
});

test('an export downloads as a zip that needs its password', async ({ page }) => {
  await page.goto('/data');
  await page.locator('.v-tab:has(.mdi-file-download-outline)').click();

  // Users are the first entity offered, every column ticked.
  await expect(page.getByTestId('export-columns').locator('input[type=checkbox]:checked').first()).toBeVisible();

  const password = `e2e-${unique()}-secret`;
  await page.getByTestId('export-password').locator('input').fill(password);
  await page.getByTestId('export-password-confirmation').locator('input').fill(password);
  await page.getByTestId('export-submit').click();

  const button = page.getByTestId('export-list').locator('button:has(.mdi-download)').first();
  await expect(button).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  expect(download.suggestedFilename()).toMatch(/\.zip$/);

  // A zip whose one entry is encrypted (flag bit 0) with AES (method 99).
  const bytes = readFileSync((await download.path())!);
  expect(bytes.subarray(0, 2).toString()).toBe('PK');
  expect(bytes.readUInt16LE(6) & 1).toBe(1);
  expect(bytes.readUInt16LE(8)).toBe(99);

  // Written down, and the password nowhere in what the server keeps.
  const exported = (await api.call('GET', '/exports')).data[0];
  expect(exported.download_count).toBe(1);
  expect(JSON.stringify(exported)).not.toContain(password);
});
