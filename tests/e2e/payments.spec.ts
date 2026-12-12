import type { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';

/**
 * Charges on an event (root docs/31 §7, the panel part): a payment plan
 * built from the suggested total, previewed line by line and created as the
 * server computes it; a charge marked paid by hand; a charge added, overdue,
 * edited, cancelled, and a paid one set back to pending; Payments switched
 * on in a pipeline's and an event's "Client portal".
 *
 * Contacts, deals, spaces, events, guests and the menu are prepared through
 * the API; their own specs click those forms.
 */
const run = unique();
let api: Api;

test.beforeAll(async () => {
  api = await Api.owner();
});

test.afterAll(async () => {
  await api.dispose();
});

const pad = (n: number) => String(n).padStart(2, '0');

/** A date `days` from today, as YYYY-MM-DD. */
const day = (days: number) => {
  const d = new Date(Date.now() + days * 86_400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const DOCUMENT = {
  schema: 1, unit: 'cm', bounds: { w: 1200, h: 900 }, icons: {},
  elements: [{
    id: 't1', kind: 'circle', layer: 'furniture', type: 'round_table_10', x: 600, y: 450, w: 160, h: 160, label: '1',
    seats: Array.from({ length: 4 }, (_, i) => ({ id: `t1.s${i + 1}`, x: [0, 115, 0, -115][i], y: [-115, 0, 115, 0][i], label: String(i + 1) })),
  }],
};

/** A deal's confirmed event, with a plan when guests are needed. */
const dealEvent = async (label: string, withPlan: boolean) => {
  const contact = (await api.call('POST', '/contacts', { name: `Payer ${label} ${run}` })).data;
  const deal = (await api.call('POST', '/deals', { contact_id: contact.id, title: `Party ${label} ${run}` })).data;
  const space = (await api.call('POST', '/resources', { name: `Room ${label} ${run}` })).data;
  let layoutId: string | undefined;
  if (withPlan) {
    const layout = (await api.call('POST', `/resources/${space.id}/layouts`, { name: 'Dinner' })).data;
    await api.call('PUT', `/space-layouts/${layout.id}/document`, { base_version: 0, document: DOCUMENT });
    layoutId = layout.id;
  }
  return (await api.call('POST', '/events', {
    resource_id: space.id, ...(layoutId ? { layout_id: layoutId } : {}), deal_id: deal.id, date: day(120), state: 'confirmed',
  })).data;
};

const row = (page: Page, description: string) => page.locator(`[data-testid="charge-row"][data-description="${description}"]`);

const charges = async (eventId: string) => (await api.call('GET', `/events/${eventId}/charges`)).data;

test('a payment plan is built from the suggested total, and a charge is marked paid by hand', async ({ page }) => {
  // A menu at 50 a person for four guests: the suggestion is 200.00.
  const event = await dealEvent('plan', true);
  await api.call('PATCH', `/events/${event.id}/portal-modules`, { menu: true, payments: true });
  const menu = (await api.call('POST', '/menus', {
    names: { en: `Set menu ${run}` },
    price_per_person: '50.00',
    groups: [{ names: { en: 'Main' }, min_choices: 1, max_choices: 1, per_guest: false, options: [{ names: { en: 'Fish' } }] }],
  })).data;
  await api.call('POST', `/events/${event.id}/guests`, { guests: [1, 2, 3, 4].map(n => ({ name: `Guest ${n} ${run}` })) });
  await api.call('PUT', `/events/${event.id}/menu`, {
    base_version: 0, menu_id: menu.id, child_menu_id: null, options: { [menu.groups[0].id]: [menu.groups[0].options[0].id] },
  });
  expect((await charges(event.id)).suggested_total.sum).toBe('200.00');

  await page.goto(`/events/${event.id}`);
  await page.getByTestId('tab-payments').click();
  const tab = page.getByTestId('payments-tab');
  await expect(tab.getByTestId('payments-simulated')).toBeVisible();
  await expect(tab.getByTestId('payments-module-off')).toHaveCount(0);
  await expect(tab.getByTestId('payments-empty')).toBeVisible();

  // ── The plan: 30% deposit, two instalments, the balance ─────────────────
  await tab.getByTestId('payments-plan').click();
  const form = page.getByTestId('plan-form');
  await expect(form.getByTestId('plan-total').locator('input')).toHaveValue('200.00');
  await form.getByTestId('plan-deposit-percent').locator('input').fill('30');
  await form.getByTestId('plan-instalments').locator('input').fill('2');
  await form.getByTestId('plan-deposit-due').locator('input').fill(day(7));
  await form.getByTestId('plan-balance-due').locator('input').fill(day(97));

  // The server's own lines (`preview: true`), in the tenant's default language.
  const lines = form.locator('[data-testid="plan-preview"][data-source="server"] [data-testid="plan-line"]');
  await expect(lines).toHaveCount(4);
  const preview = await lines.evaluateAll(rows => rows.map(r => ({
    description: r.getAttribute('data-description'), amount: r.getAttribute('data-amount'), due_on: r.getAttribute('data-due'),
  })));
  expect(preview.map(l => l.description)).toEqual(['Deposit', 'Instalment 1 of 2', 'Instalment 2 of 2', 'Balance']);
  expect(preview.map(l => l.amount)).toEqual(['60.00', '46.67', '46.67', '46.66']);
  expect(preview[0].due_on).toBe(day(7));
  expect(preview[3].due_on).toBe(day(97));
  expect((await charges(event.id)).charges).toEqual([]);

  await form.getByTestId('plan-create').click();
  await expect(form).toBeHidden();
  await expect(tab.getByTestId('charge-row')).toHaveCount(4);
  await expect(tab.getByTestId('payments-total')).toHaveAttribute('data-amount', '200.00');
  await expect(tab.getByTestId('payments-outstanding')).toHaveAttribute('data-amount', '200.00');
  await expect(tab.getByTestId('payments-plan')).toBeDisabled();

  // The server built what the preview showed.
  const built = (await charges(event.id)).charges;
  expect(built.map((c: { description: string; amount: string; due_on: string }) => ({ description: c.description, amount: c.amount, due_on: c.due_on })))
    .toEqual(preview);

  // ── The deposit, paid by bank transfer ──────────────────────────────────
  const deposit = row(page, 'Deposit');
  await deposit.getByTestId('charge-mark-paid').click();
  const paid = page.getByTestId('charge-paid-form');
  await paid.getByTestId('charge-paid-reference').locator('input').fill(`TRF-${run}`);
  await paid.getByTestId('charge-paid-save').click();
  await expect(paid).toBeHidden();

  await expect(deposit).toHaveAttribute('data-state', 'paid');
  await expect(deposit.getByTestId('charge-paid-via')).toHaveAttribute('data-via', 'manual');
  await expect(deposit.getByTestId('charge-reference')).toContainText(`TRF-${run}`);
  await expect(tab.getByTestId('payments-paid')).toHaveAttribute('data-amount', '60.00');
  await expect(tab.getByTestId('payments-outstanding')).toHaveAttribute('data-amount', '140.00');
  await deposit.getByTestId('charge-history-toggle').click();
  await expect(deposit.getByTestId('charge-attempt')).toHaveAttribute('data-provider', 'manual');

  const after = (await charges(event.id)).charges.find((c: { description: string }) => c.description === 'Deposit');
  expect(after).toMatchObject({ state: 'paid', paid_via: 'manual', reference: `TRF-${run}` });
});

test('a charge is added, falls overdue, is edited and cancelled; a paid one goes back to pending; the list is reordered', async ({ page }) => {
  const event = await dealEvent('charges', false);

  await page.goto(`/events/${event.id}`);
  await page.getByTestId('tab-payments').click();
  const tab = page.getByTestId('payments-tab');
  // The client does not see charges until Payments is on in "Client portal".
  await expect(tab.getByTestId('payments-module-off')).toBeVisible();

  // ── Added, with a due date already past ─────────────────────────────────
  await tab.getByTestId('payments-add').click();
  let form = page.getByTestId('charge-form');
  await form.getByTestId('charge-description').locator('input').fill('Extra hour');
  await form.getByTestId('charge-amount-input').locator('input').fill('150');
  await form.getByTestId('charge-due-input').locator('input').fill(day(-3));
  await form.getByTestId('charge-save').click();
  await expect(form).toBeHidden();

  const extra = row(page, 'Extra hour');
  await expect(extra).toHaveAttribute('data-overdue', 'true');
  await expect(extra.getByTestId('charge-overdue')).toBeVisible();
  await expect(tab.getByTestId('payments-overdue')).toHaveAttribute('data-amount', '150.00');
  await expect(tab.getByTestId('payments-plan')).toBeDisabled();

  // ── Edited ──────────────────────────────────────────────────────────────
  await extra.getByTestId('charge-edit').click();
  form = page.getByTestId('charge-form');
  await form.getByTestId('charge-amount-input').locator('input').fill('175');
  await form.getByTestId('charge-save').click();
  await expect(form).toBeHidden();
  await expect(extra.getByTestId('charge-amount')).toHaveAttribute('data-amount', '175.00');

  // ── A second one, paid by hand and then set back to pending ─────────────
  await tab.getByTestId('payments-add').click();
  form = page.getByTestId('charge-form');
  await form.getByTestId('charge-description').locator('input').fill('Flowers');
  await form.getByTestId('charge-amount-input').locator('input').fill('80');
  await form.getByTestId('charge-save').click();
  await expect(form).toBeHidden();

  const flowers = row(page, 'Flowers');
  await flowers.getByTestId('charge-mark-paid').click();
  await page.getByTestId('charge-paid-save').click();
  await expect(flowers).toHaveAttribute('data-state', 'paid');
  await flowers.getByTestId('charge-mark-unpaid').click();
  await page.getByTestId('charge-confirm').click();
  await expect(flowers).toHaveAttribute('data-state', 'pending');
  // Marking paid by hand left its trace; marking unpaid writes none.
  await flowers.getByTestId('charge-history-toggle').click();
  await expect(flowers.getByTestId('charge-attempt')).toHaveCount(1);
  await expect(flowers.getByTestId('charge-attempt')).toHaveAttribute('data-provider', 'manual');
  const unpaid = (await charges(event.id)).charges.find((c: { description: string }) => c.description === 'Flowers');
  expect(unpaid).toMatchObject({ state: 'pending', paid_via: null, reference: null, paid_at: null });

  // ── Reordered by drag: Flowers first ────────────────────────────────────
  await flowers.getByTestId('charge-drag').dragTo(extra.getByTestId('charge-drag'));
  await expect.poll(async () => (await charges(event.id)).charges.map((c: { description: string }) => c.description))
    .toEqual(['Flowers', 'Extra hour']);

  // ── The overdue one cancelled: kept, but no longer owed ─────────────────
  await extra.getByTestId('charge-cancel').click();
  await page.getByTestId('charge-confirm').click();
  await expect(extra).toHaveAttribute('data-state', 'cancelled');
  await expect(extra).toHaveAttribute('data-overdue', 'false');
  await expect(tab.getByTestId('payments-total')).toHaveAttribute('data-amount', '80.00');
  await expect(tab.getByTestId('payments-overdue')).toHaveAttribute('data-amount', '0.00');

  // ── Payments switched on for this event ─────────────────────────────────
  await page.getByTestId('event-portal').click();
  await page.getByTestId('event-portal-payments-on').click();
  await page.getByTestId('event-portal-save').click();
  await expect(page.getByTestId('event-portal-form')).toBeHidden();
  await expect(tab.getByTestId('payments-module-off')).toHaveCount(0);
  const detail = (await api.call('GET', `/events/${event.id}`)).data;
  expect(detail.portal_modules.override).toEqual({ payments: true });
  expect(detail.portal_modules.effective.payments).toBe(true);
});

test('Payments is switched on in a pipeline\'s "Client portal"', async ({ page }) => {
  const name = `Concerts ${run}`;
  const pipeline = (await api.call('POST', '/pipelines', {
    name,
    stages: [
      { name: 'New', outcome: 'open', color: '#6B7280' },
      { name: 'Won', outcome: 'won', color: '#059669' },
    ],
  })).data;

  await page.goto('/settings/pipelines');
  await page.getByTestId('pipeline-list').getByText(name).click();
  const payments = page.getByTestId('pipeline-portal-payments').locator('input');
  await expect(payments).not.toBeChecked();
  await payments.check();
  await page.getByTestId('pipeline-portal-save').click();

  await expect.poll(async () => {
    const all = (await api.call('GET', '/pipelines')).data.pipelines;
    return all.find((p: { id: string }) => p.id === pipeline.id)?.portal_modules?.payments ?? null;
  }).toBe(true);
});
