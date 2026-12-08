import { test as setup } from '@playwright/test';
import { OWNER } from './support/env';
import { logIn } from './support/login';

/**
 * Logs in once as the tenant owner and saves the browser's storage (the
 * panel keeps its token and tenant in localStorage), so the other tests
 * start already logged in.
 */
setup('log in as the tenant owner', async ({ page }) => {
  await logIn(page, OWNER.email, OWNER.password);
  await page.context().storageState({ path: 'tests/e2e/.auth/owner.json' });
});
