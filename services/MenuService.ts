import { MenuRepository } from '~/infrastructure/repositories/MenuRepository';
import { MENU_ALLERGENS, MENU_TAGS } from '~/types/menus';
import type {
  EventMenuView,
  Menu,
  MenuAllergen,
  MenuDraft,
  MenuGroup,
  MenuOption,
  MenuSelection,
  MenuSettingsDraft,
  MenuSheet,
  MenuTag,
} from '~/types/menus';

const text = (value: string | null | undefined): string | null => {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? null : trimmed;
};

/** A price as the server takes it: "12.50", or null. A comma is read as the decimal mark. */
export const priceOrNull = (value: string | number | null | undefined): string | null => {
  const raw = String(value ?? '').trim().replace(',', '.');
  if (raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n.toFixed(2) : raw;
};

const known = <T extends string>(values: readonly T[], list: unknown): T[] =>
  (Array.isArray(list) ? list : []).filter((v): v is T => (values as readonly string[]).includes(v as string));

const normaliseOption = (option: MenuOption): MenuOption => ({
  ...option,
  description: option.description ?? null,
  tags: known<MenuTag>(MENU_TAGS, option.tags),
  allergens: known<MenuAllergen>(MENU_ALLERGENS, option.allergens),
  extra_price: option.extra_price ?? null,
});

const normaliseGroup = (group: MenuGroup): MenuGroup => ({
  ...group,
  min_choices: Number(group.min_choices ?? 0),
  max_choices: Number(group.max_choices ?? 1),
  per_guest: !!group.per_guest,
  options: (group.options ?? []).map(normaliseOption),
});

export const normaliseMenu = (menu: Menu): Menu => ({
  ...menu,
  description: menu.description ?? null,
  photo_url: menu.photo_url ?? null,
  price_per_person: menu.price_per_person ?? null,
  for_children: !!menu.for_children,
  is_active: menu.is_active !== false,
  groups: (menu.groups ?? []).map(normaliseGroup),
});

const normaliseView = (view: EventMenuView): EventMenuView => ({
  ...view,
  menus: (view.menus ?? []).map(normaliseMenu),
  selection: {
    menu_id: view.selection?.menu_id ?? null,
    child_menu_id: view.selection?.child_menu_id ?? null,
    // An empty map arrives from PHP as [].
    options: Array.isArray(view.selection?.options) ? {} : { ...(view.selection?.options ?? {}) },
  },
  guests: (view.guests ?? []).map(g => ({ ...g, dishes: Array.isArray(g.dishes) ? {} : { ...(g.dishes ?? {}) } })),
  summary: {
    adults: view.summary?.adults ?? 0,
    children: view.summary?.children ?? 0,
    plates: view.summary?.plates ?? [],
    estimated_total: view.summary?.estimated_total ?? null,
  },
  settings: {
    offered_menu_ids: view.settings?.offered_menu_ids ?? null,
    closes_at: view.settings?.closes_at ?? null,
    closes_at_effective: view.settings?.closes_at_effective ?? view.closes_at ?? null,
  },
});

/** Menus and each event's menu (root docs/30 §4). */
export class MenuService {
  private repository = new MenuRepository();

  // ── Catalogue ──────────────────────────────────────────────────────────────

  async list(includeRetired = false): Promise<Menu[]> {
    return (await this.repository.list(includeRetired)).data.map(normaliseMenu)
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
  }

  async get(id: string): Promise<Menu | null> {
    return (await this.list(true)).find(menu => menu.id === id) ?? null;
  }

  /** Trims, drops blanks and sends prices as the server stores them. */
  static clean(draft: MenuDraft): MenuDraft {
    return {
      name: draft.name.trim(),
      description: text(draft.description),
      price_per_person: priceOrNull(draft.price_per_person),
      for_children: !!draft.for_children,
      is_active: draft.is_active !== false,
      groups: draft.groups.map(group => ({
        ...(group.id ? { id: group.id } : {}),
        name: group.name.trim(),
        min_choices: Math.max(0, Math.floor(Number(group.min_choices) || 0)),
        max_choices: Math.max(1, Math.floor(Number(group.max_choices) || 1)),
        per_guest: !!group.per_guest,
        options: group.options.map(option => ({
          ...(option.id ? { id: option.id } : {}),
          name: option.name.trim(),
          description: text(option.description),
          tags: [...option.tags],
          allergens: [...option.allergens],
          extra_price: priceOrNull(option.extra_price),
        })),
      })),
    };
  }

  async save(id: string | null, draft: MenuDraft): Promise<Menu> {
    const body = MenuService.clean(draft);
    const response = id ? await this.repository.update(id, body) : await this.repository.create(body);
    return normaliseMenu(response.data);
  }

  async retire(id: string): Promise<void> {
    await this.repository.retire(id);
  }

  async uploadPhoto(id: string, file: File): Promise<Menu> {
    return normaliseMenu((await this.repository.uploadPhoto(id, file)).data);
  }

  async removePhoto(id: string): Promise<Menu> {
    return normaliseMenu((await this.repository.removePhoto(id)).data);
  }

  async reorder(ids: string[]): Promise<void> {
    await this.repository.reorder(ids);
  }

  // ── An event's menu ────────────────────────────────────────────────────────

  async view(eventId: string): Promise<EventMenuView> {
    return normaliseView((await this.repository.view(eventId)).data);
  }

  async saveSelection(eventId: string, baseVersion: number, selection: MenuSelection): Promise<EventMenuView> {
    return normaliseView((await this.repository.save(eventId, baseVersion, selection)).data);
  }

  async setDishes(eventId: string, guestId: string, dishes: Record<string, string | null>): Promise<EventMenuView> {
    return normaliseView((await this.repository.setDishes(eventId, guestId, dishes)).data);
  }

  async approve(eventId: string, baseVersion: number): Promise<EventMenuView> {
    return normaliseView((await this.repository.approve(eventId, baseVersion)).data);
  }

  async reopen(eventId: string, baseVersion: number): Promise<EventMenuView> {
    return normaliseView((await this.repository.reopen(eventId, baseVersion)).data);
  }

  async settings(eventId: string, draft: MenuSettingsDraft): Promise<EventMenuView> {
    return normaliseView((await this.repository.settings(eventId, draft)).data);
  }

  async sheet(eventId: string): Promise<MenuSheet> {
    const sheet = (await this.repository.sheet(eventId)).data;
    return {
      ...sheet,
      menus: sheet.menus ?? [],
      plates: sheet.plates ?? [],
      tables: (sheet.tables ?? []).map(table => ({ ...table, plates: table.plates ?? [], notes: table.notes ?? [] })),
      unseated: { guests: sheet.unseated?.guests ?? 0, plates: sheet.unseated?.plates ?? [], notes: sheet.unseated?.notes ?? [] },
    };
  }
}
