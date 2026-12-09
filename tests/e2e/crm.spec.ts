import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';
import { logIn } from './support/login';

/**
 * Contacts, deals and pipelines (docs/27, Step 1), through the screen.
 *
 * A fresh tenant has one pipeline, "Sales": New, Contacted, Proposal, Won,
 * Lost. The forms are each clicked through once here; everything else is
 * prepared through the API.
 */
const run = unique();
let api: Api;

const stageId = async (pipelineName: string, stageName: string): Promise<string> => {
  const pipelines = (await api.call('GET', '/pipelines')).data.pipelines;
  const pipeline = pipelines.find((p: { name: string }) => p.name === pipelineName);
  const stage = pipeline?.stages.find((s: { name: string }) => s.name === stageName);
  if (!stage) throw new Error(`no stage "${stageName}" in "${pipelineName}"`);
  return stage.id;
};

test.beforeAll(async () => {
  api = await Api.owner();
});

test.afterAll(async () => {
  await api.dispose();
});

test('a contact is added through the form, and a call logged on it', async ({ page }) => {
  const name = `Marta ${run}`;

  await page.goto('/contacts');
  await page.getByTestId('contact-new').click();
  await page.getByTestId('contact-name').locator('input').fill(name);
  await page.getByTestId('contact-email').locator('input').fill(`marta-${run}@example.test`);
  await page.getByTestId('contact-phone').locator('input').fill('+351 912 345 678');
  await page.getByTestId('contact-save').click();

  await expect(page).toHaveURL(/\/contacts\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('contact-title')).toHaveText(name);
  // Stored as digits, so a search by any spelling of the number finds it.
  await expect(page.locator('a[href="tel:+351912345678"]')).toBeVisible();

  await page.getByTestId('activity-kind-call').click();
  await page.getByTestId('activity-body').locator('textarea:not(.v-textarea__sizer)').fill(`Asked about June ${run}`);
  await page.getByTestId('activity-save').click();

  await expect(page.getByTestId('activity-entry')).toHaveCount(1);
  await expect(page.getByTestId('activity-entry')).toContainText(`Asked about June ${run}`);

  // The list finds it by a fragment of the phone, written another way.
  await page.goto('/contacts');
  await page.getByTestId('contact-search').locator('input').fill('912 345');
  await expect(page.getByTestId('contact-row').filter({ hasText: name })).toHaveCount(1);
});

test('a deal is opened from its contact, dragged along the board, and lost with a reason', async ({ page }) => {
  const contact = (await api.call('POST', '/contacts', { name: `Rui ${run}` })).data;
  const title = `Wedding ${run}`;

  await page.goto(`/contacts/${contact.id}`);
  await page.getByTestId('contact-new-deal').click();
  await page.getByTestId('deal-title').locator('input').fill(title);
  await page.getByTestId('deal-value').locator('input').fill('18500');
  await page.getByTestId('deal-save').click();
  await expect(page.getByTestId('contact-deals')).toContainText(title);

  // With no stage chosen, a deal starts in the pipeline's first open stage.
  await page.goto('/deals');
  const card = page.getByTestId('deal-card').filter({ hasText: title });
  await expect(page.getByTestId('board-column-New').getByTestId('deal-card').filter({ hasText: title })).toBeVisible();

  await card.dragTo(page.getByTestId('board-column-Contacted'));
  await expect(page.getByTestId('board-column-Contacted').getByTestId('deal-card').filter({ hasText: title })).toBeVisible();
  const deal = (await api.call('GET', `/deals?q=${encodeURIComponent(title)}`)).data[0];
  expect(deal.stage_id).toBe(await stageId('Sales', 'Contacted'));

  // Lost from the deal's own page: it asks why, and says when.
  await page.goto(`/deals/${deal.id}`);
  await page.getByTestId('deal-stage-Lost').click();
  await page.getByTestId('deal-lost-reason').locator('input').fill('Chose another venue');
  await page.getByTestId('deal-lost-confirm').click();
  await expect(page.locator('main')).toContainText('Chose another venue');

  const lost = await api.call('GET', `/deals/${deal.id}`);
  expect(lost.data.outcome).toBe('lost');
  expect(lost.data.lost_reason).toBe('Chose another venue');
  expect(lost.stage_history.map((row: { to_label: string }) => row.to_label)).toEqual(expect.arrayContaining(['New', 'Contacted', 'Lost']));
});

test('a stage that still holds deals is hidden only once they have somewhere to go', async ({ page }) => {
  const pipelineName = `Corporate ${run}`;

  await page.goto('/settings/pipelines');
  await page.getByTestId('pipeline-new').click();
  await page.getByTestId('pipeline-name').locator('input').fill(pipelineName);
  await page.getByTestId('pipeline-save').click();
  await expect(page.getByTestId('pipeline-list')).toContainText(pipelineName);

  await page.getByTestId('pipeline-list').getByText(pipelineName).click();
  await page.getByTestId('stage-new').click();
  await page.getByTestId('stage-name').locator('input').fill('Briefing');
  await page.getByTestId('stage-save').click();
  await expect(page.getByTestId('stage-list').locator('tr')).toHaveCount(4);

  // A deal sits in "New" of the new pipeline.
  const contact = (await api.call('POST', '/contacts', { name: `Acme ${run}` })).data;
  const newStage = await stageId(pipelineName, 'New');
  const deal = (await api.call('POST', '/deals', { contact_id: contact.id, title: `Offsite ${run}`, stage_id: newStage })).data;

  await page.reload();
  await page.getByTestId('pipeline-list').getByText(pipelineName).click();
  await page.getByTestId('stage-retire-New').click();
  await expect(page.getByTestId('stage-retire-confirm')).toBeDisabled();

  await page.getByTestId('stage-move-to').click();
  await page.locator('.v-overlay--active .v-list-item', { hasText: `${pipelineName} · Briefing` }).click();
  await page.getByTestId('stage-retire-confirm').click();
  await expect(page.getByTestId('stage-retire-confirm')).toHaveCount(0);

  expect((await api.call('GET', `/deals/${deal.id}`)).data.stage_id).toBe(await stageId(pipelineName, 'Briefing'));
});

test.describe('someone who sells', () => {
  const seller = { email: `seller-crm-${run}@e2e.test`, password: 'password123' };
  const own = `Own lead ${run}`;
  const colleagues = `Owner's lead ${run}`;
  let colleaguesId = '';

  test.use({ storageState: { cookies: [], origins: [] } });

  test.beforeAll(async () => {
    const role = await api.createRole(`Seller CRM ${run}`, ['contact-read', 'deal-read']);
    const created = await api.createAdmin(`Seller ${run}`, seller.email, seller.password, role.id);
    const sellerId = created.id ?? created.admin?.id;
    const owner = (await api.call('GET', '/me')).data;

    await api.call('POST', '/contacts', { name: own, assigned_admin_id: sellerId });
    colleaguesId = (await api.call('POST', '/contacts', { name: colleagues, assigned_admin_id: owner.id })).data.id;
  });

  test.beforeEach(async ({ page }) => {
    await logIn(page, seller.email, seller.password);
  });

  test('reads their own contacts, and a colleague\'s only as private', async ({ page }) => {
    await page.goto('/contacts');

    await expect(page.getByTestId('contact-row').filter({ hasText: own })).toHaveCount(1);
    await expect(page.getByTestId('contact-row').locator('.mdi-lock-outline').first()).toBeVisible();
    await expect(page.getByText(colleagues)).toHaveCount(0);
    // Read-only: nothing offered that the server would refuse.
    await expect(page.getByTestId('contact-new')).toHaveCount(0);

    await page.goto(`/contacts/${colleaguesId}`);
    await expect(page.locator('main .mdi-lock-outline').first()).toBeVisible();
    await expect(page.getByText(colleagues)).toHaveCount(0);
  });
});
