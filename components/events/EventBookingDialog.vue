<script setup lang="ts">
import { PlanService } from '~/services/PlanService';
import { crmErrorMessage } from '~/utils/crm';
import type { EventDetail, EventDraft } from '~/types/events';
import type { Resource, SpaceLayout } from '~/types/plans';

/**
 * Books a date on a space (root docs/28 §3, §14): for a deal ("Book a date"
 * on the deal page) or for the tenant's own event ("New event"). The space,
 * the days and, for a space, the layout its plan starts from.
 *
 * A date taken by someone else is refused by the server with the dates only
 * (never whose deal took them): the message is shown as it comes.
 */
const props = defineProps<{
  modelValue: boolean;
  /** Booking for this deal; null books the tenant's own event. */
  dealId?: string | null;
}>();

const emit = defineEmits<{
  'update:modelValue': [open: boolean];
  booked: [event: EventDetail];
}>();

const { t } = useI18n();
const plans = new PlanService();
const { create, saving, error } = useEvents();

const forDeal = computed(() => !!props.dealId);

const resources = ref<Resource[]>([]);
const layouts = ref<SpaceLayout[]>([]);
const loadError = ref<string | null>(null);

const resourceId = ref<string | null>(null);
const title = ref('');
const date = ref('');
const days = ref<number | string>(1);
const layoutId = ref<string | null>(null);
const state = ref<'held' | 'confirmed'>('held');
const holdDays = ref<number | string>(7);
const sellsSeats = ref(false);

const resource = computed(() => resources.value.find(r => r.id === resourceId.value) ?? null);
const isSpace = computed(() => resource.value?.kind === 'space');

const resourceItems = computed(() => resources.value.map(r => ({ value: r.id, title: r.name })));
const layoutItems = computed(() => [
  { value: null, title: t('events.booking.noLayout') },
  ...layouts.value.filter(l => l.is_active).map(l => ({ value: l.id, title: `${l.name} · ${t('events.booking.seats', { n: l.capacity_seated })}` })),
]);

watch(() => props.modelValue, async (open) => {
  if (!open) return;
  error.value = null;
  loadError.value = null;
  resourceId.value = null;
  title.value = '';
  date.value = '';
  days.value = 1;
  layoutId.value = null;
  state.value = 'held';
  holdDays.value = 7;
  sellsSeats.value = false;
  layouts.value = [];
  try {
    resources.value = (await plans.listResources(false)).filter(r => r.is_active);
  } catch (e) {
    loadError.value = crmErrorMessage(e);
  }
}, { immediate: true });

watch(resourceId, async (id) => {
  layoutId.value = null;
  layouts.value = [];
  if (!id) return;
  holdDays.value = resource.value?.default_hold_days || 7;
  if (!isSpace.value) return;
  try {
    layouts.value = (await plans.getResource(id)).layouts;
  } catch (e) {
    loadError.value = crmErrorMessage(e);
  }
});

const asInt = (v: number | string, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const canSave = computed(() => !!resourceId.value && /^\d{4}-\d{2}-\d{2}$/.test(date.value) && (forDeal.value || !!title.value.trim()));

const submit = async () => {
  if (!canSave.value || saving.value) return;
  const held = forDeal.value || state.value === 'held';
  const draft: EventDraft = {
    resource_id: resourceId.value!,
    date: date.value,
    days: asInt(days.value, 1),
    state: held ? 'held' : 'confirmed',
    ...(held ? { hold_days: asInt(holdDays.value, 7) } : {}),
    ...(isSpace.value && layoutId.value ? { layout_id: layoutId.value } : {}),
    ...(forDeal.value ? { deal_id: props.dealId } : { title: title.value.trim(), sells_seats: isSpace.value && sellsSeats.value }),
  };
  const event = await create(draft);
  if (event) {
    emit('update:modelValue', false);
    emit('booked', event);
  }
};
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="560" @update:model-value="emit('update:modelValue', $event)">
    <v-card data-testid="booking-form">
      <v-card-title>{{ forDeal ? t('events.booking.titleDeal') : t('events.booking.titleOwn') }}</v-card-title>
      <v-card-text>
        <v-alert v-if="loadError" type="error" variant="tonal" density="compact" class="mb-3">{{ loadError }}</v-alert>
        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3" data-testid="booking-error">{{ error }}</v-alert>

        <v-text-field
          v-if="!forDeal"
          v-model="title"
          :label="t('events.fields.title') + ' *'"
          variant="outlined"
          density="compact"
          maxlength="160"
          data-testid="booking-title"
        />
        <v-select
          v-model="resourceId"
          :items="resourceItems"
          :label="t('events.fields.space') + ' *'"
          :no-data-text="t('events.booking.noSpaces')"
          variant="outlined"
          density="compact"
          data-testid="booking-resource"
        />
        <v-row dense>
          <v-col cols="7">
            <v-text-field v-model="date" type="date" :label="t('events.fields.date') + ' *'" variant="outlined" density="compact" data-testid="booking-date" />
          </v-col>
          <v-col cols="5">
            <v-text-field v-model="days" type="number" min="1" max="60" :label="t('events.fields.days')" variant="outlined" density="compact" data-testid="booking-days" />
          </v-col>
        </v-row>
        <v-select
          v-if="isSpace"
          v-model="layoutId"
          :items="layoutItems"
          :label="t('events.fields.layout')"
          :hint="t('events.booking.layoutHint')"
          persistent-hint
          variant="outlined"
          density="compact"
          class="mb-3"
          data-testid="booking-layout"
        />

        <v-btn-toggle v-if="!forDeal" v-model="state" mandatory density="compact" variant="outlined" divided class="mb-3">
          <v-btn value="held" size="small" data-testid="booking-state-held">{{ t('events.states.held') }}</v-btn>
          <v-btn value="confirmed" size="small" data-testid="booking-state-confirmed">{{ t('events.states.confirmed') }}</v-btn>
        </v-btn-toggle>
        <v-text-field
          v-if="forDeal || state === 'held'"
          v-model="holdDays"
          type="number"
          min="1"
          max="365"
          :label="t('events.fields.holdDays')"
          :hint="t('events.booking.holdHint')"
          persistent-hint
          variant="outlined"
          density="compact"
          data-testid="booking-hold-days"
        />
        <v-switch
          v-if="!forDeal && isSpace"
          v-model="sellsSeats"
          :label="t('events.fields.sellsSeats')"
          color="primary"
          density="compact"
          hide-details
          class="mt-2"
          data-testid="booking-sells-seats"
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="emit('update:modelValue', false)">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :disabled="!canSave" :loading="saving" data-testid="booking-save" @click="submit">
          {{ forDeal ? t('events.booking.book') : t('events.booking.create') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
