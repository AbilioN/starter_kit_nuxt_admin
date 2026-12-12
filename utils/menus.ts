import type {
  Menu,
  MenuDraft,
  Translations,
  MenuGroup,
  MenuGroupDraft,
  MenuOptionDraft,
  MenuSelection,
} from '~/types/menus';
import { MENU_LIMITS } from '~/types/menus';

/** A copy of a translation map, every language kept (a hidden one included). */
const copy = (map: Translations | null | undefined): Translations => ({ ...(map ?? {}) });

/** A menu as the editor sends it back: the whole menu, ids kept, retired parts left out. */
export const draftOf = (menu: Menu, overrides: Partial<MenuDraft> = {}): MenuDraft => ({
  names: copy(menu.names),
  descriptions: copy(menu.descriptions),
  price_per_person: menu.price_per_person,
  for_children: menu.for_children,
  is_active: menu.is_active,
  groups: menu.groups.filter(g => g.is_active !== false).map(group => ({
    id: group.id,
    names: copy(group.names),
    min_choices: group.min_choices,
    max_choices: group.max_choices,
    per_guest: group.per_guest,
    options: group.options.filter(o => o.is_active !== false).map(option => ({
      id: option.id,
      names: copy(option.names),
      descriptions: copy(option.descriptions),
      tags: [...option.tags],
      allergens: [...option.allergens],
      extra_price: option.extra_price,
      photos: [...(option.photos ?? [])],
    })),
  })),
  ...overrides,
});

export const emptyOption = (): MenuOptionDraft => ({ names: {}, descriptions: {}, tags: [], allergens: [], extra_price: null, photos: [] });

export const emptyGroup = (): MenuGroupDraft => ({ names: {}, min_choices: 1, max_choices: 1, per_guest: false, options: [emptyOption()] });

export const emptyMenu = (): MenuDraft => ({
  names: {}, descriptions: {}, price_per_person: null, for_children: false, is_active: true, groups: [emptyGroup()],
});

/** The languages a map has something in. */
const written = (map: Translations | null | undefined): string[] =>
  Object.entries(map ?? {}).filter(([, text]) => (text ?? '').trim() !== '').map(([language]) => language);

const hasText = (map: Translations | null | undefined): boolean => written(map).length > 0;

const tooLong = (map: Translations | null | undefined, max: number): boolean =>
  Object.values(map ?? {}).some(text => (text ?? '').trim().length > max);

/**
 * What the editor refuses before the server would, as i18n keys with their
 * place: `[path, key, params]`. A name is needed in one language at least
 * (docs/31 §2.1). The server's 422 stays the authority.
 */
export const draftProblems = (draft: MenuDraft): [string, string, Record<string, unknown>?][] => {
  const problems: [string, string, Record<string, unknown>?][] = [];
  if (!hasText(draft.names)) problems.push(['name', 'menus.editor.errors.nameRequired']);
  if (tooLong(draft.names, MENU_LIMITS.name)) problems.push(['name', 'menus.editor.errors.tooLong', { max: MENU_LIMITS.name }]);
  if (tooLong(draft.descriptions, MENU_LIMITS.description)) problems.push(['description', 'menus.editor.errors.tooLong', { max: MENU_LIMITS.description }]);
  draft.groups.forEach((group, g) => {
    if (!hasText(group.names)) problems.push([`groups.${g}.name`, 'menus.editor.errors.courseName']);
    else if (tooLong(group.names, MENU_LIMITS.groupName)) problems.push([`groups.${g}.name`, 'menus.editor.errors.tooLong', { max: MENU_LIMITS.groupName }]);
    const min = Number(group.min_choices);
    const max = Number(group.max_choices);
    if (!(min >= 0) || !(max >= 1) || max < min) problems.push([`groups.${g}.choices`, 'menus.editor.errors.choices']);
    else if (min > group.options.length) problems.push([`groups.${g}.choices`, 'menus.editor.errors.notEnoughDishes', { n: min }]);
    group.options.forEach((option, o) => {
      if (!hasText(option.names)) problems.push([`groups.${g}.options.${o}.name`, 'menus.editor.errors.dishName']);
      else if (tooLong(option.names, MENU_LIMITS.optionName)) problems.push([`groups.${g}.options.${o}.name`, 'menus.editor.errors.tooLong', { max: MENU_LIMITS.optionName }]);
      if (tooLong(option.descriptions, MENU_LIMITS.optionDescription)) problems.push([`groups.${g}.options.${o}.description`, 'menus.editor.errors.tooLong', { max: MENU_LIMITS.optionDescription }]);
    });
  });
  return problems;
};

/**
 * Whether a language lacks something the menu has in another one: a name, or
 * a description written elsewhere. The editor marks its tab with a dot. A
 * text nobody has written yet in any language is not "missing" here: that is
 * what `draftProblems` says.
 */
export const missingIn = (draft: MenuDraft, language: string): boolean => {
  const lacks = (map: Translations | null | undefined) => hasText(map) && !written(map).includes(language);
  if (lacks(draft.names) || lacks(draft.descriptions)) return true;
  return draft.groups.some(group =>
    lacks(group.names) || group.options.some(option => lacks(option.names) || lacks(option.descriptions)));
};

/** The text to show for a map when no resolved one came with it: this language, then the given ones, then any. */
export const textIn = (map: Translations | null | undefined, ...languages: (string | null | undefined)[]): string => {
  for (const language of languages) {
    const text = language ? (map?.[language] ?? '').trim() : '';
    if (text) return text;
  }
  return Object.values(map ?? {}).find(text => (text ?? '').trim() !== '')?.trim() ?? '';
};

/** How many the client picks, as an i18n key and its numbers. */
export const choiceRule = (group: Pick<MenuGroup, 'min_choices' | 'max_choices'>): { key: string; params: Record<string, number> } => {
  const { min_choices: min, max_choices: max } = group;
  if (min === max) return { key: 'menus.rule.exactly', params: { n: max } };
  if (min === 0) return { key: 'menus.rule.upTo', params: { n: max } };
  return { key: 'menus.rule.between', params: { min, max } };
};

/** The menus a selection uses, adult first. */
export const chosenMenus = (menus: Menu[], selection: MenuSelection): Menu[] =>
  [selection.menu_id, selection.child_menu_id]
    .map(id => (id ? menus.find(m => m.id === id) ?? null : null))
    .filter((m): m is Menu => m !== null);

/** The groups of the chosen menus that still count (retired ones are left out by the server's rules). */
export const activeGroups = (menu: Menu): MenuGroup[] => menu.groups.filter(g => g.is_active !== false);

/**
 * A selection with only the groups of the chosen menus, so a menu switched
 * away from does not send its old picks (the server would call them invalid).
 */
export const pruneSelection = (menus: Menu[], selection: MenuSelection): MenuSelection => {
  const groups = new Set(chosenMenus(menus, selection).flatMap(m => m.groups.map(g => g.id)));
  return {
    ...selection,
    options: Object.fromEntries(Object.entries(selection.options).filter(([group, ids]) => groups.has(group) && ids.length > 0)),
  };
};

/** Same picks, whatever their order. */
export const sameSelection = (a: MenuSelection, b: MenuSelection): boolean => {
  if (a.menu_id !== b.menu_id || (a.child_menu_id ?? null) !== (b.child_menu_id ?? null)) return false;
  const keys = new Set([...Object.keys(a.options), ...Object.keys(b.options)]);
  for (const key of keys) {
    const x = [...(a.options[key] ?? [])].sort().join();
    const y = [...(b.options[key] ?? [])].sort().join();
    if (x !== y) return false;
  }
  return true;
};
