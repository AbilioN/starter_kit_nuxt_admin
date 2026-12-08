import { test, expect } from './support/fixtures';
import { OWNER, withTenant } from './support/env';
import { logIn } from './support/login';

// These start logged out.
test.use({ storageState: { cookies: [], origins: [] } });

test('the owner logs in and lands on the dashboard', async ({ page }) => {
  await logIn(page, OWNER.email, OWNER.password);

  await expect(page.locator('nav.leftSidebar')).toBeVisible();
});

test('a wrong password keeps you on the login page and says so', async ({ page }) => {
  await page.goto(withTenant('/auth/login'));
  await page.locator('form input[type=email]').fill(OWNER.email);
  await page.locator('form input[type=password]').fill('not-the-password');
  await page.locator('form button[type=submit]').click();

  // The server's own words, not a "signed out" notice: no session ended.
  await expect(page.locator('form .v-alert')).toContainText('Invalid credentials');
  await expect(page).toHaveURL(/\/auth\/login/);
});

test('a page behind the login sends you to it', async ({ page }) => {
  await page.goto(withTenant('/roles'));

  await expect(page).toHaveURL(/\/auth\/login/);
});
