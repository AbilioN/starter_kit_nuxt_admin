<script setup lang="ts">
import PlanCanvas from '~/components/plans/PlanCanvas.vue';
import type { EventStore } from '~/composables/useEvent';
import { parseSeatInput, seatIndex, seatingStates } from '~/utils/events';
import { GUEST_RSVP, GUEST_TAGS, type EventGuest, type GuestDraft, type GuestRsvp, type GuestTag } from '~/types/events';
import type { EventMenuView } from '~/types/menus';

/**
 * Guests and where they sit (root docs/28 §9). The seat map shows who sits
 * where and what is sold; a click on a seat seats a guest there or empties
 * it, and the guest list does the same by seat label ("7 · 4", "C12"), which
 * is also the keyboard's way in.
 *
 * Allergy notes reach only people who may edit the event: the server leaves
 * the key out for anyone else, so the field is never shown to them.
 */
const props = defineProps<{
  store: EventStore;
  editable: boolean;
  /** The event's menu, when the menu is on (docs/30 §5.3): each guest's dish shows in their row. */
  menu?: EventMenuView | null;
}>();

const { t } = useI18n();
const notification = useNotification();
const catalogue = usePlanCatalogue();
const { detail, saving } = props.store;

const plan = computed(() => detail.value!.plan!);
const structure = computed(() => detail.value!.structure?.document ?? null);
const index = computed(() => seatIndex(plan.value.document));
const occupants = computed(() => detail.value!.seats ?? {});
const guests = computed(() => detail.value!.guests ?? []);
const seatedCount = computed(() => guests.value.filter(g => g.seat_id).length);

/**
 * A guest's dishes in the courses where each guest gets one, as the menu
 * view says ("Main course: Veal", marked when it is only the suggestion).
 * Guests who do not eat (rsvp no) are not in the view and show nothing.
 */
const dishesOf = (guestId: string): { course: string; dish: string; suggested: boolean }[] => {
  const view = props.menu;
  if (!view) return [];
  const eater = view.guests.find(g => g.guest_id === guestId);
  if (!eater) return [];
  const menu = view.menus.find(m => m.id === eater.menu_id);
  if (!menu) return [];
  return Object.entries(eater.dishes).flatMap(([groupId, dish]) => {
    const group = menu.groups.find(g => g.id === groupId);
    const option = group?.options.find(o => o.id === dish.option_id);
    return group && option ? [{ course: group.name, dish: option.name, suggested: dish.suggested }] : [];
  });
};

const labelOf = (seatId: string | null | undefined) => (seatId ? index.value.seats.get(seatId)?.label ?? seatId : '');

/** The store's refusal, moved here so it shows beside what was tried. */
const localError = ref<string | null>(null);
const take = (ok: boolean): boolean => {
  if (!ok) {
    localError.value = props.store.error.value;
    props.store.error.value = null;
  }
  return ok;
};

/* ── search ───────────────────────────────────────────────────────────── */

const search = ref('');
const matches = computed(() => {
  const q = search.value.trim().toLowerCase();
  if (!q) return guests.value;
  return guests.value.filter(g => g.name.toLowerCase().includes(q) || (g.group_label ?? '').toLowerCase().includes(q));
});

/* ── the seat map ─────────────────────────────────────────────────────── */

const pickedSeat = ref<string | null>(null);
const pickedGuest = ref<string | null>(null);

const highlighted = computed(() => {
  const ids = search.value.trim() ? matches.value.map(g => g.seat_id).filter((id): id is string => !!id) : [];
  return pickedSeat.value ? [...ids, pickedSeat.value] : ids;
});
const states = computed(() => seatingStates(occupants.value, highlighted.value));

const onSeatClick = (seatId: string) => {
  pickedSeat.value = seatId;
  pickedGuest.value = occupants.value[seatId]?.guest_id ?? null;
  localError.value = null;
};

/** Unseated guests first: they are the ones looking for a chair. */
const guestItems = computed(() => [...guests.value]
  .sort((a, b) => Number(!!a.seat_id) - Number(!!b.seat_id) || a.name.localeCompare(b.name))
  .map(g => ({ value: g.id, title: g.seat_id ? `${g.name} (${labelOf(g.seat_id)})` : g.name })));

const seatPicked = async () => {
  if (!pickedSeat.value || !pickedGuest.value) return;
  if (take(await props.store.seat(pickedSeat.value, pickedGuest.value))) notification.success(t('events.seating.seated'));
};

const emptyPicked = async () => {
  if (!pickedSeat.value) return;
  if (take(await props.store.seat(pickedSeat.value, null))) {
    pickedGuest.value = null;
    notification.success(t('events.seating.emptied'));
  }
};

/* ── "Seat…" by label ─────────────────────────────────────────────────── */

const seating = ref<EventGuest | null>(null);
const seatText = ref('');
const seatTextError = ref<string | null>(null);

const openSeat = (guest: EventGuest) => {
  seating.value = guest;
  seatText.value = guest.seat_id ? labelOf(guest.seat_id) : '';
  seatTextError.value = null;
};

const seatByLabel = async () => {
  if (!seating.value) return;
  const parsed = parseSeatInput(seatText.value, index.value);
  if (parsed.ambiguous.length) {
    seatTextError.value = t('events.seats.ambiguous', { labels: parsed.ambiguous.join(', ') });
    return;
  }
  if (parsed.ids.length !== 1 || parsed.unknown.length) {
    seatTextError.value = t('events.seats.oneSeat');
    return;
  }
  const ok = await props.store.seat(parsed.ids[0], seating.value.id);
  if (!ok) {
    seatTextError.value = props.store.error.value;
    props.store.error.value = null;
    return;
  }
  notification.success(t('events.seating.seatedAt', { name: seating.value.name, seat: labelOf(parsed.ids[0]) }));
  seating.value = null;
};

const unseat = async (guest: EventGuest) => {
  if (!guest.seat_id) return;
  if (take(await props.store.seat(guest.seat_id, null))) notification.success(t('events.seating.emptied'));
};

/* ── add / edit a guest ───────────────────────────────────────────────── */

const guestOpen = ref(false);
const editing = ref<EventGuest | null>(null);
const draft = reactive<{ name: string; group_label: string; tags: GuestTag[]; allergy_note: string; rsvp: GuestRsvp }>({
  name: '', group_label: '', tags: [], allergy_note: '', rsvp: 'pending',
});
const formError = ref<string | null>(null);

const openGuest = (guest: EventGuest | null) => {
  editing.value = guest;
  draft.name = guest?.name ?? '';
  draft.group_label = guest?.group_label ?? '';
  draft.tags = [...(guest?.tags ?? [])];
  draft.allergy_note = guest?.allergy_note ?? '';
  draft.rsvp = guest?.rsvp ?? 'pending';
  formError.value = null;
  guestOpen.value = true;
};

const saveGuest = async () => {
  if (!draft.name.trim()) return;
  const body: GuestDraft = {
    name: draft.name.trim(),
    group_label: draft.group_label.trim() || null,
    tags: draft.tags,
    rsvp: draft.rsvp,
    allergy_note: draft.allergy_note.trim() || null,
  };
  const ok = editing.value
    ? await props.store.updateGuest(editing.value.id, body)
    : (await props.store.addGuests([body])) !== null;
  if (!ok) {
    formError.value = props.store.error.value;
    props.store.error.value = null;
    return;
  }
  guestOpen.value = false;
  notification.success(t('common.saved'));
};

/* ── paste a list ─────────────────────────────────────────────────────── */

const pasteOpen = ref(false);
const pasteText = ref('');
const pasteGroup = ref('');
const pasteError = ref<string | null>(null);
const pastedNames = computed(() => pasteText.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean));

const openPaste = () => {
  pasteText.value = '';
  pasteGroup.value = '';
  pasteError.value = null;
  pasteOpen.value = true;
};

const savePaste = async () => {
  const names = pastedNames.value;
  if (!names.length) return;
  if (names.length > 500) {
    pasteError.value = t('events.guests.tooMany', { max: 500 });
    return;
  }
  const group = pasteGroup.value.trim() || null;
  const created = await props.store.addGuests(names.map(name => ({ name: name.slice(0, 120), group_label: group })));
  if (!created) {
    pasteError.value = props.store.error.value;
    props.store.error.value = null;
    return;
  }
  pasteOpen.value = false;
  notification.success(t('events.guests.added', { n: created.length }, created.length));
};

/* ── delete ───────────────────────────────────────────────────────────── */

const deleting = ref<EventGuest | null>(null);

const removeGuest = async () => {
  if (!deleting.value) return;
  const ok = take(await props.store.removeGuest(deleting.value.id));
  deleting.value = null;
  if (ok) notification.success(t('events.guests.removed'));
};

const tagIcon: Record<GuestTag, string> = {
  child: 'mdi-human-child',
  vegetarian: 'mdi-leaf',
  vegan: 'mdi-sprout-outline',
  accessible_seat: 'mdi-wheelchair-accessibility',
  high_chair: 'mdi-baby-face-outline',
};
</script>

<template>
  <v-row>
    <v-col cols="12" lg="8">
      <v-card elevation="0" border class="seating__card">
        <PlanCanvas
          :document="plan.document"
          :base="structure"
          :seat-states="states"
          :seats-interactive="editable"
          :chair-colors="catalogue.chairColors.value"
          controls
          @seat-click="onSeatClick"
        />
        <div class="seating__legend text-caption">
          <span><i class="dot dot--free" />{{ t('events.seats.free') }}</span>
          <span><i class="dot dot--assigned" />{{ t('events.seats.guest') }}</span>
          <span><i class="dot dot--sold" />{{ t('events.seats.sold') }}</span>
          <span><i class="dot dot--selected" />{{ t('events.seats.found') }}</span>
        </div>
        <v-card v-if="pickedSeat && editable" class="seating__seat" elevation="4" data-testid="seat-card">
          <v-card-title class="d-flex align-center text-subtitle-1">
            {{ t('events.seating.seatLabel', { seat: labelOf(pickedSeat) }) }}
            <v-spacer />
            <v-btn icon="mdi-close" size="x-small" variant="text" @click="pickedSeat = null" />
          </v-card-title>
          <v-card-text class="pb-2">
            <div v-if="occupants[pickedSeat]?.sale_id" class="text-caption text-error mb-2">{{ t('events.seating.soldSeat') }}</div>
            <v-autocomplete
              v-model="pickedGuest"
              :items="guestItems"
              :label="t('events.seating.guest')"
              :no-data-text="t('events.guests.none')"
              variant="outlined"
              density="compact"
              hide-details
              data-testid="seat-card-guest"
            />
          </v-card-text>
          <v-card-actions>
            <v-btn
              v-if="occupants[pickedSeat]?.guest_id"
              size="small"
              variant="text"
              color="error"
              :loading="saving"
              data-testid="seat-card-clear"
              @click="emptyPicked"
            >{{ t('events.seating.empty') }}</v-btn>
            <v-spacer />
            <v-btn
              size="small"
              color="primary"
              variant="flat"
              :disabled="!pickedGuest || pickedGuest === occupants[pickedSeat]?.guest_id"
              :loading="saving"
              data-testid="seat-card-assign"
              @click="seatPicked"
            >{{ t('events.seating.seatHere') }}</v-btn>
          </v-card-actions>
        </v-card>
      </v-card>
    </v-col>

    <v-col cols="12" lg="4">
      <v-card elevation="0" border>
        <v-card-title class="d-flex align-center flex-wrap ga-2 text-subtitle-1">
          {{ t('events.guests.title') }}
          <v-chip size="small" variant="tonal" data-testid="guests-counter">{{ t('events.guests.counter', { guests: guests.length, seated: seatedCount }) }}</v-chip>
          <v-spacer />
          <template v-if="editable">
            <v-btn size="small" variant="tonal" prepend-icon="mdi-plus" data-testid="guest-add" @click="openGuest(null)">{{ t('events.guests.add') }}</v-btn>
            <v-btn size="small" variant="tonal" prepend-icon="mdi-clipboard-text-outline" data-testid="guest-paste" @click="openPaste">{{ t('events.guests.paste') }}</v-btn>
          </template>
        </v-card-title>
        <v-card-text class="pb-0">
          <v-alert v-if="localError" type="error" variant="tonal" density="compact" class="mb-2" closable data-testid="seating-error" @click:close="localError = null">{{ localError }}</v-alert>
          <v-text-field
            v-model="search"
            :placeholder="t('events.guests.search')"
            prepend-inner-icon="mdi-magnify"
            variant="outlined"
            density="compact"
            hide-details
            clearable
            data-testid="guest-search"
          />
        </v-card-text>
        <v-list density="compact" class="seating__guests">
          <v-list-item v-for="guest in matches" :key="guest.id" data-testid="guest-row">
            <v-list-item-title class="d-flex align-center flex-wrap ga-1">
              <span class="font-weight-medium">{{ guest.name }}</span>
              <v-icon v-for="tag in guest.tags" :key="tag" size="14" :title="t(`events.tags.${tag}`)">{{ tagIcon[tag] }}</v-icon>
              <v-icon v-if="guest.rsvp === 'yes'" size="14" color="success" :title="t('events.rsvp.yes')">mdi-check-circle-outline</v-icon>
              <v-icon v-else-if="guest.rsvp === 'no'" size="14" color="error" :title="t('events.rsvp.no')">mdi-close-circle-outline</v-icon>
            </v-list-item-title>
            <v-list-item-subtitle>
              <span v-if="guest.group_label">{{ guest.group_label }} · </span>
              <span v-if="guest.seat_id" data-testid="guest-seat-label">{{ t('events.seating.seatLabel', { seat: labelOf(guest.seat_id) }) }}</span>
              <span v-else class="text-warning">{{ t('events.seating.notSeated') }}</span>
              <div v-if="guest.allergy_note" class="text-caption text-error"><v-icon size="12">mdi-alert-outline</v-icon> {{ guest.allergy_note }}</div>
              <div v-for="d in dishesOf(guest.id)" :key="d.course" class="text-caption" data-testid="guest-dish">
                <v-icon size="12">mdi-silverware-fork-knife</v-icon> {{ d.course }}: {{ d.dish }}<span v-if="d.suggested" class="text-medium-emphasis"> ({{ t('menus.event.suggested') }})</span>
              </div>
            </v-list-item-subtitle>
            <template v-if="editable" #append>
              <v-btn size="x-small" variant="text" data-testid="guest-seat" @click="openSeat(guest)">{{ t('events.seating.seatAction') }}</v-btn>
              <v-menu>
                <template #activator="{ props: menu }">
                  <v-btn v-bind="menu" icon="mdi-dots-vertical" size="x-small" variant="text" data-testid="guest-menu" />
                </template>
                <v-list density="compact">
                  <v-list-item prepend-icon="mdi-pencil-outline" :title="t('common.actions.edit')" data-testid="guest-edit" @click="openGuest(guest)" />
                  <v-list-item v-if="guest.seat_id" prepend-icon="mdi-seat-outline" :title="t('events.seating.empty')" @click="unseat(guest)" />
                  <v-list-item prepend-icon="mdi-delete-outline" :title="t('common.actions.delete')" base-color="error" data-testid="guest-delete" @click="deleting = guest" />
                </v-list>
              </v-menu>
            </template>
          </v-list-item>
          <v-list-item v-if="!matches.length">
            <v-list-item-subtitle>{{ search ? t('events.guests.noMatch') : t('events.guests.none') }}</v-list-item-subtitle>
          </v-list-item>
        </v-list>
      </v-card>
    </v-col>

    <!-- Seat… by label -->
    <v-dialog :model-value="!!seating" max-width="420" @update:model-value="seating = null">
      <v-card data-testid="seat-label-form">
        <v-card-title>{{ t('events.seating.seatTitle', { name: seating?.name ?? '' }) }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="seatText"
            :label="t('events.seating.seatLabelField')"
            :hint="t('events.seating.seatLabelHint')"
            persistent-hint
            variant="outlined"
            density="compact"
            autofocus
            data-testid="seat-label-input"
            @keydown.enter="seatByLabel"
          />
          <v-alert v-if="seatTextError" type="error" variant="tonal" density="compact" class="mt-3" data-testid="seat-label-error">{{ seatTextError }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="seating = null">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :disabled="!seatText.trim()" :loading="saving" data-testid="seat-label-save" @click="seatByLabel">{{ t('events.seating.seatHere') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- One guest -->
    <v-dialog v-model="guestOpen" max-width="520">
      <v-card data-testid="guest-form">
        <v-card-title>{{ editing ? t('events.guests.edit') : t('events.guests.add') }}</v-card-title>
        <v-card-text>
          <v-alert v-if="formError" type="error" variant="tonal" density="compact" class="mb-3">{{ formError }}</v-alert>
          <v-text-field v-model="draft.name" :label="t('events.guests.name') + ' *'" variant="outlined" density="compact" maxlength="120" autofocus data-testid="guest-name" />
          <v-text-field v-model="draft.group_label" :label="t('events.guests.group')" :hint="t('events.guests.groupHint')" persistent-hint variant="outlined" density="compact" maxlength="80" class="mb-2" data-testid="guest-group" />
          <div class="text-caption text-medium-emphasis mb-1">{{ t('events.guests.tags') }}</div>
          <v-chip-group v-model="draft.tags" multiple column selected-class="text-primary" data-testid="guest-tags">
            <v-chip v-for="tag in GUEST_TAGS" :key="tag" :value="tag" filter size="small" variant="outlined" :data-testid="`guest-tag-${tag}`">
              <v-icon start size="14">{{ tagIcon[tag] }}</v-icon>{{ t(`events.tags.${tag}`) }}
            </v-chip>
          </v-chip-group>
          <v-textarea
            v-if="editable"
            v-model="draft.allergy_note"
            :label="t('events.guests.allergy')"
            :hint="t('events.guests.allergyHint')"
            persistent-hint
            rows="2"
            auto-grow
            maxlength="500"
            variant="outlined"
            density="compact"
            class="mt-2 mb-2"
            data-testid="guest-allergy"
          />
          <v-select
            v-model="draft.rsvp"
            :items="GUEST_RSVP.map(r => ({ value: r, title: t(`events.rsvp.${r}`) }))"
            :label="t('events.guests.rsvp')"
            variant="outlined"
            density="compact"
            hide-details
            data-testid="guest-rsvp"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="guestOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :disabled="!draft.name.trim()" :loading="saving" data-testid="guest-save" @click="saveGuest">{{ t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Paste a list -->
    <v-dialog v-model="pasteOpen" max-width="520">
      <v-card data-testid="paste-form">
        <v-card-title>{{ t('events.guests.pasteTitle') }}</v-card-title>
        <v-card-text>
          <v-alert v-if="pasteError" type="error" variant="tonal" density="compact" class="mb-3">{{ pasteError }}</v-alert>
          <v-textarea
            v-model="pasteText"
            :label="t('events.guests.pasteField')"
            :hint="t('events.guests.pasteHint')"
            persistent-hint
            rows="8"
            variant="outlined"
            density="compact"
            autofocus
            data-testid="paste-text"
          />
          <v-text-field v-model="pasteGroup" :label="t('events.guests.pasteGroup')" variant="outlined" density="compact" maxlength="80" class="mt-3" hide-details data-testid="paste-group" />
        </v-card-text>
        <v-card-actions>
          <span class="text-caption text-medium-emphasis ml-2">{{ t('events.guests.pasteCount', { n: pastedNames.length }, pastedNames.length) }}</span>
          <v-spacer />
          <v-btn variant="text" @click="pasteOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :disabled="!pastedNames.length" :loading="saving" data-testid="paste-save" @click="savePaste">{{ t('events.guests.pasteAdd') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :model-value="!!deleting" max-width="420" @update:model-value="deleting = null">
      <v-card>
        <v-card-title>{{ t('events.guests.deleteTitle') }}</v-card-title>
        <v-card-text>{{ t('events.guests.deleteBody', { name: deleting?.name ?? '' }) }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="deleting = null">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" variant="flat" :loading="saving" data-testid="guest-delete-confirm" @click="removeGuest">{{ t('common.actions.delete') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-row>
</template>

<style scoped>
.seating__card {
  position: relative;
  height: calc(100vh - 260px);
  min-height: 520px;
  overflow: hidden;
}
.seating__legend {
  position: absolute;
  left: 12px;
  bottom: 10px;
  display: flex;
  gap: 12px;
  padding: 4px 8px;
  border-radius: 6px;
  background: rgba(var(--v-theme-surface), 0.9);
  pointer-events: none;
}
.seating__seat {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 300px;
  z-index: 2;
}
.seating__guests {
  max-height: calc(100vh - 380px);
  min-height: 200px;
  overflow-y: auto;
}
.dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-right: 4px;
  border-radius: 50%;
  border: 1px solid #64748B;
  vertical-align: middle;
}
.dot--free { background: #FFFFFF; }
.dot--assigned { background: #16A34A; }
.dot--sold { background: #DC2626; }
.dot--selected { background: #2563EB; }
</style>
