import { MenuService } from '~/services/MenuService';
import { MENU_LIMITS, type MenuOptionDraft, type MenuPhoto } from '~/types/menus';
import { crmErrorMessage } from '~/utils/crm';

/**
 * A dish's photos in the menu editor (root docs/31 §3): up to six, added
 * once the dish is saved, reordered and deleted through their own routes.
 * Each action changes the dish's `photos` in place, so the editor's draft
 * shows them without being reset (unsaved edits elsewhere stay).
 *
 * `busy` and `errors` are keyed by the dish's id.
 */
export const useDishPhotos = () => {
  const service = new MenuService();
  const busy = ref<Record<string, boolean>>({});
  const errors = ref<Record<string, string | null>>({});

  const run = async <T>(dish: MenuOptionDraft, action: (optionId: string) => Promise<T>): Promise<T | null> => {
    if (!dish.id) return null;
    const id = dish.id;
    busy.value = { ...busy.value, [id]: true };
    errors.value = { ...errors.value, [id]: null };
    try {
      return await action(id);
    } catch (e) {
      errors.value = { ...errors.value, [id]: crmErrorMessage(e) };
      return null;
    } finally {
      busy.value = { ...busy.value, [id]: false };
    }
  };

  /** Checks the file as the server would, then uploads it; the photo goes last. */
  const upload = async (dish: MenuOptionDraft, file: File, messages: { type: string; size: string; full: string }): Promise<boolean> => {
    if (!dish.id) return false;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      errors.value = { ...errors.value, [dish.id]: messages.type };
      return false;
    }
    if (file.size > MENU_LIMITS.photoMb * 1024 * 1024) {
      errors.value = { ...errors.value, [dish.id]: messages.size };
      return false;
    }
    if ((dish.photos?.length ?? 0) >= MENU_LIMITS.dishPhotos) {
      errors.value = { ...errors.value, [dish.id]: messages.full };
      return false;
    }
    const photo = await run(dish, optionId => service.uploadDishPhoto(optionId, file));
    if (!photo) return false;
    dish.photos = [...(dish.photos ?? []), photo];
    return true;
  };

  const remove = async (dish: MenuOptionDraft, photo: MenuPhoto): Promise<boolean> => {
    const done = await run(dish, async () => {
      await service.removeDishPhoto(photo.id);
      return true;
    });
    if (!done) return false;
    dish.photos = (dish.photos ?? []).filter(p => p.id !== photo.id);
    return true;
  };

  /** Shown in the new order at once; put back if the server refuses. */
  const reorder = async (dish: MenuOptionDraft, ids: string[]): Promise<boolean> => {
    const before = [...(dish.photos ?? [])];
    const byId = new Map(before.map(p => [p.id, p]));
    dish.photos = ids.map(id => byId.get(id)).filter((p): p is MenuPhoto => !!p);
    const after = await run(dish, optionId => service.reorderDishPhotos(optionId, ids));
    if (!after) {
      dish.photos = before;
      return false;
    }
    dish.photos = after;
    return true;
  };

  return { busy, errors, upload, remove, reorder };
};
