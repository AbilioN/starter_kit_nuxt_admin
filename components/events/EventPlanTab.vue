<script setup lang="ts">
import PlanEditor from '~/components/plans/PlanEditor.vue';
import PlanCanvas from '~/components/plans/PlanCanvas.vue';
import { PlanService, type PlanSaveResult } from '~/services/PlanService';
import type { EventStore } from '~/composables/useEvent';
import type { UnseatedGuest } from '~/services/EventService';
import { formatMoney } from '~/utils/crm';
import { seatIndex } from '~/utils/events';
import type { PlanDocument, PlanVersion, SpaceLayout } from '~/types/plans';
import type { EventDetail } from '~/types/events';

/**
 * An event's own floor plan (root docs/28 §14): a copy of a layout, changed
 * for this event alone. The room is drawn locked underneath, as in a layout.
 *
 * Two refusals only an event has: a drawing that removes a sold seat is
 * refused outright, and one that takes guests off their seats is sent again
 * only once the person has seen who loses theirs.
 */
const props = defineProps<{ store: EventStore; editable: boolean }>();

const { t, locale } = useI18n();
const { hasPermission } = usePermissions();
const catalogue = usePlanCatalogue();
const { detail } = props.store;

const plan = computed(() => detail.value!.plan!);
const structure = computed(() => detail.value!.structure?.document ?? null);

const asVersion = (d: EventDetail): PlanVersion => ({
  version: d.plan!.current_version,
  document: d.plan!.document,
  summary: d.plan!.summary,
  updated_by: d.plan!.updated_by,
});

/** Read by the editor once, when it mounts. */
const initial = computed(() => asVersion(detail.value!));

/* ── where it came from ──────────────────────────────────────────────── */

const sourceLayout = ref<SpaceLayout | null>(null);

onMounted(async () => {
  const layoutId = plan.value.source_layout_id;
  if (!layoutId) return;
  try {
    const resource = await new PlanService().getResource(detail.value!.resource.id);
    sourceLayout.value = resource.layouts.find(l => l.id === layoutId) ?? null;
  } catch {
    // Naming the layout is a courtesy: a reader without the spaces screens still has the plan.
  }
});

/* ── save ─────────────────────────────────────────────────────────────── */

const unseated = ref<UnseatedGuest[] | null>(null);
let answer: ((yes: boolean) => void) | null = null;

const askUnseat = (guests: UnseatedGuest[]) => new Promise<boolean>((resolve) => {
  unseated.value = guests;
  answer = resolve;
});

const decide = (yes: boolean) => {
  answer?.(yes);
  answer = null;
  unseated.value = null;
};

/** Labels of the saved plan: a seat the new drawing removes is still named by the old one. */
const savedSeats = computed(() => seatIndex(plan.value.document));
const labelOf = (seatId: string) => savedSeats.value.seats.get(seatId)?.label ?? seatId;

const save = async (doc: PlanDocument, baseVersion: number): Promise<PlanSaveResult> => {
  const service = props.store.service;
  const eventId = detail.value!.id;
  const structureVersion = detail.value!.structure?.version ?? plan.value.structure_version;

  let result = await service.savePlan(eventId, baseVersion, doc, structureVersion);
  if (!result.ok && result.kind === 'unseat') {
    if (!(await askUnseat(result.guests))) {
      return { ok: false, errors: {}, message: t('events.plan.unseatKept') };
    }
    result = await service.savePlan(eventId, baseVersion, doc, structureVersion, true);
  }

  if (result.ok) {
    detail.value = result.detail;
    return { ok: true, version: asVersion(result.detail) };
  }

  switch (result.kind) {
    case 'version':
      return { ok: false, conflict: result.conflict, message: result.message };
    case 'sold':
      return { ok: false, errors: {}, message: t('events.plan.soldSeat', { seats: result.seats.map(labelOf).join(', ') }) };
    case 'unseat':
      return { ok: false, errors: {}, message: result.message };
    default:
      return { ok: false, errors: result.errors, message: result.message };
  }
};

const reload = async (): Promise<PlanVersion> => {
  await props.store.load(detail.value!.id);
  return asVersion(detail.value!);
};

/* ── bill of extras ───────────────────────────────────────────────────── */

const extras = computed(() => plan.value.summary?.extras ?? []);
const money = (value: string | number) => formatMoney(value, plan.value.currency, locale.value);
const extraLabel = (type: string, fallback: string) => catalogue.labelOf(catalogue.byKey.value.get(type)) || fallback;
</script>

<template>
  <div>
    <v-alert v-if="plan.stale" type="warning" variant="tonal" density="compact" class="mb-2" data-testid="event-plan-stale">
      {{ t('events.plan.stale') }}
    </v-alert>
    <div v-if="plan.source_layout_id" class="text-body-2 text-medium-emphasis mb-2" data-testid="event-plan-source">
      <v-icon size="16">mdi-content-copy</v-icon>
      <template v-if="sourceLayout">
        {{ t('events.plan.copiedFrom') }}
        <NuxtLink v-if="hasPermission('resource-read')" :to="`/settings/spaces/layouts/${sourceLayout.id}`">{{ sourceLayout.name }}</NuxtLink>
        <span v-else>{{ sourceLayout.name }}</span>
        · {{ t('events.plan.layoutVersion', { n: plan.source_layout_version ?? 0 }) }}
      </template>
      <template v-else>{{ t('events.plan.copiedFromLayout', { n: plan.source_layout_version ?? 0 }) }}</template>
    </div>

    <v-row>
      <v-col cols="12" :lg="extras.length ? 9 : 12">
        <v-card elevation="0" border class="event-plan__card">
          <PlanEditor
            v-if="editable"
            mode="event"
            :title="detail!.title ?? detail!.resource.name ?? 'plan'"
            :initial="initial"
            :base="structure"
            :save="save"
            :reload="reload"
          />
          <PlanCanvas
            v-else
            :document="plan.document"
            :base="structure"
            :chair-colors="catalogue.chairColors.value"
            controls
          />
        </v-card>
      </v-col>
      <v-col v-if="extras.length" cols="12" lg="3">
        <v-card elevation="0" border data-testid="event-extras">
          <v-card-title class="text-subtitle-1">{{ t('events.plan.extrasTitle') }}</v-card-title>
          <v-table density="compact">
            <thead>
              <tr>
                <th>{{ t('events.plan.item') }}</th>
                <th class="text-right">{{ t('events.plan.count') }}</th>
                <th class="text-right">{{ t('events.plan.unitPrice') }}</th>
                <th class="text-right">{{ t('events.plan.total') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="line in extras" :key="line.type">
                <td>{{ extraLabel(line.type, line.label) }}</td>
                <td class="text-right">{{ line.count }}</td>
                <td class="text-right text-no-wrap">{{ money(line.unit_price) }}</td>
                <td class="text-right text-no-wrap">{{ money(line.total) }}</td>
              </tr>
              <tr class="font-weight-medium">
                <td colspan="3">{{ t('events.plan.extrasTotal') }}</td>
                <td class="text-right text-no-wrap" data-testid="event-extras-total">{{ money(plan.extras_total) }}</td>
              </tr>
            </tbody>
          </v-table>
          <v-card-text class="text-caption text-medium-emphasis pt-1">{{ t('events.plan.extrasHint') }}</v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog :model-value="!!unseated" max-width="480" persistent>
      <v-card data-testid="unseat-dialog">
        <v-card-title>{{ t('events.plan.unseatTitle') }}</v-card-title>
        <v-card-text>
          <p class="mb-2">{{ t('events.plan.unseatBody', unseated?.length ?? 0) }}</p>
          <v-list density="compact" class="py-0">
            <v-list-item v-for="guest in unseated ?? []" :key="guest.guest_id" prepend-icon="mdi-account-outline">
              <v-list-item-title>{{ guest.name ?? '—' }}</v-list-item-title>
              <v-list-item-subtitle>{{ t('events.seating.seatLabel', { seat: labelOf(guest.seat_id) }) }}</v-list-item-subtitle>
            </v-list-item>
          </v-list>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" data-testid="unseat-cancel" @click="decide(false)">{{ t('events.plan.unseatKeep') }}</v-btn>
          <v-btn color="warning" variant="flat" data-testid="unseat-confirm" @click="decide(true)">{{ t('events.plan.unseatConfirm') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.event-plan__card {
  height: calc(100vh - 260px);
  min-height: 560px;
  overflow: hidden;
}
</style>
