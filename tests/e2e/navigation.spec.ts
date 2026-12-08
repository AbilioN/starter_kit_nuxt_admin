import sidebarItem, { type menu } from '../../components/Layout/Full/vertical-sidebar/sidebarItem';
import { test, expect } from './support/fixtures';

/**
 * Every screen in the sidebar opens for the owner without an error.
 *
 * The list is the sidebar's own, so a screen added to the menu is covered
 * without touching this file. What it catches is the failure that passes
 * `nuxt build`: a page that throws on mount, calls an endpoint that answers
 * 500, or renders nothing at all.
 */
const routes = [...new Set(
  (sidebarItem as menu[])
    .flatMap((item) => [item, ...(item.children ?? [])])
    .filter((item) => item.to && !item.external)
    .map((item) => item.to as string),
)];

for (const route of routes) {
  test(`${route} opens without an error`, async ({ page }) => {
    await page.goto(route);

    await expect(page).toHaveURL(new RegExp(`${route.replace(/\//g, '\\/')}(\\?|$)`));
    await expect(page.locator('main')).not.toBeEmpty();
    await page.waitForLoadState('networkidle');
  });
}

test('an address that does not exist says so, and leads back to the panel', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.locator('h1')).toHaveText('Oops!');

  // Not to "/", which is the public marketing page.
  await page.locator('.v-btn', { hasText: 'Go Back to Home' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('nav.leftSidebar')).toBeVisible();
});

test('the logo leads to the dashboard, not to the public site', async ({ page }) => {
  await page.goto('/roles');

  await page.locator('nav.leftSidebar a').first().click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('nav.leftSidebar')).toBeVisible();
});
