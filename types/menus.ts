/**
 * Menus and the client portal's modules (root docs/30).
 *
 * Underneath, a menu is a choice catalogue: courses (groups) of dishes
 * (options) with a rule for how many the client picks. Its own name,
 * courses and dishes are the tenant's words, one text per language
 * (docs/31 §2); only the diet tags and the allergens are fixed keys,
 * translated here.
 */

/**
 * One text per language, `{ "pt": "…", "en": "…" }` (docs/31 §2.1). The
 * server also sends the text resolved in the admin's language as `name` and
 * `description`: read those to show a menu, write these.
 */
export type Translations = Record<string, string>;

/** A dish photo (docs/31 §3), in the dish's order. */
export interface MenuPhoto {
  id: string;
  url: string;
  position?: number;
}

/** Diet tags a dish can carry (docs/30 §4.1). */
export const MENU_TAGS = ['vegetarian', 'vegan', 'gluten_free', 'lactose_free'] as const;
export type MenuTag = typeof MENU_TAGS[number];

/** The 14 allergens of EU Regulation 1169/2011, in the regulation's order. */
export const MENU_ALLERGENS = [
  'gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk',
  'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs',
] as const;
export type MenuAllergen = typeof MENU_ALLERGENS[number];

/** The server's limits (docs/30 §4.1), so the form says so before a 422. */
export const MENU_LIMITS = { name: 120, description: 4000, groupName: 120, optionName: 160, optionDescription: 1000, photoMb: 5, dishPhotos: 6 } as const;

// ── Catalogue ────────────────────────────────────────────────────────────────

export interface MenuOption {
  id: string;
  /** In the reader's language (docs/31 §2.2). */
  name: string;
  description: string | null;
  names: Translations;
  descriptions: Translations;
  photos: MenuPhoto[];
  tags: MenuTag[];
  allergens: MenuAllergen[];
  /** Per person, on top of the menu's price. A string, as every price. */
  extra_price: string | null;
  is_active?: boolean;
  position?: number;
}

export interface MenuGroup {
  id: string;
  name: string;
  names: Translations;
  min_choices: number;
  max_choices: number;
  /** Each guest gets one of the picked dishes ("Guests choose between…"); otherwise every picked dish is served to everyone. */
  per_guest: boolean;
  is_active?: boolean;
  position?: number;
  options: MenuOption[];
}

export interface Menu {
  id: string;
  name: string;
  description: string | null;
  names: Translations;
  descriptions: Translations;
  photo_url: string | null;
  price_per_person: string | null;
  for_children: boolean;
  is_active: boolean;
  position: number;
  groups: MenuGroup[];
}

/** A dish as the editor sends it: with an id it is updated, without one created. */
export interface MenuOptionDraft {
  id?: string;
  names: Translations;
  descriptions: Translations;
  tags: MenuTag[];
  allergens: MenuAllergen[];
  extra_price: string | null;
  /** Shown and changed through their own routes once the dish is saved; never sent with the menu. */
  photos?: MenuPhoto[];
}

export interface MenuGroupDraft {
  id?: string;
  names: Translations;
  min_choices: number;
  max_choices: number;
  per_guest: boolean;
  options: MenuOptionDraft[];
}

/**
 * The whole menu, as POST and PUT take it. Groups and options left out of a
 * PUT are retired, never deleted (a selection may point at them).
 */
export interface MenuDraft {
  names: Translations;
  descriptions: Translations;
  price_per_person: string | null;
  for_children: boolean;
  is_active: boolean;
  groups: MenuGroupDraft[];
}

// ── An event's menu ──────────────────────────────────────────────────────────

export type EventMenuState = 'draft' | 'submitted' | 'approved';

export interface MenuSelection {
  menu_id: string | null;
  child_menu_id: string | null;
  /** Picked option ids per group id. */
  options: Record<string, string[]>;
}

export interface GuestDish {
  option_id: string;
  /** Not set by a person: the server's suggestion from the guest's tags. */
  suggested: boolean;
}

/** A guest who eats (rsvp yes or pending, box-office holders excluded). */
export interface MenuGuest {
  guest_id: string;
  name: string;
  child: boolean;
  menu_id: string | null;
  /** Per `per_guest` group of their menu that has a picked option. */
  dishes: Record<string, GuestDish>;
}

export interface MenuPlate {
  menu_id: string;
  group_id: string;
  option_id: string;
  name: string;
  count: number;
}

export interface MenuSummary {
  adults: number;
  children: number;
  plates: MenuPlate[];
  /** An estimate: no payment, no invoice. Null when no menu has a price. */
  estimated_total: string | null;
}

/** Staff only: which menus this event offers and when it closes for the client. */
export interface EventMenuSettings {
  /** Null: every active menu. */
  offered_menu_ids: string[] | null;
  /** Null: the event's start minus the pipeline's `menu_close_days`. */
  closes_at: string | null;
  closes_at_effective: string | null;
}

/** The menu view (docs/30 §4.8), plus the staff-only settings. */
export interface EventMenuView {
  state: EventMenuState;
  version: number;
  editable: boolean;
  closes_at: string | null;
  /** Locked for the client: approved, or the deadline passed. Staff are never locked out. */
  locked: boolean;
  submitted_at: string | null;
  approved_at: string | null;
  currency: string;
  /** The offered menus, plus a retired one still chosen. */
  menus: Menu[];
  selection: MenuSelection;
  guests: MenuGuest[];
  summary: MenuSummary;
  settings: EventMenuSettings;
}

export interface MenuSettingsDraft {
  offered_menu_ids: string[] | null;
  closes_at: string | null;
}

/** The kitchen and service sheet (docs/30 §4.9). Health data: shown, printed, never exported. */
export interface SheetNote {
  guest_name: string;
  allergy_note: string | null;
  tags: string[];
}

export interface SheetPlate {
  option_id: string;
  name: string;
  count: number;
}

export interface SheetTable {
  label: string;
  guests: number;
  children: number;
  plates: SheetPlate[];
  notes: SheetNote[];
}

export interface MenuSheet {
  event: { title: string | null; starts_at: string; resource: string | null };
  menus: { id: string; name: string; for_children: boolean }[];
  plates: MenuPlate[];
  tables: SheetTable[];
  unseated: { guests: number; plates: SheetPlate[]; notes: SheetNote[] };
}

// ── The client portal's modules (docs/30 §3) ─────────────────────────────────

/** The modules a pipeline or an event can switch, in the portal's order. */
export const PORTAL_MODULE_KEYS = ['guests', 'seating', 'menu', 'payments'] as const;
export type PortalModuleKey = typeof PORTAL_MODULE_KEYS[number];

export interface PortalModuleSettings {
  guests?: boolean;
  seating?: boolean;
  menu?: boolean;
  /** Simulated payments (docs/31 §4.3): off unless switched on. */
  payments?: boolean;
  menu_close_days?: number;
}

export type EffectivePortalModules = Required<PortalModuleSettings>;

/** What a pipeline with `portal_modules: null` gives: the portal as docs/29 built it. */
export const PORTAL_MODULE_DEFAULTS: EffectivePortalModules = { guests: true, seating: true, menu: false, payments: false, menu_close_days: 30 };

/** One module's place on an event: as the pipeline says, or switched on or off here. */
export type PortalModuleChoice = 'inherit' | 'on' | 'off';
