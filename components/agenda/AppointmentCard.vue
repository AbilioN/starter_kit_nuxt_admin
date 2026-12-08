<script setup lang="ts">
import CustomFieldValue from '~/components/CustomFields/CustomFieldValue.vue';
import type { AgendaLookups, AppointmentCard } from '~/types/agenda';
import type { CustomFieldDescriptor } from '~/types/custom-fields';

const props = defineProps<{
  card: AppointmentCard;
  selectable?: boolean;
  selected?: boolean;
  /**
   * Types and people, sent once with the agenda rather than on every card.
   * Optional: without them the card simply offers no inline type or assignee
   * change.
   */
  lookups?: AgendaLookups | null;
  /**
   * The tenant's field descriptors, passed down from the screen rather than
   * fetched here. A card renders once per appointment per week, so a component
   * that loaded its own catalogue would be the single highest-frequency
   * caller in the app — exactly the shape that froze this panel once with
   * "Maximum recursive updates exceeded".
   */
  fields?: CustomFieldDescriptor[];
}>();

/**
 * Values joined to their descriptors. The server already decided which fields
 * this reader may see and formatted each value; nothing here interprets one.
 *
 * The payload carries every SLOTTED field, and the card places each one by
 * reading the descriptor's own `slot`. The agenda used to hardcode
 * `card.badges` on the server, so the second slot a host declares —
 * `card.subtitle` — was offered in the configuration dialog and drawn by
 * nothing at all. Picking it looked exactly like a save that had failed.
 */
const customPairs = computed(() => (props.card.custom ?? [])
  .map(value => ({ value, descriptor: (props.fields ?? []).find(f => f.field === value.field) }))
  .filter((pair): pair is { value: typeof pair.value; descriptor: CustomFieldDescriptor } => !!pair.descriptor));

const inSlot = (slot: string) => customPairs.value
  .filter(pair => pair.descriptor.slot === slot)
  // Position is the tenant's ordering, and it is theirs to change; falling
  // back to the handle keeps two fields sharing a position from swapping
  // places between renders for no reason anyone can name.
  .sort((a, b) => (a.descriptor.position - b.descriptor.position) || (a.value.field - b.value.field));

const subtitleValues = computed(() => inSlot('card.subtitle'));
const badgeValues = computed(() => inSlot('card.badges'));

const emit = defineEmits<{
  (e: 'toggle', id: string): void;
  (e: 'status', payload: { id: string; statusId: string }): void;
  (e: 'edit', id: string): void;
  /** An inline edit — title, type or assignee — without opening the record. */
  (e: 'patch', payload: { id: string; changes: Record<string, unknown> }): void;
}>();

const { t } = useI18n();

/**
 * Inline controls are offered only where the server said so: `editable` is
 * decided per card from the viewer's permissions, and is null on a masked one.
 */
const canEdit = computed(() => !props.card.masked && props.card.editable === true);

const assigneeName = computed(() => {
  const id = props.card.assigned_admin_id;
  if (!id) return null;

  return props.lookups?.assignees.find(a => a.id === id)?.name ?? null;
});

// --- Inline title -----------------------------------------------------------

const editingTitle = ref(false);
const titleDraft = ref('');

const startTitleEdit = () => {
  titleDraft.value = props.card.title ?? '';
  editingTitle.value = true;
};

const commitTitle = () => {
  const next = titleDraft.value.trim();
  editingTitle.value = false;

  // An unchanged or emptied title is not a save: the server would refuse the
  // empty one, and the unchanged one would reload the agenda for nothing.
  if (next === '' || next === props.card.title) return;

  emit('patch', { id: props.card.id, changes: { title: next } });
};

// 24-hour, and not only for brevity: "09:00 AM" wraps onto two lines in a
// column this narrow, which pushed the title out of the card entirely.
const time = computed(() => new Date(props.card.starts_at)
  .toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }));

/**
 * The whole menu, kept in its sub-menu groups. The server already decided which
 * actions apply to this appointment and which the viewer may use, so there is
 * nothing to filter here.
 */
const menuGroups = computed(() =>
  Object.entries(props.card.actions ?? {}).map(([group, actions]) => ({ group, actions })));

/** The menu is drawn when it has server actions or inline edits to offer. */
const hasMenu = computed(() => menuGroups.value.length > 0 || (canEdit.value && !!props.lookups));
</script>

<template>
  <v-card
    variant="flat"
    class="mb-2 agenda-card"
    :style="{ borderLeft: `4px solid ${card.type?.color ?? '#6B7280'}` }"
  >
    <div class="pa-2">
      <!--
        Controls on their own row so the title gets the card's full width.
        With the checkbox and the menu beside it, a seven-column week left
        roughly seventy pixels for the text and every title truncated to
        "Visita …", which tells a reader nothing.
      -->
      <div class="d-flex align-center ga-1 agenda-card__head">
        <!-- A colleague's stop cannot join a route — the server refuses it,
             since a route prints every stop's title and address. -->
        <v-checkbox-btn
          v-if="selectable && !card.masked"
          :model-value="selected"
          density="compact"
          hide-details
          class="flex-grow-0 pa-0 agenda-card__check"
          :disabled="!card.location?.geocoded"
          @update:model-value="emit('toggle', card.id)"
        />

        <span class="text-caption font-weight-bold">{{ time }}</span>

        <!-- A bar that continues on another day says so, rather than appearing
             as a separate appointment on each. -->
        <v-icon v-if="card.spans_days" size="13" icon="mdi-arrow-expand-horizontal" />

        <!-- Says plainly that this stop cannot join a route yet, instead of
             letting someone select it and wonder why the route ignores it. -->
        <v-icon
          v-if="!card.masked && !card.location?.geocoded"
          size="13" icon="mdi-map-marker-off-outline"
          class="text-medium-emphasis"
        />

        <v-spacer />

        <!-- Rename in place: the commonest correction should not cost
             opening the whole record. -->
        <v-btn
          v-if="canEdit && !editingTitle"
          icon="mdi-pencil-outline" size="x-small" variant="text" density="compact"
          :title="t('agenda.renameInline')"
          @click="startTitleEdit"
        />

        <v-menu v-if="hasMenu">
          <template #activator="{ props: menu }">
            <v-btn
              v-bind="menu" icon="mdi-dots-vertical"
              size="x-small" variant="text" density="compact"
            />
          </template>

          <v-list density="compact" min-width="230">
            <template v-for="(g, gi) in menuGroups" :key="g.group">
              <v-divider v-if="gi > 0" />
              <v-list-subheader class="text-uppercase text-caption">{{ g.group }}</v-list-subheader>

              <template v-for="action in g.actions" :key="action.key">
                <!-- Status is a one-click change, so it opens its options
                     directly rather than a form. -->
                <v-menu v-if="action.key === 'status.change'" location="start">
                  <template #activator="{ props: sub }">
                    <v-list-item v-bind="sub" :title="action.label" append-icon="mdi-chevron-right" />
                  </template>
                  <v-list density="compact">
                    <v-list-item
                      v-for="option in action.options ?? []"
                      :key="option.id"
                      :title="option.label"
                      @click="emit('status', { id: card.id, statusId: option.id })"
                    >
                      <template #prepend>
                        <v-avatar :color="option.color" size="10" class="mr-2" />
                      </template>
                    </v-list-item>
                  </v-list>
                </v-menu>

                <v-list-item
                  v-else-if="action.kind === 'link'"
                  :title="action.label"
                  :href="action.href"
                  :target="action.target ?? '_blank'"
                  rel="noopener"
                />

                <v-list-item v-else :title="action.label" disabled />
              </template>
            </template>

            <!-- Inline edits. Not server-registered actions: they are the
                 record's own fields, governed by `editable`, and they save
                 through the same PATCH the edit dialog uses. -->
            <template v-if="canEdit && lookups">
              <v-divider v-if="menuGroups.length" />
              <v-list-subheader class="text-uppercase text-caption">{{ t('agenda.quickEdit') }}</v-list-subheader>

              <v-menu location="start">
                <template #activator="{ props: sub }">
                  <v-list-item v-bind="sub" :title="t('agenda.changeType')" append-icon="mdi-chevron-right" />
                </template>
                <v-list density="compact">
                  <v-list-item
                    v-for="type in lookups.types" :key="type.id"
                    :title="type.label"
                    :active="type.label === card.type?.label"
                    @click="emit('patch', { id: card.id, changes: { appointment_type_id: type.id } })"
                  >
                    <template #prepend>
                      <v-avatar :color="type.color" size="10" class="mr-2" />
                    </template>
                  </v-list-item>
                </v-list>
              </v-menu>

              <v-menu location="start">
                <template #activator="{ props: sub }">
                  <v-list-item v-bind="sub" :title="t('agenda.reassign')" append-icon="mdi-chevron-right" />
                </template>
                <v-list density="compact" max-height="320">
                  <v-list-item
                    v-for="person in lookups.assignees" :key="person.id"
                    :title="person.name"
                    :active="person.id === card.assigned_admin_id"
                    @click="emit('patch', { id: card.id, changes: { assigned_admin_id: person.id } })"
                  />
                  <v-divider />
                  <v-list-item
                    :title="t('agenda.unassign')"
                    :disabled="!card.assigned_admin_id"
                    @click="emit('patch', { id: card.id, changes: { assigned_admin_id: null } })"
                  />
                </v-list>
              </v-menu>
            </template>
          </v-list>
        </v-menu>
      </div>

      <!-- Two lines rather than one truncated one: "Visita — Clínica Boavista"
           is the whole point of the card, and half of it is not enough to tell
           two appointments apart. -->
      <!--
        The title opens the record. In a triage screen the cost of acting on a
        row should not be "find the menu" — the MADCRM study's own point about
        one-click editing, applied to the one action that needs a form.
      -->
      <!--
        A colleague's appointment (CRM roadmap 2.1): it stays on the grid —
        the slot is genuinely taken, and the counts include it — but what it
        is about is theirs. Not clickable: the server refuses to open it.
      -->
      <div v-if="card.masked" class="text-body-2 text-medium-emphasis d-flex align-center ga-1">
        <v-icon icon="mdi-lock-outline" size="14" />
        <span>{{ t('agenda.private') }}</span>
      </div>

      <v-text-field
        v-else-if="editingTitle"
        v-model="titleDraft"
        density="compact" variant="outlined" hide-details autofocus
        class="agenda-card__title-input"
        @keydown.enter.prevent="commitTitle"
        @keydown.esc.prevent="editingTitle = false"
        @blur="commitTitle"
      />

      <div
        v-else
        class="text-body-2 font-weight-medium agenda-card__title agenda-card__title--clickable"
        role="button"
        tabindex="0"
        @click="emit('edit', card.id)"
        @keydown.enter="emit('edit', card.id)"
      >{{ card.title }}</div>

      <div class="d-flex align-center ga-1 mt-1 flex-wrap">
        <v-chip
          v-if="card.status"
          size="x-small" variant="flat"
          :color="card.status.color"
          class="text-white"
        >
          {{ card.status.label }}
        </v-chip>

        <span v-if="card.location?.city" class="text-caption text-medium-emphasis">
          {{ card.location.city }}
        </span>

        <!--
          `card.subtitle` — "beside the title, on the card", which is what the
          host's own slot label promises. Plain text rather than chips: this
          row already carries the status chip, and a second chip style beside
          it reads as a second status.
        -->
        <span
          v-for="pair in subtitleValues"
          :key="pair.value.field"
          class="text-caption text-medium-emphasis"
          :style="pair.descriptor.colour ? { color: pair.descriptor.colour } : {}"
        >
          <v-icon v-if="pair.descriptor.icon" :icon="pair.descriptor.icon" size="12" class="mr-1" />
          {{ pair.value.text }}
        </span>
      </div>

      <!--
        The tenant's own fields — the "supplements" the MADCRM agenda study
        describes ("extra fields a vertical adds — surface areas, product
        strips…"), and the reason appointments was the first host.

        Only SLOTTED fields arrive here at all; one with no slot belongs on the
        form rather than on every card of the week. This block draws the
        `card.badges` half — `card.subtitle` is placed above, beside the status.
      -->
      <!-- Whose agenda this sits in. On a masked card it is most of what
           there is to say; on any card it is what a supervisor scans for. -->
      <div v-if="assigneeName" class="text-caption text-medium-emphasis mt-1 d-flex align-center ga-1">
        <v-icon icon="mdi-account-outline" size="12" />
        <span class="text-truncate">{{ assigneeName }}</span>
      </div>

      <div v-if="badgeValues.length" class="d-flex flex-wrap mt-1">
        <CustomFieldValue
          v-for="chip in badgeValues"
          :key="chip.value.field"
          :descriptor="chip.descriptor"
          :value="chip.value"
        />
      </div>
    </div>
  </v-card>
</template>

<style scoped>
.agenda-card {
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
}
.agenda-card__head { min-height: 22px; }
.agenda-card__title--clickable { cursor: pointer; }
.agenda-card__title--clickable:hover { text-decoration: underline; }
.agenda-card__check { min-width: 24px; }

.agenda-card__title-input :deep(input) { font-size: 0.875rem; padding-top: 2px; padding-bottom: 2px; min-height: 0; }

.agenda-card__title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.25;
  word-break: break-word;
}
</style>
