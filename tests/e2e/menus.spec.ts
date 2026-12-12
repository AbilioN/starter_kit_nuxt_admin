import type { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';

/**
 * Menus and the client portal's modules (root docs/30 §7, the panel part):
 * a menu built through the screen, the menu switched on in a pipeline, an
 * event of that pipeline showing the Menu tab, the selection approved, and
 * the kitchen sheet counting plates per table. A second test switches the
 * menu on for one event only.
 *
 * The menu is written in two languages and its first dish gets a photo
 * (docs/31 §7): the e2e tenant runs en, pt, es and fr, so the editor shows
 * a tab for each.
 *
 * Spaces, layouts, deals, events and guests are prepared through the API
 * (their own specs click those forms).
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

/** Far enough ahead that the menu's default deadline (30 days before) has not passed. */
const future = (days: number) => {
  const d = new Date(Date.now() + days * 86_400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Two tables of four, labelled "1" and "2": the sheet groups plates by those labels. */
const tableOf = (id: string, label: string, x: number) => ({
  id, kind: 'circle', layer: 'furniture', type: 'round_table_10', x, y: 600, w: 160, h: 160, label,
  seats: Array.from({ length: 4 }, (_, i) => ({ id: `${id}.s${i + 1}`, x: [0, 115, 0, -115][i], y: [-115, 0, 115, 0][i], label: String(i + 1) })),
});

const DOCUMENT = {
  schema: 1, unit: 'cm', bounds: { w: 1600, h: 1200 }, icons: {},
  elements: [tableOf('t1', '1', 500), tableOf('t2', '2', 1100)],
};

/** A pipeline of its own, so switching its menu on touches no other spec. */
const pipelineFor = async (name: string) => {
  const pipeline = (await api.call('POST', '/pipelines', {
    name,
    stages: [
      { name: 'New', outcome: 'open', color: '#6B7280' },
      { name: 'Won', outcome: 'won', color: '#059669', grants_portal: true },
      { name: 'Lost', outcome: 'lost', color: '#DC2626' },
    ],
  })).data;
  return pipeline;
};

/** A deal in that pipeline with an event on a two-table space, confirmed. */
const eventFor = async (pipeline: { stages: { id: string; name: string }[] }, label: string) => {
  const stage = pipeline.stages.find(s => s.name === 'New')!;
  const contact = (await api.call('POST', '/contacts', { name: `Host ${label} ${run}`, email: `host-${label}-${run}@example.test` })).data;
  const deal = (await api.call('POST', '/deals', { contact_id: contact.id, title: `Dinner ${label} ${run}`, stage_id: stage.id })).data;
  const space = (await api.call('POST', '/resources', { name: `Dining room ${label} ${run}` })).data;
  const layout = (await api.call('POST', `/resources/${space.id}/layouts`, { name: 'Dinner' })).data;
  await api.call('PUT', `/space-layouts/${layout.id}/document`, { base_version: 0, document: DOCUMENT });
  const event = (await api.call('POST', '/events', {
    resource_id: space.id, layout_id: layout.id, deal_id: deal.id, date: future(90), state: 'confirmed',
  })).data;
  return { deal, event };
};

/** The smallest valid PNG: one pixel. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const check = async (page: Page, testId: string) => {
  const box = page.getByTestId(testId).locator('input').first();
  if (!(await box.isChecked())) await box.check();
};

test('a menu is built, switched on in a pipeline, approved on an event, and the kitchen sheet counts per table', async ({ page }) => {
  const menuName = `Classic ${run}`;

  // ── 1. The menu, through the screen ─────────────────────────────────────
  await page.goto('/settings/menus');
  await page.getByTestId('menu-new').click();
  await expect(page).toHaveURL(/\/settings\/menus\/new$/);

  await page.getByTestId('menu-lang-en').click();
  await page.getByTestId('menu-name').locator('input').fill(menuName);
  await page.getByTestId('menu-description').locator('textarea').first().fill('Three courses, seasonal.');
  await page.getByTestId('menu-price').locator('input').fill('85');

  // Course 1: a main course where each guest gets one of the picked dishes.
  await page.getByTestId('course-0-name').locator('input').fill('Main course');
  await page.getByTestId('course-0-per-guest').click();
  await page.getByTestId('course-0-min').locator('input').fill('1');
  await page.getByTestId('course-0-max').locator('input').fill('2');
  await page.getByTestId('course-0-dish-0-name').locator('input').fill('Veal');
  await page.getByTestId('course-0-dish-0-allergens-toggle').click();
  await page.getByTestId('course-0-dish-0-allergen-milk').click();
  await page.getByTestId('course-0-dish-add').click();
  await page.getByTestId('course-0-dish-1-name').locator('input').fill('Mushroom risotto');
  await page.getByTestId('course-0-dish-1-tag-vegetarian').click();
  await page.getByTestId('course-0-dish-1-price').locator('input').fill('5');

  // Course 2: a dessert served to everyone.
  await page.getByTestId('course-add').click();
  await page.getByTestId('course-1-name').locator('input').fill('Dessert');
  await page.getByTestId('course-1-dish-0-name').locator('input').fill('Chocolate cake');

  // In Portuguese too: the menu's name, the first course and its first dish.
  // Both Portuguese and Spanish now lack something English has, and say so.
  await expect(page.getByTestId('menu-lang-pt')).toHaveAttribute('data-missing', 'true');
  await page.getByTestId('menu-lang-pt').click();
  await expect(page.getByTestId('menu-name').locator('input')).toHaveValue('');
  await page.getByTestId('menu-name').locator('input').fill(`Clássico ${run}`);
  await page.getByTestId('course-0-name').locator('input').fill('Prato principal');
  await page.getByTestId('course-0-dish-0-name').locator('input').fill('Vitela');
  await expect(page.getByTestId('menu-lang-es')).toHaveAttribute('data-missing', 'true');
  await expect(page.getByTestId('menu-lang-en')).toHaveAttribute('data-missing', 'false');
  await page.getByTestId('menu-lang-en').click();
  await expect(page.getByTestId('menu-name').locator('input')).toHaveValue(menuName);

  await page.getByTestId('menu-save').click();
  await expect(page).toHaveURL(/\/settings\/menus\/[0-9a-f-]{36}$/);

  // A photo on the first dish, now that it is saved (docs/31 §3).
  await page.getByTestId('course-0-dish-0-photo-input').setInputFiles({ name: 'veal.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('course-0-dish-0-photo-0')).toBeVisible();

  const menu = (await api.call('GET', '/menus')).data.find((m: { name: string }) => m.name === menuName);
  expect(menu).toBeTruthy();
  expect(menu.price_per_person).toBe('85.00');
  expect(menu.groups.map((g: { name: string; per_guest: boolean }) => [g.name, g.per_guest])).toEqual([['Main course', true], ['Dessert', false]]);
  const main = menu.groups[0];
  expect(main.options.map((o: { name: string }) => o.name)).toEqual(['Veal', 'Mushroom risotto']);
  expect(main.options[0].allergens).toEqual(['milk']);
  expect(main.options[1].tags).toEqual(['vegetarian']);
  expect(main.options[1].extra_price).toBe('5.00');
  expect(menu.names).toEqual({ en: menuName, pt: `Clássico ${run}` });
  expect(menu.descriptions).toEqual({ en: 'Three courses, seasonal.' });
  expect(main.names).toEqual({ en: 'Main course', pt: 'Prato principal' });
  expect(main.options[0].names).toEqual({ en: 'Veal', pt: 'Vitela' });
  expect(main.options[0].photos).toHaveLength(1);
  expect(main.options[0].photos[0].url).toMatch(/^https?:\/\//);
  expect(main.options[1].photos).toEqual([]);

  await page.goto('/settings/menus');
  await expect(page.getByTestId(`menu-row-${menuName}`)).toBeVisible();

  // ── 2. The menu switched on in a pipeline ───────────────────────────────
  const pipelineName = `Weddings ${run}`;
  const pipeline = await pipelineFor(pipelineName);

  await page.goto('/settings/pipelines');
  await page.getByTestId('pipeline-list').getByText(pipelineName).click();
  const portal = page.getByTestId('pipeline-portal');
  await expect(portal).toBeVisible();
  await check(page, 'pipeline-portal-menu');
  await page.getByTestId('pipeline-portal-close-days').locator('input').fill('21');
  await page.getByTestId('pipeline-portal-save').click();

  await expect.poll(async () => {
    const all = (await api.call('GET', '/pipelines')).data.pipelines;
    return all.find((p: { id: string }) => p.id === pipeline.id)?.portal_modules ?? null;
  }).toMatchObject({ guests: true, seating: true, menu: true, menu_close_days: 21 });

  // ── 3. An event of that pipeline, with three guests seated at two tables ─
  const { event } = await eventFor(pipeline, 'a');
  const guests = (await api.call('POST', `/events/${event.id}/guests`, {
    guests: [
      { name: `Ana ${run}` },
      { name: `Rui ${run}`, tags: ['vegetarian'], allergy_note: 'Shellfish' },
      { name: `Kid ${run}`, tags: ['child'] },
    ],
  })).data;
  await api.call('PUT', `/events/${event.id}/seats/t1.s1`, { guest_id: guests[0].id });
  await api.call('PUT', `/events/${event.id}/seats/t1.s2`, { guest_id: guests[1].id });
  await api.call('PUT', `/events/${event.id}/seats/t2.s1`, { guest_id: guests[2].id });

  await page.goto(`/events/${event.id}`);
  await page.getByTestId('tab-menu').click();
  const tab = page.getByTestId('menu-tab');
  await expect(tab.getByTestId('menu-state')).toHaveAttribute('data-state', 'draft');

  // ── 4. The selection, saved and approved ────────────────────────────────
  await tab.getByTestId(`menu-choice-${menuName}`).locator('input').check();
  await tab.getByTestId('menu-option-Veal').locator('input').check();
  await tab.getByTestId('menu-option-Mushroom risotto').locator('input').check();
  await tab.getByTestId('menu-option-Chocolate cake').locator('input').check();
  await tab.getByTestId('menu-save').click();
  await expect(tab.getByTestId('menu-save')).toBeHidden();

  await tab.getByTestId('menu-approve').click();
  await expect(tab.getByTestId('menu-state')).toHaveAttribute('data-state', 'approved');
  await expect(tab.getByTestId('menu-locked')).toBeVisible();

  // The vegetarian guest is suggested the risotto; the others, and the child
  // (no children's menu), the veal. The cake is served to all three.
  await expect(tab.getByTestId('menu-adults')).toHaveText('2');
  await expect(tab.getByTestId('menu-children')).toHaveText('1');
  const view = (await api.call('GET', `/events/${event.id}/menu`)).data;
  expect(view.state).toBe('approved');
  const plates = Object.fromEntries(view.summary.plates.map((p: { name: string; count: number }) => [p.name, p.count]));
  expect(plates).toMatchObject({ Veal: 2, 'Mushroom risotto': 1, 'Chocolate cake': 3 });
  // 3 × 85 + the risotto's 5 supplement.
  expect(view.summary.estimated_total).toBe('260.00');

  // ── 5. The kitchen sheet, per table ─────────────────────────────────────
  await tab.getByTestId('menu-sheet').click();
  const sheet = page.getByTestId('kitchen-sheet');
  await expect(sheet).toBeVisible();
  const table1 = sheet.getByTestId('sheet-table-1');
  await expect(table1).toContainText('1 × Veal');
  await expect(table1).toContainText('1 × Mushroom risotto');
  await expect(table1).toContainText('2 × Chocolate cake');
  await expect(table1).toContainText('Shellfish');
  const table2 = sheet.getByTestId('sheet-table-2');
  await expect(table2).toContainText('1 × Veal');
  await expect(table2).toContainText('1 × Chocolate cake');
  await page.getByTestId('sheet-close').click();
  await expect(sheet).toBeHidden();

  // ── 6. Each guest's dish in the guest list ──────────────────────────────
  await page.getByTestId('tab-seating').click();
  const rui = page.getByTestId('guest-row').filter({ hasText: `Rui ${run}` });
  await expect(rui.getByTestId('guest-dish')).toContainText('Mushroom risotto');
});

test('the menu is switched on for one event, and back to the pipeline', async ({ page }) => {
  // The default pipeline keeps the menu off; this event switches it on alone.
  const pipeline = await pipelineFor(`Corporate ${run}`);
  const { event } = await eventFor(pipeline, 'b');

  await page.goto(`/events/${event.id}`);
  await expect(page.getByTestId('event-heading')).toBeVisible();
  await expect(page.getByTestId('tab-menu')).toHaveCount(0);

  await page.getByTestId('event-portal').click();
  await page.getByTestId('event-portal-menu-on').click();
  await page.getByTestId('event-portal-save').click();
  await expect(page.getByTestId('event-portal-form')).toBeHidden();

  await expect(page.getByTestId('tab-menu')).toBeVisible();
  const detail = (await api.call('GET', `/events/${event.id}`)).data;
  expect(detail.portal_modules.override).toEqual({ menu: true });
  expect(detail.portal_modules.pipeline.menu).toBe(false);
  expect(detail.portal_modules.effective.menu).toBe(true);

  await page.getByTestId('event-portal').click();
  await page.getByTestId('event-portal-reset').click();
  await expect(page.getByTestId('event-portal-form')).toBeHidden();
  await expect(page.getByTestId('tab-menu')).toHaveCount(0);
  expect((await api.call('GET', `/events/${event.id}`)).data.portal_modules.override).toBeNull();
});
