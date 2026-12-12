import type { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';

/**
 * Proposals and contracts (root docs/32 §7 and §9, the panel part): a
 * proposal built on its deal with a space, a menu and a discount, previewed
 * as a PDF and sent; an acceptance recorded by staff; the deal moves to the
 * pipeline's chosen stage and the event's charges appear. Also Settings >
 * Proposals, Management > Proposals and a contact with no e-mail.
 *
 * Contacts, deals, spaces, menus and pipelines are prepared through the
 * API; their own specs click those forms.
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

const pickOption = async (page: Page, testId: string, text: string | RegExp) => {
  await page.getByTestId(testId).click();
  await page.locator('.v-overlay--active .v-list-item', { hasText: text }).first().click();
};

const input = (page: Page, testId: string) => page.getByTestId(testId).locator('input, textarea').first();

/** A pipeline of its own: Proposal → Booked (opens the portal) → Won / Lost. */
const pipelineFor = async (name: string) => (await api.call('POST', '/pipelines', {
  name,
  stages: [
    { name: 'Proposal', outcome: 'open', color: '#6B7280' },
    { name: 'Booked', outcome: 'open', color: '#2563EB', grants_portal: true },
    { name: 'Won', outcome: 'won', color: '#059669' },
    { name: 'Lost', outcome: 'lost', color: '#DC2626' },
  ],
})).data as { id: string; stages: { id: string; name: string }[] };

const proposal = async (id: string) => (await api.call('GET', `/proposals/${id}`)).data;

test('a proposal with a space, a menu and a discount is sent, accepted, and the deal moves with its charges', async ({ page }) => {
  test.setTimeout(180_000);

  const pipelineName = `Weddings ${run}`;
  const pipeline = await pipelineFor(pipelineName);
  const booked = pipeline.stages.find(s => s.name === 'Booked')!;
  const contact = (await api.call('POST', '/contacts', { name: `Bride ${run}`, email: `bride-${run}@example.test` })).data;
  const deal = (await api.call('POST', '/deals', {
    contact_id: contact.id, title: `Wedding ${run}`, stage_id: pipeline.stages.find(s => s.name === 'Proposal')!.id,
  })).data;
  const space = (await api.call('POST', '/resources', { name: `Garden ${run}` })).data;
  const menu = (await api.call('POST', '/menus', {
    names: { en: `Wedding menu ${run}` },
    price_per_person: '40.00',
    groups: [{ names: { en: 'Main' }, min_choices: 1, max_choices: 1, per_guest: false, options: [{ names: { en: 'Fish' } }] }],
  })).data;

  // ── The pipeline: an accepted proposal moves the deal to "Booked" ────────
  await page.goto('/settings/pipelines');
  await page.getByTestId('pipeline-list').getByText(pipelineName).click();
  // Exactly "Booked": "Automatic (Booked)" is listed first.
  await pickOption(page, 'pipeline-proposal-stage', /^\s*Booked\s*$/);
  await page.getByTestId('pipeline-proposal-stage-save').click();
  await expect.poll(async () => {
    const all = (await api.call('GET', '/pipelines')).data.pipelines;
    // The raw setting: Automatic would resolve to "Booked" too (the first stage opening the portal).
    return all.find((p: { id: string }) => p.id === pipeline.id)?.proposal_accepted_stage_id ?? null;
  }).toBe(booked.id);

  // ── New proposal, from the deal ─────────────────────────────────────────
  await page.goto(`/deals/${deal.id}`);
  const card = page.getByTestId('deal-proposals');
  await expect(card).toBeVisible();
  await card.getByTestId('proposal-new').click();
  await expect(page).toHaveURL(/\/proposals\/[^/]+$/);
  const proposalId = page.url().split('/').pop()!;
  await expect(page.getByTestId('proposal-state')).toHaveAttribute('data-state', 'draft');

  // The header: the space, the dates (free), the guests, the validity.
  await pickOption(page, 'proposal-space', `Garden ${run}`);
  await input(page, 'proposal-starts-on').fill(day(90));
  await input(page, 'proposal-guests').fill('50');
  await input(page, 'proposal-valid-until').fill(day(14));
  await expect(page.getByTestId('proposal-availability')).toHaveAttribute('data-state', 'free');

  // The lines: the space at 2000, the menu at 40 × 50 guests, 300 off.
  await page.getByTestId('line-add-space').click();
  await expect(input(page, 'line-picker-select')).toBeVisible();
  await page.getByTestId('line-picker-add').click();
  await input(page, 'line-0-price').fill('2000');

  await page.getByTestId('line-add-menu').click();
  await pickOption(page, 'line-picker-select', `Wedding menu ${run}`);
  await page.getByTestId('line-picker-add').click();
  await expect(page.getByTestId('line-1')).toHaveAttribute('data-kind', 'menu');
  await expect(page.getByTestId('line-1-per-guest')).toHaveAttribute('data-on', 'true');
  await expect(input(page, 'line-1-quantity')).toHaveValue('50');
  await expect(input(page, 'line-1-price')).toHaveValue('40.00');

  await page.getByTestId('line-add-discount').click();
  await input(page, 'line-2-price').fill('300');

  // Dragged: the menu goes first.
  await page.getByTestId('line-1-drag').dragTo(page.getByTestId('line-0'));
  await expect(page.getByTestId('line-0')).toHaveAttribute('data-kind', 'menu');

  // Tax and payment terms: 10%, a 25% deposit and the balance.
  await input(page, 'proposal-tax-rate').fill('10');
  await input(page, 'terms-deposit-percent').fill('25');
  await input(page, 'terms-deposit-days').fill('7');
  await input(page, 'terms-instalments').fill('0');
  await input(page, 'terms-balance-days').fill('30');
  await input(page, 'proposal-terms').fill(`Terms of the wedding ${run}.`);

  // (2000 + 2000 − 300) × 1.10 = 4070.00; 25% now, the rest 30 days before.
  await expect(page.getByTestId('proposal-subtotal')).toHaveAttribute('data-amount', '4000.00');
  await expect(page.getByTestId('proposal-discount')).toHaveAttribute('data-amount', '300.00');
  await expect(page.getByTestId('proposal-tax')).toHaveAttribute('data-amount', '370.00');
  await expect(page.getByTestId('proposal-total')).toHaveAttribute('data-amount', '4070.00');
  const schedule = page.getByTestId('schedule-line');
  await expect(schedule).toHaveCount(2);
  await expect(schedule.nth(0)).toHaveAttribute('data-amount', '1017.50');
  await expect(schedule.nth(0)).toHaveAttribute('data-due', day(7));
  await expect(schedule.nth(1)).toHaveAttribute('data-amount', '3052.50');
  await expect(schedule.nth(1)).toHaveAttribute('data-due', day(60));

  await page.getByTestId('proposal-save').click();
  await expect(page.getByTestId('proposal-save')).toBeHidden();
  const saved = await proposal(proposalId);
  expect(saved.total).toBe('4070.00');
  expect(saved.lines.map((l: { kind: string }) => l.kind)).toEqual(['menu', 'space', 'discount']);
  expect(saved.lines[0].per_guest).toBe(true);
  expect(Number(saved.lines[0].quantity)).toBe(50);

  // ── Preview PDF ─────────────────────────────────────────────────────────
  await page.getByTestId('proposal-preview').click();
  const viewer = page.getByTestId('proposal-pdf-viewer');
  await expect(viewer).toBeVisible();
  await expect(viewer.getByTestId('proposal-pdf-frame')).toHaveAttribute('src', /^blob:/);
  await viewer.getByTestId('proposal-pdf-close').click();
  await expect(viewer).toBeHidden();

  // ── Send: the contact has no account, so an invitation goes to her e-mail ─
  await page.getByTestId('proposal-send').click();
  const send = page.getByTestId('proposal-send-form');
  await expect(send).toHaveAttribute('data-recipient', 'invitation');
  await expect(send).toContainText(`bride-${run}@example.test`);
  await send.getByTestId('proposal-send-confirm').click();
  await expect(send).toBeHidden();
  await expect(page.getByTestId('proposal-state')).toHaveAttribute('data-state', 'sent');
  await expect(page.getByTestId('proposal-pdf')).toBeVisible();
  await expect(page.getByTestId('proposal-send')).toHaveCount(0);
  // Fixed once sent: nothing in it can be changed.
  await expect(input(page, 'proposal-title')).toBeDisabled();
  await expect(page.getByTestId('line-add-space')).toHaveCount(0);

  const sent = await proposal(proposalId);
  expect(sent.state).toBe('sent');
  expect(sent.pdf_sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(sent.booking?.state).toBe('held');
  await expect(page.getByTestId('proposal-booking')).toHaveAttribute('data-state', 'held');

  // The card on the deal shows it sent.
  await page.goto(`/deals/${deal.id}`);
  await expect(page.getByTestId('deal-proposal').first()).toHaveAttribute('data-state', 'sent');
  await page.getByTestId('deal-proposal').first().click();
  await expect(page).toHaveURL(new RegExp(`/proposals/${proposalId}$`));

  // ── Record acceptance (signed on paper) ─────────────────────────────────
  await page.getByTestId('proposal-record-acceptance').click();
  const accept = page.getByTestId('proposal-accept-form');
  await input(page, 'acceptance-signer-input').fill(`Bride ${run}`);
  await input(page, 'acceptance-note-input').fill('Signed on paper at the tasting');
  await accept.getByTestId('acceptance-save').click();
  await expect(accept).toBeHidden();
  await expect(page.getByTestId('proposal-state')).toHaveAttribute('data-state', 'accepted');
  const evidence = page.getByTestId('proposal-acceptance');
  await expect(evidence).toHaveAttribute('data-via', 'staff');
  await expect(evidence.getByTestId('acceptance-signer')).toHaveText(`Bride ${run}`);
  await expect(evidence.getByTestId('acceptance-note')).toHaveText('Signed on paper at the tasting');

  // The signed copy comes with the acceptance's answer.
  await expect(page.getByTestId('proposal-signed-pdf')).toBeVisible();
  expect((await proposal(proposalId)).files.signed_pdf.sha256).toMatch(/^[0-9a-f]{64}$/);
  await page.getByTestId('proposal-signed-pdf').click();
  await expect(page.getByTestId('proposal-pdf-frame')).toHaveAttribute('src', /^blob:/);
  await page.getByTestId('proposal-pdf-close').click();

  // ── The deal moved, worth the total ─────────────────────────────────────
  const moved = (await api.call('GET', `/deals/${deal.id}`)).data;
  const movedDeal = moved.deal ?? moved;
  expect(movedDeal.stage_id).toBe(booked.id);
  expect(Number(movedDeal.value)).toBe(4070);

  // ── The charges appear on the event: the deposit and the balance ────────
  const events = (await api.call('GET', `/events?deal_id=${deal.id}`)).data as { id: string; state: string }[];
  expect(events).toHaveLength(1);
  expect(events[0].state).toBe('confirmed');
  const charges = (await api.call('GET', `/events/${events[0].id}/charges`)).data.charges as { amount: string }[];
  expect(charges.map(c => c.amount)).toEqual(['1017.50', '3052.50']);

  await page.goto(`/events/${events[0].id}`);
  await page.getByTestId('tab-payments').click();
  await expect(page.getByTestId('payments-tab').getByTestId('charge-row')).toHaveCount(2);
  await expect(page.getByTestId('payments-tab').getByTestId('payments-total')).toHaveAttribute('data-amount', '4070.00');
});

test('Settings > Proposals number new proposals, Management > Proposals finds them, and a contact with no e-mail cannot be sent one', async ({ page }) => {
  const prefix = `Q${run.slice(-4).toUpperCase()}`;

  await page.goto('/settings/proposals');
  await expect(page.getByTestId('proposal-settings')).toBeVisible();
  await input(page, 'proposal-settings-prefix').fill(prefix);
  await input(page, 'proposal-settings-validity').fill('21');
  await input(page, 'proposal-settings-deposit-percent').fill('40');
  await page.getByTestId('proposal-settings-lang-en').click();
  await input(page, 'proposal-settings-terms').fill(`Default terms ${run}`);
  await page.getByTestId('proposal-settings-save').click();
  await expect(page.getByTestId('proposal-settings-save')).toBeDisabled();

  const settings = (await api.call('GET', '/proposal-settings')).data;
  expect(settings.number_prefix).toBe(prefix);
  expect(Number(settings.default_validity_days)).toBe(21);
  expect(Number(settings.default_payment_terms.deposit_percent)).toBe(40);
  expect(settings.default_terms.en).toBe(`Default terms ${run}`);

  // A new proposal takes them: the number, the terms, the deposit.
  const contact = (await api.call('POST', '/contacts', { name: `No mail ${run}` })).data;
  const deal = (await api.call('POST', '/deals', { contact_id: contact.id, title: `Gala ${run}` })).data;
  const created = (await api.call('POST', `/deals/${deal.id}/proposals`, { title: `Gala ${run}` })).data;
  expect(created.number).toMatch(new RegExp(`^${prefix}-\\d{4}-\\d{4}$`));

  await page.goto(`/proposals/${created.id}`);
  await expect(input(page, 'proposal-terms')).toHaveValue(`Default terms ${run}`);
  await expect(input(page, 'terms-deposit-percent')).toHaveValue('40');

  // Sending asks first, and says this contact cannot get it.
  await page.getByTestId('line-add-custom').click();
  await input(page, 'line-0-description').fill('Gala dinner');
  await input(page, 'line-0-price').fill('500');
  await page.getByTestId('proposal-send').click();
  const send = page.getByTestId('proposal-send-form');
  await expect(send).toHaveAttribute('data-recipient', 'none');
  await expect(send.getByTestId('proposal-send-confirm')).toBeDisabled();
  await page.keyboard.press('Escape');
  expect((await proposal(created.id)).state).toBe('draft');

  // Management > Proposals: searched by number, filtered by state.
  await page.goto('/proposals');
  await input(page, 'proposals-search').fill(created.number);
  const row = page.locator(`[data-testid="proposal-row"][data-number="${created.number}"]`);
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute('data-state', 'draft');
  await pickOption(page, 'proposals-state', 'Accepted');
  await expect(row).toHaveCount(0);
  await pickOption(page, 'proposals-state', 'Draft');
  await expect(row).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/proposals/${created.id}$`));
});
