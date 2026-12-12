import type { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';

/**
 * Spaces and the floor-plan editor (root docs/28, increment 1), through the
 * screen: the room drawn and saved as a version, a layout filled by a
 * generator, priced chairs on the bill, and a save over a colleague's save.
 *
 * The plan is a Konva canvas, so it is driven by clicks at positions inside
 * it and checked through what the editor prints around it (the counter) and
 * what the API then holds.
 */
const run = unique();
let api: Api;

test.beforeAll(async () => {
  api = await Api.owner();
});

test.afterAll(async () => {
  await api.dispose();
});

/** The Konva stage: every layer's canvas sits inside this one element. */
const stage = (page: Page) => page.getByTestId('plan-editor').locator('.konvajs-content');

const clickStageAt = async (page: Page, fx: number, fy: number) => {
  const box = await stage(page).boundingBox();
  if (!box) throw new Error('the plan canvas is not on screen');
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
};

test('a space is created and its room drawn, saved as version 1', async ({ page }) => {
  const name = `Hall ${run}`;

  await page.goto('/settings/spaces');
  await page.getByTestId('space-new').click();
  await page.getByTestId('space-name').locator('input').fill(name);
  await page.getByTestId('space-save').click();
  await expect(page).toHaveURL(/\/settings\/spaces\/[0-9a-f-]{36}$/);
  const spaceId = page.url().split('/').pop()!;

  await page.getByTestId('structure-edit').click();
  await expect(page).toHaveURL(new RegExp(`/settings/spaces/${spaceId}/structure$`));
  await expect(stage(page)).toBeVisible();

  // Two columns, placed by arming the palette entry and clicking the room.
  await page.getByTestId('palette-column').click();
  await clickStageAt(page, 0.4, 0.5);
  await page.getByTestId('palette-column').click();
  await clickStageAt(page, 0.6, 0.5);
  await expect(page.getByTestId('plan-dirty')).toBeVisible();

  await page.getByTestId('plan-save').click();
  await expect(page.getByTestId('plan-dirty')).toBeHidden();

  const structure = (await api.call('GET', `/resources/${spaceId}/structure`)).data;
  expect(structure.version).toBe(1);
  expect(structure.document.elements.map((e: { type: string }) => e.type)).toEqual(['column', 'column']);
});

test('a layout is filled with a banquet and its capacity counted', async ({ page }) => {
  const space = (await api.call('POST', '/resources', { name: `Garden ${run}` })).data;

  await page.goto(`/settings/spaces/${space.id}`);
  await page.getByTestId('layout-new').click();
  await page.getByTestId('layout-name').locator('input').fill('Banquet');
  await page.getByTestId('layout-save').click();
  await expect(page).toHaveURL(/\/settings\/spaces\/layouts\/[0-9a-f-]{36}$/);
  const layoutId = page.url().split('/').pop()!;

  // The whole (empty, 20 × 15 m) room, round tables of 10.
  await page.getByTestId('fill-area').click();
  await page.getByTestId('generator-banquet').click();
  await page.getByTestId('generator-run').click();

  const seatCount = async () => Number((await page.getByTestId('plan-seats').innerText()).replace(/\D/g, ''));
  // The generator answers from the server: wait for the counter to move.
  await expect.poll(seatCount).toBeGreaterThanOrEqual(100);
  const seats = await seatCount();
  expect(seats % 10).toBe(0);

  await page.getByTestId('plan-save').click();
  await expect(page.getByTestId('plan-dirty')).toBeHidden();

  const layout = (await api.call('GET', `/space-layouts/${layoutId}`)).data;
  expect(layout.capacity_seated).toBe(seats);
  expect(layout.document.elements[0].seats).toHaveLength(10);

  await page.goto(`/settings/spaces/${space.id}`);
  await expect(page.getByTestId('layout-row-Banquet')).toContainText(String(seats));
});

test('priced chair models show on the bill of extras', async ({ page }) => {
  const key = `tiffany_${run}`.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40);
  await api.call('POST', '/plan-element-types', {
    key,
    labels: { en: `Tiffany ${run}` },
    category: 'seating', kind: 'rect', layer: 'furniture',
    default_w: 45, default_h: 45, seat_rule: { type: 'single' },
    unit_price: 3.5,
  });

  const space = (await api.call('POST', '/resources', { name: `Terrace ${run}` })).data;
  const layout = (await api.call('POST', `/resources/${space.id}/layouts`, { name: 'Head table' }))
    .data;
  const seats = Array.from({ length: 10 }, (_, i) => ({ id: `head.s${i + 1}`, x: 0, y: -125, label: String(i + 1), chair: key }));
  await api.call('PUT', `/space-layouts/${layout.id}/document`, {
    base_version: 0,
    document: {
      schema: 1, unit: 'cm', bounds: { w: 2000, h: 1500 }, icons: {},
      elements: [{ id: 'head', kind: 'circle', layer: 'furniture', type: 'round_table_10', x: 600, y: 600, w: 180, h: 180, seats }],
    },
  });

  await page.goto(`/settings/spaces/layouts/${layout.id}`);
  await expect(page.getByTestId('plan-extras-total')).toContainText('35.00');
});

test('saving over a colleague\'s save is refused and offers a reload', async ({ page }) => {
  const space = (await api.call('POST', '/resources', { name: `Barn ${run}` })).data;

  await page.goto(`/settings/spaces/${space.id}/structure`);
  await expect(stage(page)).toBeVisible();

  // A colleague saves the room while this editor is open on version 0.
  await api.call('PUT', `/resources/${space.id}/structure`, {
    base_version: 0,
    document: { schema: 1, unit: 'cm', bounds: { w: 2000, h: 1500 }, icons: {}, elements: [] },
  });

  await page.getByTestId('palette-column').click();
  await clickStageAt(page, 0.5, 0.5);
  await page.getByTestId('plan-save').click();

  await expect(page.getByTestId('plan-reload')).toBeVisible();
  await page.getByTestId('plan-reload').click();
  await expect(page.getByTestId('plan-dirty')).toBeHidden();
  expect((await api.call('GET', `/resources/${space.id}/structure`)).data.version).toBe(1);
});

test('geometric shapes stand in for furniture, and the seats they take are counted', async ({ page }) => {
  const space = (await api.call('POST', '/resources', { name: `Lounge ${run}` })).data;
  const layout = (await api.call('POST', `/resources/${space.id}/layouts`, { name: 'Shapes' })).data;

  await page.goto(`/settings/spaces/layouts/${layout.id}`);
  await expect(stage(page)).toBeVisible();
  const seatCount = async () => Number((await page.getByTestId('plan-seats').innerText()).replace(/\D/g, ''));

  // A round table drawn as a circle, six chairs around it. A placed shape
  // is selected, so the properties panel is its own.
  await page.getByTestId('palette-shape_circle').click();
  await clickStageAt(page, 0.3, 0.4);
  await page.getByTestId('prop-seat-mode-around').click();
  await page.getByTestId('prop-shape-seat-count').locator('input').fill('6');
  await page.getByTestId('prop-shape-seat-count').locator('input').press('Tab');
  await expect.poll(seatCount).toBe(6);

  // An armchair: a rectangle that is one seat, recoloured.
  await page.getByTestId('palette-shape_rect').click();
  await clickStageAt(page, 0.6, 0.4);
  await page.getByTestId('prop-seat-mode-single').click();
  await page.getByTestId('prop-fill-FCA5A5').click();
  await expect.poll(seatCount).toBe(7);

  // A triangular bar, no seats.
  await page.getByTestId('palette-shape_triangle').click();
  await clickStageAt(page, 0.5, 0.75);
  await expect.poll(seatCount).toBe(7);

  await page.getByTestId('plan-save').click();
  await expect(page.getByTestId('plan-dirty')).toBeHidden();

  const saved = (await api.call('GET', `/space-layouts/${layout.id}`)).data;
  expect(saved.capacity_seated).toBe(7);
  expect(saved.summary.counts).toEqual(expect.arrayContaining([
    { type: 'shape_triangle', count: 1 },
    { type: 'shape_circle', count: 1 },
    { type: 'chair', count: 7 },
  ]));
  const byType = (type: string) => saved.document.elements.find((e: { type: string }) => e.type === type);
  expect(byType('shape_circle').props).toMatchObject({ seat_mode: 'around', seat_count: 6 });
  expect(byType('shape_circle').seats).toHaveLength(6);
  expect(byType('shape_rect').props.seat_mode).toBe('single');
  expect(byType('shape_rect').style.fill.toUpperCase()).toBe('#FCA5A5');
  expect(byType('shape_triangle').props?.seat_mode).toBeUndefined();
  expect(byType('shape_triangle').points).toHaveLength(3);

  // What was saved is what comes back.
  await page.reload();
  await expect(stage(page)).toBeVisible();
  await expect.poll(seatCount).toBe(7);
});
