import type { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';

/**
 * The sales dashboard (root docs/34 §5, the panel part): the figures of a
 * pipeline of its own, conversion by stage with a skipped stage and a lost
 * deal, the filters kept in the URL, and "All pipelines" without a funnel.
 *
 * Which deals count, the time zone and the currencies are the backend's
 * (its PHPUnit suite). Deals are prepared through the API; their own spec
 * clicks those forms.
 */
const run = unique();
let api: Api;

test.beforeAll(async () => {
  api = await Api.owner();
});

test.afterAll(async () => {
  await api.dispose();
});

const tile = (page: Page, id: string) => page.getByTestId(id).getByTestId('tile-value');
const funnelRow = (page: Page, stage: string) => page.locator(`[data-testid="funnel-row"][data-stage="${stage}"]`);

test('a pipeline\'s figures, its conversion by stage, and filters that survive a reload', async ({ page }) => {
  const pipeline = (await api.call('POST', '/pipelines', {
    name: `Dashboard ${run}`,
    stages: [
      { name: 'New', outcome: 'open', color: '#6B7280' },
      { name: 'Visit', outcome: 'open', color: '#2563EB' },
      { name: 'Proposal', outcome: 'open', color: '#7C3AED' },
      { name: 'Won', outcome: 'won', color: '#059669' },
      { name: 'Lost', outcome: 'lost', color: '#DC2626' },
    ],
  })).data as { id: string; stages: { id: string; name: string }[] };
  const stage = (name: string) => pipeline.stages.find(s => s.name === name)!.id;

  const contact = (await api.call('POST', '/contacts', { name: `Dashboard client ${run}` })).data;
  const deal = async (title: string, value: string) => (await api.call('POST', '/deals', {
    contact_id: contact.id, title: `${title} ${run}`, pipeline_id: pipeline.id, value,
  })).data as { id: string };
  const move = (id: string, to: string, lostReason?: string) =>
    api.call('PATCH', `/deals/${id}/stage`, { stage_id: stage(to), ...(lostReason ? { lost_reason: lostReason } : {}) });

  const skipped = await deal('Skipped', '400');
  const lost = await deal('Lost', '900');
  const won = await deal('Won', '1500');
  await deal('Waiting', '250');

  await move(skipped.id, 'Proposal');
  await move(lost.id, 'Visit');
  await move(lost.id, 'Lost', 'Price');
  await move(won.id, 'Won');

  await page.goto(`/sales?pipeline=${pipeline.id}`);

  await expect(page.getByTestId('sales-scope')).toHaveAttribute('data-scope', 'all');
  await expect(tile(page, 'tile-inquiries')).toHaveText('4');
  await expect(tile(page, 'tile-won')).toHaveText('1');
  await expect(tile(page, 'tile-win-rate')).toHaveText('50%');
  await expect(tile(page, 'tile-open')).toHaveText('2');

  // A skipped stage counts as passed; the lost deal left from Visit.
  await expect(funnelRow(page, 'New').getByTestId('funnel-reached')).toHaveText('4');
  await expect(funnelRow(page, 'Visit').getByTestId('funnel-reached')).toHaveText('3');
  await expect(funnelRow(page, 'Proposal').getByTestId('funnel-reached')).toHaveText('2');
  await expect(funnelRow(page, 'Won').getByTestId('funnel-reached')).toHaveText('1');
  await expect(page.locator('[data-testid="funnel-row"][data-stage="Lost"]')).toHaveCount(0);
  await expect(page.getByTestId('funnel-lost-count')).toHaveText('1');
  await expect(page.getByTestId('funnel-lost-from')).toContainText('Visit');
  await expect(page.getByTestId('funnel-reasons')).toContainText('Price');

  // Made in the panel, so every one is "Added by hand".
  await expect(page.locator('[data-testid="source-row"][data-key="manual"] [data-testid="source-inquiries"]')).toHaveText('4');

  // A preset goes into the URL and survives a reload.
  await page.getByTestId('sales-period').click();
  await page.locator('.v-overlay--active .v-list-item').nth(2).click();
  await expect(page).toHaveURL(/period=last90/);
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`pipeline=${pipeline.id}`));
  await expect(tile(page, 'tile-inquiries')).toHaveText('4');

  // The numbers behind the charts are one click away.
  await page.getByTestId('sales-months-table-toggle').click();
  await expect(page.getByTestId('month-row').last()).toContainText('4');

  // Every pipeline: the figures widen and conversion asks for one pipeline.
  await page.getByTestId('sales-pipeline').click();
  await page.locator('.v-overlay--active .v-list-item').last().click();
  await expect(page).toHaveURL(/pipeline=all/);
  await expect(page.getByTestId('sales-funnel-none')).toBeVisible();
});
