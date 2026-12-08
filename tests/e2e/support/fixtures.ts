import { test as base, expect, type Page } from '@playwright/test';

/**
 * Records what a page should never do, whatever the test is about: throw an
 * uncaught error, or get a 5xx from the API. A component that fails to render
 * often shows nothing at all, so these are the only signs of it.
 */
export function watchForProblems(page: Page, problems: string[]): void {
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 500) {
      problems.push(`HTTP ${response.status()} ${response.request().method()} ${response.url()}`);
    }
  });
}

/**
 * The suite's `test`: Playwright's, plus a check that runs after every test
 * on its page. A test that opens a second page (another person logged in)
 * calls watchForProblems on it with the same array.
 */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      watchForProblems(page, problems);
      await use(problems);
      expect(problems, 'the page threw an error or the API failed').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
