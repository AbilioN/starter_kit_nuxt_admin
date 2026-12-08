import { expect, type Page } from '@playwright/test';
import { withTenant } from './env';

/** Logs in through the real form, as a person would. */
export async function logIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto(withTenant('/auth/login'));
  await page.locator('form input[type=email]').fill(email);
  await page.locator('form input[type=password]').fill(password);
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(/\/dashboard/);
}
