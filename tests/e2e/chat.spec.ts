import { test, expect } from './support/fixtures';
import { Api } from './support/api';
import { unique } from './support/env';
import { logIn } from './support/login';

/**
 * The internal chat between administrators, in the floating widget.
 *
 * What it guards (both broken until 2026-12-15):
 *  - a group someone puts you in appears in your list at once, through the
 *    `ChatCreated` event on your personal channel. Before it existed a group
 *    with no message yet never appeared until a reload;
 *  - after a reload, each conversation still shows its last message and an
 *    unread badge. `GET /api/chats` used to send null and 0 for both.
 *
 * The first test goes through the real Pusher app, so it also proves the
 * realtime path end to end: the token on `broadcasting/auth`, the tenant,
 * and the queued broadcast in Horizon.
 */
const run = unique();
const colleague = { name: `Colleague ${run}`, email: `colleague-${run}@e2e.test`, password: 'password123' };
const groupName = `Front desk ${run}`;
const greeting = `Welcome aboard ${run}`;

let colleagueId: string;
let groupId: string;

test.use({ storageState: { cookies: [], origins: [] } });

test.beforeAll(async () => {
  const api = await Api.owner();
  const role = await api.createRole(`Chatter ${run}`, ['chat-read']);
  const created = await api.createAdmin(colleague.name, colleague.email, colleague.password, role.id);
  colleagueId = created.id ?? created.admin?.id;
  await api.dispose();
});

test.beforeEach(async ({ page }) => {
  await logIn(page, colleague.email, colleague.password);
});

test('a group I am put in appears in my list without a reload', async ({ page }) => {
  await page.locator('.chat-toggle-btn').click();
  await expect(page.locator('.chat-container')).toBeVisible();
  await expect(page.locator('.conversation-item', { hasText: groupName })).toHaveCount(0);

  const owner = await Api.owner();
  groupId = (await owner.callShared('POST', '/chat/create-group', {
    name: groupName,
    participants: [{ user_id: colleagueId, user_type: 'admin' }],
  })).data.id;
  await owner.dispose();

  // Pusher plus a queued broadcast: allow it a few seconds.
  await expect(page.locator('.conversation-item', { hasText: groupName })).toBeVisible({ timeout: 20_000 });
});

test('after a reload the list still shows the last message and what is unread', async ({ page }) => {
  const owner = await Api.owner();
  await owner.callShared('POST', `/chat/${groupId}/send`, { content: greeting, message_type: 'text' });
  await owner.dispose();

  // A fresh page load: the list comes only from GET /api/chats.
  await page.reload();

  // The floating button counts what is unread before the widget is opened.
  await expect(page.locator('.chat-toggle-btn .v-badge__badge')).toHaveText('1', { timeout: 15_000 });

  await page.locator('.chat-toggle-btn').click();
  const row = page.locator('.conversation-item', { hasText: groupName });
  await expect(row.locator('.conversation-preview')).toHaveText(greeting);
  await expect(row.locator('.conversation-badge .v-badge__badge')).toBeVisible();
});
