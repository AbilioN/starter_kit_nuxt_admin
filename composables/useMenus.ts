import { MenuService } from '~/services/MenuService';
import type { Menu, MenuDraft } from '~/types/menus';
import { draftOf } from '~/utils/menus';
import { crmErrorMessage } from '~/utils/crm';

/**
 * Settings > Menus: the tenant's menus, in their order. Menus are retired,
 * never deleted, because an event's selection points at them.
 *
 * Explicit `load()`: nothing is fetched at call time.
 */
export const useMenus = () => {
  const service = new MenuService();

  const menus = ref<Menu[]>([]);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  const includeRetired = ref(false);

  const load = async (): Promise<void> => {
    loading.value = true;
    error.value = null;
    try {
      menus.value = await service.list(includeRetired.value);
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    saving.value = true;
    error.value = null;
    try {
      await action();
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return false;
    } finally {
      saving.value = false;
      await load();
    }
  };

  /** The new order at once, then the server's. Retired menus keep their place after the active ones. */
  const reorder = (ids: string[]) => {
    const byId = new Map(menus.value.map(m => [m.id, m]));
    menus.value = [...ids.map(id => byId.get(id)!).filter(Boolean), ...menus.value.filter(m => !ids.includes(m.id))];
    return run(() => service.reorder(ids));
  };

  return {
    menus, loading, saving, error, includeRetired,
    load,
    reorder,
    retire: (id: string) => run(() => service.retire(id)),
    /** Brought back by sending the whole menu with `is_active` on, as the API has no other way. */
    reactivate: (menu: Menu) => run(() => service.save(menu.id, draftOf(menu, { is_active: true }))),
  };
};

/** One menu in the editor: load, save (POST or PUT), and its photo. */
export const useMenuEditor = () => {
  const service = new MenuService();

  const menu = ref<Menu | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  /** The server's 422 messages, keyed as it keys them (`groups.0.options.1.name`). */
  const fieldErrors = ref<Record<string, string[]>>({});
  const notFound = ref(false);

  const load = async (id: string): Promise<void> => {
    loading.value = true;
    error.value = null;
    notFound.value = false;
    try {
      menu.value = await service.get(id);
      notFound.value = menu.value === null;
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const run = async (action: () => Promise<Menu>): Promise<Menu | null> => {
    saving.value = true;
    error.value = null;
    fieldErrors.value = {};
    try {
      menu.value = await action();
      return menu.value;
    } catch (e) {
      error.value = crmErrorMessage(e);
      fieldErrors.value = ((e as { errors?: Record<string, string[]> }).errors) ?? {};
      return null;
    } finally {
      saving.value = false;
    }
  };

  return {
    menu, loading, saving, error, fieldErrors, notFound,
    load,
    save: (id: string | null, draft: MenuDraft) => run(() => service.save(id, draft)),
    uploadPhoto: (id: string, file: File) => run(() => service.uploadPhoto(id, file)),
    removePhoto: (id: string) => run(() => service.removePhoto(id)),
  };
};
