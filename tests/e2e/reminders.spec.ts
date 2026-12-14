import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';

/**
 * Reminders and notices (root docs/33 §8, the panel part): Settings >
 * Reminders saved and read back; the bell opening what a notification is
 * about, on the event tab its link names.
 *
 * Which reminders go out, and when, is the backend's (its PHPUnit suite
 * moves the clock). A browser test cannot wait for a deadline, so the bell
 * test serves one notification from the network and checks only what the
 * panel does with it.
 */
const run = unique();
let api: Api;

test.beforeAll(async () => {
  api = await Api.owner();
});

test.afterAll(async () => {
  await api.call('PUT', '/reminder-settings', {
    customer: { proposal_expiring_days: 3, menu_closing_days: 7, charge_due_days: 7, charge_overdue: true },
    staff: { hold_expiring_hours: 48, hold_lapsed: true, proposal_expired: true, charge_overdue: true, email: true },
  });
  await api.dispose();
});

const pad = (n: number) => String(n).padStart(2, '0');
const day = (days: number) => {
  const d = new Date(Date.now() + days * 86_400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

test('Settings > Reminders switches reminders off, changes a lead time, and keeps them after a reload', async ({ page }) => {
  await page.goto('/settings/reminders');

  await expect(page.getByTestId('reminder-settings-rules')).toContainText('9:00');
  const chargeDue = page.getByTestId('reminder-customer-charge_due_days').locator('input');
  await expect(chargeDue).toBeChecked();
  await expect(page.getByTestId('reminder-customer-charge_due_days-lead').locator('input')).toHaveValue('7');

  // Off: its lead time goes away. A lead time changed. Staff e-mails off.
  await chargeDue.click();
  await expect(page.getByTestId('reminder-customer-charge_due_days-lead')).toHaveCount(0);
  await page.getByTestId('reminder-staff-hold_expiring_hours-lead').locator('input').fill('24');
  await page.getByTestId('reminder-staff-email').locator('input').click();
  await page.getByTestId('reminder-settings-save').click();
  await expect(page.getByTestId('reminder-settings-save')).toBeDisabled();

  await page.reload();
  await expect(page.getByTestId('reminder-customer-charge_due_days').locator('input')).not.toBeChecked();
  await expect(page.getByTestId('reminder-staff-hold_expiring_hours-lead').locator('input')).toHaveValue('24');
  await expect(page.getByTestId('reminder-staff-email').locator('input')).not.toBeChecked();

  const saved = (await api.call('GET', '/reminder-settings')).data;
  expect(saved.customer.charge_due_days).toBe(0);
  expect(saved.staff.hold_expiring_hours).toBe(24);
  expect(saved.staff.email).toBe(false);
  expect(saved.customer.proposal_expiring_days).toBe(3);

  // Back on: the lead time it had returns.
  await page.getByTestId('reminder-customer-charge_due_days').locator('input').click();
  await expect(page.getByTestId('reminder-customer-charge_due_days-lead').locator('input')).toHaveValue('7');
});

test('a notification in the bell opens the event it is about, on the tab its link names', async ({ page }) => {
  const contact = (await api.call('POST', '/contacts', { name: `Reminded ${run}` })).data;
  const deal = (await api.call('POST', '/deals', { contact_id: contact.id, title: `Reminded party ${run}` })).data;
  const space = (await api.call('POST', '/resources', { name: `Reminder room ${run}` })).data;
  const event = (await api.call('POST', '/events', { resource_id: space.id, deal_id: deal.id, date: day(90), state: 'confirmed' })).data;

  const notification = {
    id: `n-${run}`,
    type: 'App\\Notifications\\ReminderNotification',
    data: { kind: 'staff.charge_overdue', title: `Payment overdue: ${deal.title}`, message: 'Not paid yet.', action_url: `/events/${event.id}?tab=payments` },
    read_at: null as string | null,
    created_at: new Date().toISOString(),
  };
  let markedRead = false;

  await page.route(/\/api\/admin\/notifications(\/|\?|$)/, async (route) => {
    const url = route.request().url();
    if (url.includes('/unread-count')) {
      return route.fulfill({ json: { success: true, count: markedRead ? 0 : 1 } });
    }
    if (url.includes(`/notifications/${notification.id}/read`)) {
      markedRead = true;
      return route.fulfill({ json: { success: true } });
    }
    return route.fulfill({
      json: {
        success: true,
        data: [{ ...notification, read_at: markedRead ? new Date().toISOString() : null }],
        pagination: { total: 1, per_page: 10, current_page: 1, last_page: 1, from: 1, to: 1 },
      },
    });
  });

  await page.goto('/dashboard');
  await page.getByTestId('bell').click();
  await page.getByTestId(`bell-item-${notification.id}`).click();

  await expect(page).toHaveURL(new RegExp(`/events/${event.id}\\?tab=payments`));
  await expect(page.getByTestId('tab-payments')).toHaveAttribute('aria-selected', 'true');
  expect(markedRead).toBe(true);
});
