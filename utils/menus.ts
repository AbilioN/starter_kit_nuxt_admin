import type {
  Menu,
  MenuDraft,
  MenuGroup,
  MenuGroupDraft,
  MenuOptionDraft,
  MenuSelection,
} from '~/types/menus';
import { MENU_LIMITS } from '~/types/menus';

/** A menu as the editor sends it back: the whole menu, ids kept, retired parts left out. */
export const draftOf = (menu: Menu, overrides: Partial<MenuDraft> = {}): MenuDraft => ({
  name: menu.name,
  description: menu.description,
  price_per_person: menu.price_per_person,
  for_children: menu.for_children,
  is_active: menu.is_active,
  groups: menu.groups.filter(g => g.is_active !== false).map(group => ({
    id: group.id,
    name: group.name,
    min_choices: group.min_choices,
    max_choices: group.max_choices,
    per_guest: group.per_guest,
    options: group.options.filter(o => o.is_active !== false).map(option => ({
      id: option.id,
      name: option.name,
      description: option.description,
      tags: [...option.tags],
      allergens: [...option.allergens],
      extra_price: option.extra_price,
    })),
  })),
  ...overrides,
});

export const emptyOption = (): MenuOptionDraft => ({ name: '', description: null, tags: [], allergens: [], extra_price: null });

export const emptyGroup = (): MenuGroupDraft => ({ name: '', min_choices: 1, max_choices: 1, per_guest: false, options: [emptyOption()] });

export const emptyMenu = (): MenuDraft => ({
  name: '', description: null, price_per_person: null, for_children: false, is_active: true, groups: [emptyGroup()],
});

/**
 * What the editor refuses before the server would, as i18n keys with their
 * place: `[path, key, params]`. The server's 422 stays the authority.
 */
export const draftProblems = (draft: MenuDraft): [string, string, Record<string, unknown>?][] => {
  const problems: [string, string, Record<string, unknown>?][] = [];
  if (!draft.name.trim()) problems.push(['name', 'menus.editor.errors.nameRequired']);
  if (draft.name.length > MENU_LIMITS.name) problems.push(['name', 'menus.editor.errors.tooLong', { max: MENU_LIMITS.name }]);
  draft.groups.forEach((group, g) => {
    if (!group.name.trim()) problems.push([`groups.${g}.name`, 'menus.editor.errors.courseName']);
    const min = Number(group.min_choices);
    const max = Number(group.max_choices);
    if (!(min >= 0) || !(max >= 1) || max < min) problems.push([`groups.${g}.choices`, 'menus.editor.errors.choices']);
    else if (min > group.options.length) problems.push([`groups.${g}.choices`, 'menus.editor.errors.notEnoughDishes', { n: min }]);
    group.options.forEach((option, o) => {
      if (!option.name.trim()) problems.push([`groups.${g}.options.${o}.name`, 'menus.editor.errors.dishName']);
    });
  });
  return problems;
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
