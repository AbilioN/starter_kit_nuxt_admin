import { test, expect } from './support/fixtures';
import { unique } from './support/env';

test.beforeEach(async ({ page }) => {
  await page.goto('/roles');
  await expect(page.locator('tbody tr').first()).toBeVisible();
});

test('the super-admin role offers no delete, and its name cannot change', async ({ page }) => {
  const superAdmin = page.locator('tbody tr', { hasText: 'Super Admin' });

  await expect(superAdmin.locator('.mdi-delete')).toHaveCount(0);

  await superAdmin.locator('.mdi-pencil').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('input').first()).toBeDisabled();
  // The description still can.
  await expect(dialog.locator('textarea').first()).toBeEnabled();
});

test('a role can be created and deleted', async ({ page }) => {
  const name = `Auditors ${unique()}`;

  await page.locator('button:has(.mdi-plus)').first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input').first().fill(name);
  await dialog.locator('textarea').first().fill('Created by the end-to-end tests');
  await dialog.locator('.v-card-actions button').last().click();

  const row = page.locator('tbody tr', { hasText: name });
  await expect(row).toBeVisible();

  await row.locator('.mdi-delete').click();
  await page.getByRole('dialog').locator('.v-card-actions button').last().click();

  await expect(row).toHaveCount(0);
});
