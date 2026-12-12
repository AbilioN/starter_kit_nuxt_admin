import { MenuService } from '~/services/MenuService';
import { ApiError } from '~/infrastructure/http/ApiClient';
import type { EventMenuView, MenuSelection, MenuSettingsDraft, MenuSheet } from '~/types/menus';
import { crmErrorMessage } from '~/utils/crm';

/**
 * One event's menu (root docs/30 §4): the view, the selection staff may
 * change whatever the lock, approving and reopening, each guest's dish, the
 * settings and the kitchen sheet.
 *
 * Every write carries the version it was made against. A stale one is a 409
 * `version_conflict`: `conflict` turns on and nothing is overwritten until
 * the person reloads. A 422 `menu_incomplete` (or an invalid draft) keys its
 * messages by group, in `groupErrors`.
 *
 * Explicit `load()`: nothing is fetched at call time.
 */
export const useEventMenu = () => {
  const service = new MenuService();

  const eventId = ref<string | null>(null);
  const view = ref<EventMenuView | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  const conflict = ref(false);
  const groupErrors = ref<Record<string, string>>({});

  const sheet = ref<MenuSheet | null>(null);
  const sheetLoading = ref(false);

  const load = async (id: string): Promise<void> => {
    eventId.value = id;
    loading.value = true;
    error.value = null;
    conflict.value = false;
    try {
      view.value = await service.view(id);
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const reload = () => (eventId.value ? load(eventId.value) : Promise.resolve());

  /** Runs one write; the fresh view on success, null when refused (and why, in the refs above). */
  const write = async (action: (id: string, version: number) => Promise<EventMenuView>): Promise<EventMenuView | null> => {
    if (!eventId.value || !view.value) return null;
    saving.value = true;
    error.value = null;
    groupErrors.value = {};
    try {
      view.value = await action(eventId.value, view.value.version);
      conflict.value = false;
      return view.value;
    } catch (e) {
      error.value = crmErrorMessage(e);
      if (e instanceof ApiError) {
        if (e.status === 409 && e.code === 'version_conflict') conflict.value = true;
        const errors = e.errors ?? {};
        groupErrors.value = Object.fromEntries(Object.entries(errors)
          .filter(([key]) => key.startsWith('options.'))
          .map(([key, messages]) => [key.slice('options.'.length).split('.')[0], Array.isArray(messages) ? messages[0] : String(messages)]));
      }
      return null;
    } finally {
      saving.value = false;
    }
  };

  const loadSheet = async (): Promise<void> => {
    if (!eventId.value) return;
    sheetLoading.value = true;
    error.value = null;
    try {
      sheet.value = await service.sheet(eventId.value);
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      sheetLoading.value = false;
    }
  };

  return {
    view, loading, saving, error, conflict, groupErrors, sheet, sheetLoading,
    load, reload, loadSheet,
    save: (selection: MenuSelection) => write((id, version) => service.saveSelection(id, version, selection)),
    approve: () => write((id, version) => service.approve(id, version)),
    reopen: () => write((id, version) => service.reopen(id, version)),
    setDish: (guestId: string, groupId: string, optionId: string | null) =>
      write(id => service.setDishes(id, guestId, { [groupId]: optionId })),
    saveSettings: (draft: MenuSettingsDraft) => write(id => service.settings(id, draft)),
  };
};

export type EventMenuStore = ReturnType<typeof useEventMenu>;
