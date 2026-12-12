import { ApiClient } from '../http/ApiClient';
import type {
  EventMenuView,
  Menu,
  MenuDraft,
  MenuPhoto,
  MenuSelection,
  MenuSettingsDraft,
  MenuSheet,
} from '~/types/menus';

type Envelope<T> = { success: boolean; data: T };

/** The tenant's menus, and each event's menu (root docs/30 §4.7). */
export class MenuRepository {
  private apiClient = new ApiClient();

  // ── Catalogue ──────────────────────────────────────────────────────────────

  list(includeRetired = false): Promise<Envelope<Menu[]>> {
    return this.apiClient.get(`/menus${includeRetired ? '?include_retired=1' : ''}`);
  }

  create(draft: MenuDraft): Promise<Envelope<Menu>> {
    return this.apiClient.post('/menus', draft);
  }

  /** The whole menu again: groups and options left out are retired. */
  update(id: string, draft: MenuDraft): Promise<Envelope<Menu>> {
    return this.apiClient.put(`/menus/${id}`, draft);
  }

  retire(id: string): Promise<Envelope<Menu>> {
    return this.apiClient.delete(`/menus/${id}`);
  }

  uploadPhoto(id: string, file: File): Promise<Envelope<Menu>> {
    const form = new FormData();
    form.append('photo', file);
    return this.apiClient.postForm(`/menus/${id}/photo`, form);
  }

  removePhoto(id: string): Promise<Envelope<Menu>> {
    return this.apiClient.delete(`/menus/${id}/photo`);
  }

  // ── Dish photos (docs/31 §3) ──────────────────────────────────────────────

  /** 201 `{ id, url, position }`; a seventh photo is a 422. */
  uploadDishPhoto(optionId: string, file: File): Promise<Envelope<MenuPhoto>> {
    const form = new FormData();
    form.append('photo', file);
    return this.apiClient.postForm(`/menu-options/${optionId}/photos`, form);
  }

  removeDishPhoto(photoId: string): Promise<Envelope<unknown>> {
    return this.apiClient.delete(`/menu-option-photos/${photoId}`);
  }

  reorderDishPhotos(optionId: string, ids: string[]): Promise<Envelope<MenuPhoto[]>> {
    return this.apiClient.patch(`/menu-options/${optionId}/photos/order`, { ids });
  }

  reorder(ids: string[]): Promise<Envelope<unknown>> {
    return this.apiClient.patch('/menus/order', { ids });
  }

  // ── An event's menu ────────────────────────────────────────────────────────

  view(eventId: string): Promise<Envelope<EventMenuView>> {
    return this.apiClient.get(`/events/${eventId}/menu`);
  }

  save(eventId: string, baseVersion: number, selection: MenuSelection): Promise<Envelope<EventMenuView>> {
    return this.apiClient.put(`/events/${eventId}/menu`, { base_version: baseVersion, ...selection });
  }

  /** A guest's dish per `per_guest` group; null goes back to the suggestion. */
  setDishes(eventId: string, guestId: string, dishes: Record<string, string | null>): Promise<Envelope<EventMenuView>> {
    return this.apiClient.put(`/events/${eventId}/guests/${guestId}/dishes`, dishes);
  }

  approve(eventId: string, baseVersion: number): Promise<Envelope<EventMenuView>> {
    return this.apiClient.post(`/events/${eventId}/menu/approve`, { base_version: baseVersion });
  }

  reopen(eventId: string, baseVersion: number): Promise<Envelope<EventMenuView>> {
    return this.apiClient.post(`/events/${eventId}/menu/reopen`, { base_version: baseVersion });
  }

  settings(eventId: string, draft: MenuSettingsDraft): Promise<Envelope<EventMenuView>> {
    return this.apiClient.patch(`/events/${eventId}/menu/settings`, draft);
  }

  sheet(eventId: string): Promise<Envelope<MenuSheet>> {
    return this.apiClient.get(`/events/${eventId}/menu/sheet`);
  }
}
