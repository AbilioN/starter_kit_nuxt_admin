<script setup lang="ts">
import EventBookingDialog from '~/components/events/EventBookingDialog.vue';
import { PlanService } from '~/services/PlanService';
import { formatDate } from '~/utils/crm';
import { formatEventDates, monthRange, shiftMonth, stateColor, toYmd } from '~/utils/events';
import type { EventDetail, EventRow } from '~/types/events';
import type { Resource } from '~/types/plans';

/**
 * The events calendar (root docs/28 §14): every booking of a month, for a
 * deal or for the tenant's own event. A booking the reader may not see is
 * listed all the same — its date is taken — as "Private", with no link.
 */
definePageMeta({ middleware: ['auth'] });

const { t, locale } = useI18n();
const router = useRouter();
const { hasPermission } = usePermissions();
const { rows, loading, error, load } = useEvents();

const canCreate = computed(() => hasPermission('event-manage'));

const month = ref(toYmd(new Date()).slice(0, 7));
const resourceId = ref<string | null>(null);
const includeReleased = ref(false);

const resources = ref<Resource[]>([]);
const resourceItems = computed(() => [
  { value: null, title: t('events.list.allSpaces') },
  ...resources.value.map(r => ({ value: r.id, title: r.name })),
]);

const monthLabel = computed(() => {
  const [y, m] = month.value.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale.value, { month: 'long', year: 'numeric' });
});

const refresh = () => load({ ...monthRange(month.value), resource_id: resourceId.value, include_released: includeReleased.value });

watch([month, resourceId, includeReleased], refresh);

const booking = ref(false);
const onBooked = (event: EventDetail) => router.push(`/events/${event.id}`);

const counts = (row: EventRow): string => {
  if (!row.plan) return '';
  const guests = t('events.list.seatedOf', { seated: row.plan.seated_count, guests: row.plan.guest_count });
  return row.plan.sells_seats ? `${guests} · ${t('events.list.sold', { n: row.plan.sold_count })}` : guests;
};

onMounted(async () => {
  refresh();
  // Only for the filter: someone who may read events without reading spaces still gets the list.
  try {
    resources.value = await new PlanService().listResources(false);
  } catch {
    resources.value = [];
  }
});
</script>

<template>
  <div class="pb-16">
    <div class="d-flex align-center flex-wrap ga-2 mb-4">
      <h1 class="text-h4 font-weight-bold">{{ t('events.list.title') }}</h1>
      <v-spacer />
      <v-btn v-if="canCreate" color="primary" prepend-icon="mdi-plus" data-testid="events-new" @click="booking = true">{{ t('events.list.new') }}</v-btn>
    </div>

    <v-card elevation="0" border class="mb-4">
      <v-card-text class="d-flex align-center flex-wrap ga-3">
        <div class="d-flex align-center">
          <v-btn icon="mdi-chevron-left" variant="text" size="small" :title="t('events.list.previous')" data-testid="events-prev" @click="month = shiftMonth(month, -1)" />
          <div class="text-subtitle-1 font-weight-medium month-label" data-testid="events-month">{{ monthLabel }}</div>
          <v-btn icon="mdi-chevron-right" variant="text" size="small" :title="t('events.list.next')" data-testid="events-next" @click="month = shiftMonth(month, 1)" />
          <v-btn variant="text" size="small" @click="month = toYmd(new Date()).slice(0, 7)">{{ t('events.list.today') }}</v-btn>
        </div>
        <v-select
          v-if="resources.length"
          v-model="resourceId"
          :items="resourceItems"
          :label="t('events.fields.space')"
          variant="outlined"
          density="compact"
          hide-details
          style="max-width: 260px"
          data-testid="events-resource"
        />
        <v-switch v-model="includeReleased" :label="t('events.list.includeReleased')" color="primary" density="compact" hide-details data-testid="events-released" />
      </v-card-text>
    </v-card>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ error }}</v-alert>

    <v-card elevation="0" border>
      <v-progress-linear v-if="loading" indeterminate />
      <v-table density="comfortable" data-testid="events-table">
        <thead>
          <tr>
            <th>{{ t('events.fields.dates') }}</th>
            <th>{{ t('events.fields.space') }}</th>
            <th>{{ t('events.fields.title') }}</th>
            <th>{{ t('events.fields.deal') }}</th>
            <th>{{ t('events.fields.state') }}</th>
            <th class="text-right">{{ t('events.fields.guests') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id" :data-testid="`event-row-${row.id}`" :class="{ 'text-medium-emphasis': row.masked || row.state === 'released' }">
            <td class="text-no-wrap">{{ formatEventDates(row.starts_at, row.ends_at, locale) }}</td>
            <td>{{ row.resource.name }}</td>
            <td>
              <v-chip v-if="row.masked" size="small" variant="tonal" prepend-icon="mdi-lock-outline">{{ t('crm.common.private') }}</v-chip>
              <NuxtLink v-else :to="`/events/${row.id}`" class="font-weight-medium">{{ row.title || t('events.untitled') }}</NuxtLink>
            </td>
            <td>
              <NuxtLink v-if="row.deal" :to="`/deals/${row.deal.id}`">{{ row.deal.title }}</NuxtLink>
              <span v-else-if="row.own_event" class="text-medium-emphasis">{{ t('events.ownEvent') }}</span>
            </td>
            <td>
              <v-chip size="small" variant="tonal" :color="stateColor(row.state)" :data-state="row.state" data-testid="event-state">
                <template v-if="row.state === 'held' && row.hold_expires_at">{{ t('events.heldUntil', { date: formatDate(row.hold_expires_at, locale) }) }}</template>
                <template v-else>{{ t(`events.states.${row.state}`) }}</template>
              </v-chip>
            </td>
            <td class="text-right text-no-wrap text-body-2">{{ counts(row) }}</td>
          </tr>
          <tr v-if="!loading && !rows.length">
            <td colspan="6" class="text-center text-medium-emphasis py-6">{{ t('events.list.none') }}</td>
          </tr>
        </tbody>
      </v-table>
    </v-card>

    <EventBookingDialog v-model="booking" @booked="onBooked" />
  </div>
</template>

<style scoped>
.month-label {
  min-width: 150px;
  text-align: center;
  text-transform: capitalize;
}
</style>
