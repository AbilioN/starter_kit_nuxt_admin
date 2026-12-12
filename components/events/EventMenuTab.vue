<script setup lang="ts">
import EventKitchenSheet from '~/components/events/EventKitchenSheet.vue';
import type { EventMenuStore } from '~/composables/useEventMenu';
import { MenuService } from '~/services/MenuService';
import type { EventMenuState, Menu, MenuGroup, MenuGuest, MenuOption, MenuSelection } from '~/types/menus';
import { formatDateTime, formatMoney } from '~/utils/crm';
import { activeGroups, choiceRule, chosenMenus, pruneSelection, sameSelection } from '~/utils/menus';

/**
 * An event's Menu tab (root docs/30 §5.3): the state and the deadline, the
 * selection — which staff may change whatever the client's lock — Approve
 * and Reopen, each guest's dish, the totals and the kitchen sheet. The
 * settings say which menus this event offers and when it closes for the
 * client.
 *
 * Every write carries the version it was made against; a stale one is
 * refused and the tab offers to reload rather than overwrite.
 *
 * The help corpus (backend resources/help/en/menus.md) names this tab and
 * its buttons: keep the names in step.
 */
const props = defineProps<{ menu: EventMenuStore; editable: boolean }>();

const { t, locale } = useI18n();
const notification = useNotification();
const { view, saving, error, conflict, groupErrors } = props.menu;

const STATE_COLOURS: Record<EventMenuState, string | undefined> = { draft: undefined, submitted: 'info', approved: 'success' };

const menus = computed(() => view.value?.menus ?? []);
const adultMenus = computed(() => menus.value.filter(m => !m.for_children));
const childMenus = computed(() => menus.value.filter(m => m.for_children));
const currency = computed(() => view.value?.currency ?? 'EUR');
const money = (value: string | null | undefined) => formatMoney(value ?? null, currency.value, locale.value);

/* ── the selection, edited locally until saved ───────────────────────── */

const selection = reactive<MenuSelection>({ menu_id: null, child_menu_id: null, options: {} });

const resetSelection = () => {
  const saved = view.value?.selection ?? { menu_id: null, child_menu_id: null, options: {} };
  selection.menu_id = saved.menu_id;
  selection.child_menu_id = saved.child_menu_id;
  selection.options = Object.fromEntries(Object.entries(saved.options).map(([g, ids]) => [g, [...ids]]));
};

watch(view, resetSelection, { immediate: true });

const pruned = computed(() => pruneSelection(menus.value, selection));
const dirty = computed(() => !!view.value && !sameSelection(pruned.value, pruneSelection(menus.value, view.value.selection)));

const chosen = computed(() => chosenMenus(menus.value, selection));

const picked = (group: MenuGroup) => selection.options[group.id] ?? [];

/** A tick adds the dish; at the course's maximum, a one-dish course swaps it and a larger one refuses. */
const togglePick = (group: MenuGroup, option: MenuOption) => {
  if (!props.editable) return;
  const list = [...picked(group)];
  const at = list.indexOf(option.id);
  if (at >= 0) list.splice(at, 1);
  else if (group.max_choices === 1) list.splice(0, list.length, option.id);
  else if (list.length < group.max_choices) list.push(option.id);
  else return;
  selection.options = { ...selection.options, [group.id]: list };
};

const atMax = (group: MenuGroup, option: MenuOption) =>
  group.max_choices > 1 && picked(group).length >= group.max_choices && !picked(group).includes(option.id);

const saveSelection = async (): Promise<boolean> => {
  const saved = await props.menu.save(pruned.value);
  if (saved) notification.success(t('menus.event.saved'));
  return saved !== null;
};

const approve = async () => {
  if (dirty.value && !(await saveSelection())) return;
  if (await props.menu.approve()) notification.success(t('menus.event.approved'));
};

const reopen = async () => {
  if (dirty.value && !(await saveSelection())) return;
  if (await props.menu.reopen()) notification.success(t('menus.event.reopened'));
};

/* ── deadline ────────────────────────────────────────────────────────── */

const closesAt = computed(() => view.value?.closes_at ?? view.value?.settings.closes_at_effective ?? null);
const closed = computed(() => !!closesAt.value && new Date(closesAt.value).getTime() <= Date.now());

/* ── each guest's dish ───────────────────────────────────────────────── */

/** The courses where each guest gets one dish, across the chosen menus, as saved. */
const dishCourses = computed(() => chosenMenus(menus.value, view.value?.selection ?? selection)
  .flatMap(menu => activeGroups(menu).filter(g => g.per_guest).map(group => ({ menu, group }))));

const optionName = (groupId: string, optionId: string | null | undefined): string => {
  if (!optionId) return '';
  for (const menu of menus.value) {
    const option = menu.groups.find(g => g.id === groupId)?.options.find(o => o.id === optionId);
    if (option) return option.name;
  }
  return '';
};

const dishItems = (menu: Menu, group: MenuGroup) => {
  const ids = view.value?.selection.options[group.id] ?? [];
  return group.options.filter(o => ids.includes(o.id)).map(o => ({ value: o.id, title: o.name }));
};

const menuName = (id: string | null) => menus.value.find(m => m.id === id)?.name ?? '—';

const setDish = async (guest: MenuGuest, groupId: string, optionId: string | null) => {
  if (await props.menu.setDish(guest.guest_id, groupId, optionId)) notification.success(t('menus.event.dishSaved'));
};

/* ── settings: which menus, and the deadline ─────────────────────────── */

const settingsOpen = ref(false);
const catalogue = ref<Menu[]>([]);
const catalogueError = ref<string | null>(null);
const settingsDraft = reactive<{ every: boolean; ids: string[]; closesAt: string }>({ every: true, ids: [], closesAt: '' });

/** `datetime-local` speaks the browser's wall clock, without a zone. */
const toLocalInput = (iso: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const openSettings = async () => {
  const settings = view.value?.settings;
  settingsDraft.every = !settings?.offered_menu_ids;
  settingsDraft.ids = [...(settings?.offered_menu_ids ?? menus.value.map(m => m.id))];
  settingsDraft.closesAt = toLocalInput(settings?.closes_at ?? null);
  if (!props.menu.conflict.value) props.menu.error.value = null;
  settingsOpen.value = true;
  catalogueError.value = null;
  try {
    catalogue.value = (await new MenuService().list()).filter(m => m.is_active);
  } catch {
    catalogueError.value = t('menus.event.catalogueError');
    catalogue.value = menus.value;
  }
};

const saveSettings = async () => {
  const ok = await props.menu.saveSettings({
    offered_menu_ids: settingsDraft.every ? null : [...settingsDraft.ids],
    closes_at: settingsDraft.closesAt ? new Date(settingsDraft.closesAt).toISOString() : null,
  });
  if (ok) {
    settingsOpen.value = false;
    notification.success(t('menus.event.settingsSaved'));
  }
};

/* ── the kitchen sheet ───────────────────────────────────────────────── */

const sheetOpen = ref(false);
const openSheet = async () => {
  sheetOpen.value = true;
  await props.menu.loadSheet();
};
const print = () => window.print();
</script>

<template>
  <div data-testid="menu-tab">
    <v-progress-linear v-if="menu.loading.value && !view" indeterminate />

    <v-alert v-if="conflict" type="warning" variant="tonal" class="mb-3" data-testid="menu-conflict">
      {{ t('menus.event.conflict') }}
      <template #append>
        <v-btn size="small" variant="flat" color="warning" data-testid="menu-reload" @click="menu.reload()">{{ t('menus.event.reload') }}</v-btn>
      </template>
    </v-alert>
    <v-alert v-else-if="error" type="error" variant="tonal" class="mb-3" closable data-testid="menu-error" @click:close="error = null">{{ error }}</v-alert>

    <template v-if="view">
      <div class="d-flex align-center flex-wrap ga-2 mb-3">
        <v-chip :color="STATE_COLOURS[view.state]" variant="tonal" data-testid="menu-state" :data-state="view.state">{{ t(`menus.states.${view.state}`) }}</v-chip>
        <v-chip v-if="view.locked" size="small" variant="outlined" prepend-icon="mdi-lock-outline" data-testid="menu-locked">{{ t('menus.event.locked') }}</v-chip>
        <span v-if="closesAt" class="text-body-2" data-testid="menu-deadline">
          {{ closed ? t('menus.event.closedSince', { date: formatDateTime(closesAt, locale) }) : t('menus.event.closesAt', { date: formatDateTime(closesAt, locale) }) }}
        </span>
        <span v-if="view.approved_at" class="text-body-2 text-medium-emphasis">· {{ t('menus.event.approvedAt', { date: formatDateTime(view.approved_at, locale) }) }}</span>
        <span v-else-if="view.submitted_at" class="text-body-2 text-medium-emphasis">· {{ t('menus.event.submittedAt', { date: formatDateTime(view.submitted_at, locale) }) }}</span>
        <v-spacer />
        <template v-if="editable">
          <v-btn variant="text" prepend-icon="mdi-cog-outline" data-testid="menu-settings" @click="openSettings">{{ t('menus.event.settings') }}</v-btn>
          <v-btn variant="outlined" prepend-icon="mdi-chef-hat" data-testid="menu-sheet" @click="openSheet">{{ t('menus.event.sheet') }}</v-btn>
          <v-btn v-if="view.state !== 'draft'" variant="outlined" prepend-icon="mdi-lock-open-variant-outline" :loading="saving" data-testid="menu-reopen" @click="reopen">{{ t('menus.event.reopen') }}</v-btn>
          <v-btn v-if="view.state !== 'approved'" color="primary" variant="flat" prepend-icon="mdi-check-decagram-outline" :loading="saving" data-testid="menu-approve" @click="approve">{{ t('menus.event.approve') }}</v-btn>
        </template>
      </div>

      <v-alert v-if="view.state === 'submitted'" type="info" variant="tonal" density="compact" class="mb-3">{{ t('menus.event.submittedHint') }}</v-alert>

      <v-row>
        <v-col cols="12" md="8">
          <v-card elevation="0" border class="mb-4">
            <v-card-title class="text-subtitle-1">{{ t('menus.event.selection') }}</v-card-title>
            <v-card-text>
              <p v-if="!menus.length" class="text-body-2 text-medium-emphasis" data-testid="menu-none-offered">{{ t('menus.event.noneOffered') }}</p>

              <v-radio-group
                v-if="adultMenus.length"
                :model-value="selection.menu_id"
                :label="t('menus.event.menu')"
                :disabled="!editable"
                hide-details
                class="mb-2"
                data-testid="menu-choice"
                @update:model-value="(v: string | null) => (selection.menu_id = v)"
              >
                <v-radio v-for="m in adultMenus" :key="m.id" :value="m.id" :data-testid="`menu-choice-${m.name}`">
                  <template #label>
                    <span class="font-weight-medium">{{ m.name }}</span>
                    <span v-if="m.price_per_person" class="text-medium-emphasis ml-2">{{ t('menus.list.perPerson', { price: money(m.price_per_person) }) }}</span>
                    <v-chip v-if="!m.is_active" size="x-small" variant="tonal" class="ml-2">{{ t('menus.list.retiredChip') }}</v-chip>
                  </template>
                </v-radio>
              </v-radio-group>

              <v-select
                v-if="childMenus.length"
                :model-value="selection.child_menu_id"
                :items="[{ value: null, title: t('menus.event.noChildMenu') }, ...childMenus.map(m => ({ value: m.id, title: m.name }))]"
                :label="t('menus.fields.forChildren')"
                :hint="t('menus.event.childMenuHint')"
                persistent-hint
                variant="outlined"
                density="compact"
                class="mb-3"
                :disabled="!editable"
                data-testid="menu-child-choice"
                @update:model-value="(v: string | null) => (selection.child_menu_id = v)"
              />

              <div v-for="m in chosen" :key="m.id" class="mt-3">
                <div class="text-subtitle-2 mb-1">{{ m.name }}<span v-if="m.for_children" class="text-medium-emphasis"> · {{ t('menus.fields.forChildren') }}</span></div>
                <div v-for="group in activeGroups(m)" :key="group.id" class="menu-course mb-2" :data-testid="`menu-course-${group.name}`">
                  <div class="d-flex align-center flex-wrap ga-2">
                    <span class="font-weight-medium">{{ group.name }}</span>
                    <span class="text-caption text-medium-emphasis">{{ t(choiceRule(group).key, choiceRule(group).params) }}</span>
                    <v-chip size="x-small" variant="tonal">{{ group.per_guest ? t('menus.fields.perGuest') : t('menus.fields.servedToEveryone') }}</v-chip>
                    <v-spacer />
                    <span class="text-caption" :class="picked(group).length < group.min_choices ? 'text-warning' : 'text-medium-emphasis'">{{ picked(group).length }}/{{ group.max_choices }}</span>
                  </div>
                  <div v-if="groupErrors[group.id]" class="text-caption text-error" data-testid="menu-course-error">{{ groupErrors[group.id] }}</div>
                  <v-checkbox
                    v-for="option in group.options"
                    :key="option.id"
                    :model-value="picked(group).includes(option.id)"
                    :disabled="!editable || atMax(group, option)"
                    density="compact"
                    hide-details
                    :data-testid="`menu-option-${option.name}`"
                    @update:model-value="togglePick(group, option)"
                  >
                    <template #label>
                      <div>
                        <span>{{ option.name }}</span>
                        <span v-if="option.extra_price && Number(option.extra_price) > 0" class="text-medium-emphasis ml-1">+{{ money(option.extra_price) }}</span>
                        <v-chip v-for="tag in option.tags" :key="tag" size="x-small" color="success" variant="tonal" class="ml-1">{{ t(`menus.tags.${tag}`) }}</v-chip>
                        <div v-if="option.description" class="text-caption text-medium-emphasis">{{ option.description }}</div>
                        <div v-if="option.allergens.length" class="text-caption text-warning">
                          {{ t('menus.fields.allergens') }}: {{ option.allergens.map(a => t(`menus.allergens.${a}`)).join(', ') }}
                        </div>
                      </div>
                    </template>
                  </v-checkbox>
                </div>
              </div>
            </v-card-text>
            <v-card-actions v-if="editable && dirty">
              <span class="text-caption text-warning ml-2">{{ t('menus.event.unsaved') }}</span>
              <v-spacer />
              <v-btn variant="text" @click="resetSelection">{{ t('menus.event.discard') }}</v-btn>
              <v-btn color="primary" variant="flat" :loading="saving" data-testid="menu-save" @click="saveSelection">{{ t('common.actions.save') }}</v-btn>
            </v-card-actions>
          </v-card>

          <v-card v-if="dishCourses.length" elevation="0" border>
            <v-card-title class="text-subtitle-1">{{ t('menus.event.dishes') }}</v-card-title>
            <v-card-text class="text-caption text-medium-emphasis pb-0">{{ t('menus.event.dishesHint') }}</v-card-text>
            <v-table density="compact" data-testid="menu-guests">
              <thead>
                <tr>
                  <th>{{ t('events.guests.name') }}</th>
                  <th>{{ t('menus.event.menu') }}</th>
                  <th v-for="c in dishCourses" :key="c.group.id">{{ c.group.name }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="guest in view.guests" :key="guest.guest_id" :data-testid="`menu-guest-${guest.name}`">
                  <td>
                    {{ guest.name }}
                    <v-chip v-if="guest.child" size="x-small" variant="tonal" class="ml-1">{{ t('events.tags.child') }}</v-chip>
                  </td>
                  <td class="text-caption">{{ menuName(guest.menu_id) }}</td>
                  <td v-for="c in dishCourses" :key="c.group.id" style="min-width: 160px">
                    <template v-if="guest.menu_id === c.menu.id && guest.dishes[c.group.id]">
                      <v-select
                        v-if="editable && !dirty && dishItems(c.menu, c.group).length > 1"
                        :model-value="guest.dishes[c.group.id].option_id"
                        :items="dishItems(c.menu, c.group)"
                        :hint="guest.dishes[c.group.id].suggested ? t('menus.event.suggested') : undefined"
                        persistent-hint
                        variant="plain"
                        density="compact"
                        :disabled="saving"
                        data-testid="menu-guest-dish"
                        @update:model-value="(v: string) => setDish(guest, c.group.id, v)"
                      >
                        <template v-if="!guest.dishes[c.group.id].suggested" #append>
                          <v-btn icon="mdi-restore" size="x-small" variant="text" :title="t('menus.event.backToSuggestion')" @click="setDish(guest, c.group.id, null)" />
                        </template>
                      </v-select>
                      <span v-else>
                        {{ optionName(c.group.id, guest.dishes[c.group.id].option_id) }}
                        <span v-if="guest.dishes[c.group.id].suggested" class="text-caption text-medium-emphasis">({{ t('menus.event.suggested') }})</span>
                      </span>
                    </template>
                    <span v-else class="text-medium-emphasis">—</span>
                  </td>
                </tr>
                <tr v-if="!view.guests.length">
                  <td :colspan="2 + dishCourses.length" class="text-center text-medium-emphasis">{{ t('menus.event.noGuests') }}</td>
                </tr>
              </tbody>
            </v-table>
          </v-card>
        </v-col>

        <v-col cols="12" md="4">
          <v-card elevation="0" border class="mb-4" data-testid="menu-totals">
            <v-card-title class="text-subtitle-1">{{ t('menus.event.totals') }}</v-card-title>
            <v-card-text>
              <div class="d-flex ga-4 mb-2">
                <div><div class="text-h6" data-testid="menu-adults">{{ view.summary.adults }}</div><div class="text-caption">{{ t('menus.event.adults') }}</div></div>
                <div><div class="text-h6" data-testid="menu-children">{{ view.summary.children }}</div><div class="text-caption">{{ t('menus.event.children') }}</div></div>
              </div>
              <v-table density="compact">
                <tbody>
                  <tr v-for="plate in view.summary.plates" :key="`${plate.menu_id}-${plate.group_id}-${plate.option_id}`" data-testid="menu-plate">
                    <td>{{ plate.name }}</td>
                    <td class="text-right font-weight-medium">{{ plate.count }}</td>
                  </tr>
                  <tr v-if="!view.summary.plates.length"><td class="text-medium-emphasis">{{ t('menus.event.noPlates') }}</td></tr>
                </tbody>
              </v-table>
              <div v-if="view.summary.estimated_total !== null" class="mt-3">
                <div class="text-caption text-medium-emphasis">{{ t('menus.event.estimate') }}</div>
                <div class="text-h6" data-testid="menu-estimate">{{ money(view.summary.estimated_total) }}</div>
                <div class="text-caption text-medium-emphasis">{{ t('menus.event.estimateHint') }}</div>
              </div>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>

    <!-- Settings: which menus, and the deadline -->
    <v-dialog v-model="settingsOpen" max-width="520">
      <v-card data-testid="menu-settings-form">
        <v-card-title>{{ t('menus.event.settings') }}</v-card-title>
        <v-card-text>
          <div class="text-subtitle-2 mb-1">{{ t('menus.event.offered') }}</div>
          <v-radio-group v-model="settingsDraft.every" density="compact" hide-details class="mb-1">
            <v-radio :value="true" :label="t('menus.event.offerEvery')" data-testid="menu-offer-every" />
            <v-radio :value="false" :label="t('menus.event.offerSome')" data-testid="menu-offer-some" />
          </v-radio-group>
          <v-alert v-if="catalogueError" type="warning" variant="tonal" density="compact" class="my-2">{{ catalogueError }}</v-alert>
          <div v-if="!settingsDraft.every" class="ml-8 mb-2">
            <v-checkbox
              v-for="m in catalogue"
              :key="m.id"
              v-model="settingsDraft.ids"
              :value="m.id"
              :label="m.for_children ? `${m.name} (${t('menus.fields.forChildren')})` : m.name"
              density="compact"
              hide-details
            />
          </div>
          <div class="text-subtitle-2 mt-4 mb-1">{{ t('menus.event.deadline') }}</div>
          <v-text-field
            v-model="settingsDraft.closesAt"
            type="datetime-local"
            :label="t('menus.event.closesOn')"
            :hint="t('menus.event.deadlineHint', { date: view?.settings.closes_at_effective ? formatDateTime(view.settings.closes_at_effective, locale) : '—' })"
            persistent-hint
            clearable
            variant="outlined"
            density="compact"
            data-testid="menu-closes-at"
          />
          <!-- A refusal (e.g. taking out the menu the event chose) is said here, not behind the dialog. -->
          <v-alert v-if="props.menu.error.value && !props.menu.conflict.value" type="error" variant="tonal" density="compact" class="mt-2" data-testid="menu-settings-error">{{ props.menu.error.value }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="settingsOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" :disabled="!settingsDraft.every && !settingsDraft.ids.length" data-testid="menu-settings-save" @click="saveSettings">{{ t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- The kitchen sheet -->
    <v-dialog v-model="sheetOpen" fullscreen>
      <v-card>
        <v-toolbar density="compact" color="surface" class="no-print">
          <v-toolbar-title>{{ t('menus.event.sheet') }}</v-toolbar-title>
          <v-spacer />
          <v-btn prepend-icon="mdi-printer-outline" variant="text" :disabled="!menu.sheet.value" data-testid="sheet-print" @click="print">{{ t('menus.sheet.print') }}</v-btn>
          <v-btn icon="mdi-close" variant="text" data-testid="sheet-close" @click="sheetOpen = false" />
        </v-toolbar>
        <v-card-text>
          <v-progress-linear v-if="menu.sheetLoading.value" indeterminate />
          <EventKitchenSheet v-else-if="menu.sheet.value" :sheet="menu.sheet.value" />
        </v-card-text>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.menu-course {
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}
</style>
