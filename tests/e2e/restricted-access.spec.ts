import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';
import { logIn } from './support/login';

/**
 * Someone with a narrow role: they read the agenda and nothing else.
 *
 * What the panel hides is a convenience; the server enforces it. These check
 * the convenience is there, and the CRM Phase 2 rule on the agenda: a
 * colleague's appointment shows as Private, never with its title.
 */
const run = unique();
const seller = { email: `seller-${run}@e2e.test`, password: 'password123' };
const ownTitle = `Seller visit ${run}`;
const othersTitle = `Owner meeting ${run}`;

test.use({ storageState: { cookies: [], origins: [] } });

test.beforeAll(async () => {
  const api = await Api.owner();
  const role = await api.createRole(`Seller ${run}`, ['appointment-read']);
  const created = await api.createAdmin(`Seller ${run}`, seller.email, seller.password, role.id);
  const owner = (await api.call('GET', '/me')).data;

  await api.createAppointment(ownTitle, 9, created.id ?? created.admin?.id);
  await api.createAppointment(othersTitle, 11, owner.id);
  await api.dispose();
});

test.beforeEach(async ({ page }) => {
  await logIn(page, seller.email, seller.password);
});

test('the menu shows only what the role allows', async ({ page }) => {
  const sidebar = page.locator('nav.leftSidebar');

  await expect(sidebar.locator('a[href="/agenda"]')).toBeVisible();
  for (const hidden of ['/roles', '/admins', '/templates', '/audit']) {
    await expect(sidebar.locator(`a[href="${hidden}"]`)).toHaveCount(0);
  }
});

test('opening a screen the role does not allow is refused', async ({ page }) => {
  await page.goto('/roles');

  await expect(page.locator('tbody tr')).toHaveCount(0);
  // Said as a refusal, not as a page that does not exist.
  await expect(page.locator('h1')).toHaveText('Access denied');

  await page.locator('.v-btn', { hasText: 'Go Back to Home' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('a colleague\'s appointment shows as private, without its title', async ({ page }) => {
  await page.goto('/agenda');

  await expect(page.locator('.agenda-card', { hasText: ownTitle })).toBeVisible();
  await expect(page.locator('.agenda-card .mdi-lock-outline')).toHaveCount(1);
  await expect(page.getByText(othersTitle)).toHaveCount(0);
});
