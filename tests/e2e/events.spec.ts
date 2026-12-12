import type { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';

/**
 * Events on a space (root docs/28, increment 2), through the screen: a date
 * booked for the tenant's own event and for a deal, the box office selling
 * seats by label, and guests seated by label and on the map.
 *
 * Spaces and layouts are prepared through the API (spaces.spec.ts clicks
 * those forms); the plan is a Konva canvas, read and clicked through
 * window.Konva, where every seat circle carries its `seatId`.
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

/** A day of the current month, so the event shows on the calendar's first page. */
const day = (n: number) => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(n)}`;
};

/** A row of ten seats, "A1"…"A10", as the rows generator draws one. */
const seatRow = (id: string, letter: string, y: number, section?: string) => ({
  id, kind: 'rect', layer: 'furniture', type: 'seat_row', x: 1000, y, w: 500, h: 50,
  label: letter, props: { row_label: letter },
  seats: Array.from({ length: 10 }, (_, i) => ({
    id: `${id}.s${i + 1}`, x: -225 + 50 * i, y: 0, label: `${letter}${i + 1}`, ...(section ? { section } : {}),
  })),
});

/** A round table of ten, numbered like the banquet generator numbers them. */
const table = (id: string, number: string, x: number, y: number) => ({
  id, kind: 'circle', layer: 'furniture', type: 'round_table_10', x, y, w: 180, h: 180, label: number,
  seats: Array.from({ length: 10 }, (_, i) => {
    const angle = (i * 2 * Math.PI) / 10;
    return {
      id: `${id}.s${i + 1}`,
      x: Math.round(125 * Math.sin(angle) * 10) / 10,
      y: Math.round(-125 * Math.cos(angle) * 10) / 10,
      rotation: Math.round((angle * 180) / Math.PI * 10) / 10,
      label: String(i + 1),
    };
  }),
});

/** Row A is the VIP section, row B the default one, and table 7 sits behind them: 30 seats. */
const DOCUMENT = {
  schema: 1, unit: 'cm', bounds: { w: 2000, h: 1500 }, icons: {},
  elements: [seatRow('rowA', 'A', 400, 'VIP'), seatRow('rowB', 'B', 550), table('t7', '7', 1000, 1050)],
};

const spaceWithLayout = async (name: string) => {
  const space = (await api.call('POST', '/resources', { name })).data;
  const layout = (await api.call('POST', `/resources/${space.id}/layouts`, { name: 'Gala' })).data;
  await api.call('PUT', `/space-layouts/${layout.id}/document`, { base_version: 0, document: DOCUMENT });
  return { space, layout };
};

const ownEvent = async (title: string, date: string, sellsSeats: boolean) => {
  const { space, layout } = await spaceWithLayout(`Hall ${title}`);
  return (await api.call('POST', '/events', {
    resource_id: space.id, layout_id: layout.id, title, date, state: 'confirmed', sells_seats: sellsSeats,
  })).data;
};

const pickOption = async (page: Page, testId: string, text: string) => {
  await page.getByTestId(testId).click();
  await page.locator('.v-overlay--active .v-list-item', { hasText: text }).first().click();
};

/** The fill of one seat on the visible plan: the seat map's colour for it. */
const seatFill = (page: Page, seatId: string) => page.evaluate((id) => {
  const konva = (window as unknown as { Konva: { stages: any[] } }).Konva;
  for (const stage of konva.stages) {
    if ((stage.container() as HTMLElement).offsetParent === null) continue;
    const seat = stage.find('.plan-seat').find((node: any) => node.getAttr('seatId') === id);
    if (seat) return seat.fill() as string;
  }
  return null;
}, seatId);

/** Clicks one seat of the visible plan, where the canvas draws it. */
const clickSeat = async (page: Page, seatId: string) => {
  const at = await page.evaluate((id) => {
    const konva = (window as unknown as { Konva: { stages: any[] } }).Konva;
    for (const stage of konva.stages) {
      const container = stage.container() as HTMLElement;
      if (container.offsetParent === null) continue;
      const seat = stage.find('.plan-seat').find((node: any) => node.getAttr('seatId') === id);
      if (!seat) continue;
      const box = seat.getClientRect();
      const origin = container.getBoundingClientRect();
      return { x: origin.x + box.x + box.width / 2, y: origin.y + box.y + box.height / 2 };
    }
    return null;
  }, seatId);
  if (!at) throw new Error(`seat ${seatId} is not on the visible plan`);
  await page.mouse.click(at.x, at.y);
};

/** Clicks the middle of one element of the visible plan (the editor selects it). */
const clickElement = async (page: Page, elementId: string) => {
  const at = await page.evaluate((id) => {
    const konva = (window as unknown as { Konva: { stages: any[] } }).Konva;
    for (const stage of konva.stages) {
      const container = stage.container() as HTMLElement;
      if (container.offsetParent === null) continue;
      const node = stage.find('.plan-element').find((n: any) => n.id() === id);
      if (!node) continue;
      const box = node.getClientRect();
      const origin = container.getBoundingClientRect();
      return { x: origin.x + box.x + box.width / 2, y: origin.y + box.y + box.height / 2 };
    }
    return null;
  }, elementId);
  if (!at) throw new Error(`element ${elementId} is not on the visible plan`);
  await page.mouse.click(at.x, at.y);
};

const GREEN = '#16A34A';
const RED = '#DC2626';

test('an own event is booked through the form, from a layout, with seats on sale', async ({ page }) => {
  const title = `Gala ${run}`;
  const { space } = await spaceWithLayout(`Ballroom ${run}`);

  await page.goto('/events');
  await page.getByTestId('events-new').click();
  await page.getByTestId('booking-title').locator('input').fill(title);
  await pickOption(page, 'booking-resource', `Ballroom ${run}`);
  await page.getByTestId('booking-date').locator('input').fill(day(20));
  await pickOption(page, 'booking-layout', 'Gala');
  await page.getByTestId('booking-sells-seats').locator('input').check();
  await page.getByTestId('booking-save').click();

  await expect(page).toHaveURL(/\/events\/[0-9a-f-]{36}$/);
  const eventId = page.url().split('/').pop()!;
  await expect(page.getByTestId('event-heading')).toHaveText(title);
  await expect(page.getByTestId('tab-box-office')).toBeVisible();

  // Still a hold: prices can be set, but nothing is sold until it is confirmed.
  await page.getByTestId('tab-box-office').click();
  await expect(page.getByTestId('box-sell-held')).toBeVisible();
  await expect(page.getByTestId('box-sell')).toHaveCount(0);

  const event = (await api.call('GET', `/events/${eventId}`)).data;
  expect(event.resource.id).toBe(space.id);
  expect(event.state).toBe('held');
  expect(event.plan.sells_seats).toBe(true);
  expect(event.plan.capacity_seated).toBe(30);
  expect(event.plan.document.elements).toHaveLength(3);

  // On the calendar, this month.
  await page.goto('/events');
  await expect(page.getByTestId(`event-row-${eventId}`)).toContainText(title);
});

test('the box office sells seats typed as labels, refuses one sold meanwhile, and a cancelled sale frees its seat', async ({ page }) => {
  const event = await ownEvent(`Concert ${run}`, day(21), true);

  await page.goto(`/events/${event.id}`);
  await page.getByTestId('tab-box-office').click();

  // The price list: the default section and the VIP row.
  await page.getByTestId('price-default').locator('input').fill('25');
  await page.getByTestId('price-VIP').locator('input').fill('40');
  await page.getByTestId('prices-save').click();
  await expect.poll(async () => (await api.call('GET', `/events/${event.id}`)).data.prices
    .map((p: { section: string; price: string }) => `${p.section}=${Number(p.price)}`).sort())
    .toEqual(['=25', 'VIP=40']);

  // Three seats by label and range: two VIP, one default.
  await page.getByTestId('seats-input').locator('input').fill('A1-A2, B3');
  await page.getByTestId('seats-input').locator('input').press('Enter');
  await expect(page.getByTestId('basket-count')).toContainText('3');
  await expect(page.getByTestId('basket-total')).toContainText('105');

  // A buyer created on the spot.
  await page.getByTestId('buyer-new').click();
  await page.getByTestId('contact-new-name').locator('input').fill(`Buyer ${run}`);
  await page.getByTestId('contact-new-email').locator('input').fill(`buyer-${run}@example.test`);
  await page.getByTestId('contact-new-save').click();
  await expect(page.getByTestId('contact-new-form')).toBeHidden();

  // Meanwhile a colleague sells B3 to someone else.
  const other = (await api.call('POST', '/contacts', { name: `Walk-in ${run}` })).data;
  await api.call('POST', `/events/${event.id}/sales`, { contact_id: other.id, seat_ids: ['rowB.s3'] });

  await page.getByTestId('sell').click();
  await expect(page.getByTestId('sell-error')).toContainText('B3');
  await expect(page.getByTestId('basket-count')).toContainText('2');
  await expect.poll(() => seatFill(page, 'rowB.s3')).toBe(RED);

  // The rest of the basket sells.
  await page.getByTestId('sell').click();
  const ours = page.getByTestId('sale-row').filter({ hasText: 'A1, A2' });
  await expect(ours).toContainText(`Buyer ${run}`);
  await expect(ours.getByTestId('sale-state')).toHaveAttribute('data-state', 'pending');
  await expect.poll(() => seatFill(page, 'rowA.s1')).toBe(RED);

  // A sold seat cannot be picked again.
  await page.getByTestId('seats-input').locator('input').fill('A1');
  await page.getByTestId('seats-apply').click();
  await expect(page.getByTestId('seats-input-error')).toContainText('A1');
  await expect(page.getByTestId('basket-count')).toContainText('0');

  // Paid by hand.
  await ours.getByTestId('sale-paid').click();
  await expect(ours.getByTestId('sale-state')).toHaveAttribute('data-state', 'paid');

  // The colleague's sale is cancelled: B3 is free again and can be picked.
  const theirs = page.getByTestId('sale-row').filter({ hasText: 'B3' });
  await theirs.getByTestId('sale-cancel').click();
  await page.getByTestId('sale-cancel-confirm').click();
  await expect(theirs.getByTestId('sale-state')).toHaveAttribute('data-state', 'cancelled');
  await expect.poll(() => seatFill(page, 'rowB.s3')).not.toBe(RED);

  await page.getByTestId('seats-input').locator('input').fill('b3');
  await page.getByTestId('seats-apply').click();
  await expect(page.getByTestId('basket-count')).toContainText('1');

  const seats = (await api.call('GET', `/events/${event.id}`)).data.seats;
  expect(Object.keys(seats).sort()).toEqual(['rowA.s1', 'rowA.s2']);
});

test('guests pasted as a list are seated by label and on the map', async ({ page }) => {
  const event = await ownEvent(`Wedding ${run}`, day(22), false);

  await page.goto(`/events/${event.id}`);
  await page.getByTestId('tab-seating').click();

  await page.getByTestId('guest-paste').click();
  await page.getByTestId('paste-text').locator('textarea').first().fill(`Ana ${run}\nBruno ${run}\n\nCarla ${run}\n`);
  await page.getByTestId('paste-group').locator('input').fill('Family');
  await page.getByTestId('paste-save').click();
  await expect(page.getByTestId('guest-row')).toHaveCount(3);
  await expect(page.getByTestId('guests-counter')).toContainText('3');

  // Bruno by label, as a ticket prints it: table 7, seat 4.
  const bruno = page.getByTestId('guest-row').filter({ hasText: `Bruno ${run}` });
  await bruno.getByTestId('guest-seat').click();
  await page.getByTestId('seat-label-input').locator('input').fill('7 · 4');
  await page.getByTestId('seat-label-save').click();
  await expect(bruno.getByTestId('guest-seat-label')).toContainText('7 · 4');
  await expect.poll(() => seatFill(page, 't7.s4')).toBe(GREEN);
  // A click at a position does not wait: let the dialog's scrim leave first.
  await expect(page.getByTestId('seat-label-form')).toBeHidden();

  // Ana by clicking her seat on the map.
  await clickSeat(page, 't7.s5');
  await expect(page.getByTestId('seat-card')).toContainText('7 · 5');
  await pickOption(page, 'seat-card-guest', `Ana ${run}`);
  await page.getByTestId('seat-card-assign').click();
  const ana = page.getByTestId('guest-row').filter({ hasText: `Ana ${run}` });
  await expect(ana.getByTestId('guest-seat-label')).toContainText('7 · 5');

  // A taken seat is refused by label too.
  const carla = page.getByTestId('guest-row').filter({ hasText: `Carla ${run}` });
  await carla.getByTestId('guest-seat').click();
  await page.getByTestId('seat-label-input').locator('input').fill('7 · 4');
  await page.getByTestId('seat-label-save').click();
  await expect(page.getByTestId('seat-label-error')).toBeVisible();
  await page.keyboard.press('Escape');

  const seats = (await api.call('GET', `/events/${event.id}`)).data.seats;
  expect(seats['t7.s4'].guest_name).toBe(`Bruno ${run}`);
  expect(seats['t7.s5'].guest_name).toBe(`Ana ${run}`);
});

test('a date is booked from a deal, and the same space on the same date is refused', async ({ page }) => {
  const contact = (await api.call('POST', '/contacts', { name: `Couple ${run}` })).data;
  const deal = (await api.call('POST', '/deals', { contact_id: contact.id, title: `Wedding party ${run}` })).data;
  const space = (await api.call('POST', '/resources', { name: `Garden ${run}` })).data;
  const date = day(23);

  await page.goto(`/deals/${deal.id}`);
  await expect(page.getByTestId('deal-events')).toBeVisible();
  await page.getByTestId('deal-book').click();
  await pickOption(page, 'booking-resource', `Garden ${run}`);
  await page.getByTestId('booking-date').locator('input').fill(date);
  await page.getByTestId('booking-save').click();

  await expect(page).toHaveURL(/\/events\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('event-deal')).toHaveText(`Wedding party ${run}`);
  await expect(page.getByTestId('event-state')).toHaveAttribute('data-state', 'held');

  await page.getByTestId('event-deal').click();
  await expect(page.getByTestId('deal-event')).toHaveCount(1);

  // The same space, the same day: refused, and the refusal names the dates only.
  await page.getByTestId('deal-book').click();
  await pickOption(page, 'booking-resource', `Garden ${run}`);
  await page.getByTestId('booking-date').locator('input').fill(date);
  await page.getByTestId('booking-save').click();
  await expect(page.getByTestId('booking-error')).toContainText(date);
  await expect(page.getByTestId('booking-form')).toBeVisible();

  const events = (await api.call('GET', `/events?deal_id=${deal.id}&include_released=1`)).data;
  expect(events).toHaveLength(1);
});

test('the event plan asks before unseating guests, and refuses to remove a sold seat', async ({ page }) => {
  const event = await ownEvent(`Dinner ${run}`, day(24), true);
  await api.call('PUT', `/events/${event.id}/prices`, { prices: [{ section: '', price: 10 }, { section: 'VIP', price: 20 }] });
  const buyer = (await api.call('POST', '/contacts', { name: `Early bird ${run}` })).data;
  await api.call('POST', `/events/${event.id}/sales`, { contact_id: buyer.id, seat_ids: ['rowA.s1'] });
  const [guest] = (await api.call('POST', `/events/${event.id}/guests`, { guests: [{ name: `Dora ${run}` }] })).data;
  await api.call('PUT', `/events/${event.id}/seats/t7.s4`, { guest_id: guest.id });

  await page.goto(`/events/${event.id}`);
  await expect(page.getByTestId('plan-editor').locator('.konvajs-content')).toBeVisible();

  // Table 7 goes: Dora loses her seat, which the screen asks about first.
  await clickElement(page, 't7');
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('plan-dirty')).toBeVisible();
  await page.getByTestId('plan-save').click();
  await expect(page.getByTestId('unseat-dialog')).toContainText(`Dora ${run}`);
  await expect(page.getByTestId('unseat-dialog')).toContainText('7 · 4');
  await page.getByTestId('unseat-confirm').click();
  await expect(page.getByTestId('plan-dirty')).toBeHidden();

  const after = (await api.call('GET', `/events/${event.id}`)).data;
  expect(after.plan.document.elements.map((e: { id: string }) => e.id)).toEqual(['rowA', 'rowB']);
  expect(after.guests[0].seat_id).toBeNull();

  // Row A holds a sold seat: removing it is refused, and the drawing stays.
  await clickElement(page, 'rowA');
  await page.keyboard.press('Delete');
  await page.getByTestId('plan-save').click();
  await expect(page.getByTestId('plan-editor').getByRole('alert')).toContainText('A1');
  await expect(page.getByTestId('plan-dirty')).toBeVisible();
  expect((await api.call('GET', `/events/${event.id}`)).data.plan.current_version).toBe(after.plan.current_version);

  // Nor is the date released while a sale is live.
  await page.getByTestId('event-release').click();
  await page.getByTestId('event-release-confirm').click();
  await expect(page.getByTestId('event-error')).toBeVisible();
  expect((await api.call('GET', `/events/${event.id}`)).data.state).toBe('confirmed');
});
