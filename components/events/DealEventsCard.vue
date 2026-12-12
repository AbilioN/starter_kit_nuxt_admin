<script setup lang="ts">
import EventBookingDialog from '~/components/events/EventBookingDialog.vue';
import { EventService } from '~/services/EventService';
import { crmErrorMessage, formatDate } from '~/utils/crm';
import { formatEventDates, stateColor } from '~/utils/events';
import type { EventDetail, EventRow } from '~/types/events';

/**
 * A deal's dates on spaces (root docs/28 §14): every booking made for it,
 * released ones included, and "Book a date" for whoever may change the deal.
 */
const props = defineProps<{ dealId: string; canBook: boolean }>();

const { t, locale } = useI18n();
const router = useRouter();
const service = new EventService();

const rows = ref<EventRow[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);
const booking = ref(false);

const load = async () => {
  loading.value = true;
  error.value = null;
  try {
    rows.value = await service.list({ deal_id: props.dealId, include_released: true });
  } catch (e) {
    error.value = crmErrorMessage(e);
  } finally {
    loading.value = false;
  }
};

const onBooked = (event: EventDetail) => router.push(`/events/${event.id}`);

onMounted(load);
watch(() => props.dealId, load);
</script>

<template>
  <v-card elevation="0" border class="mb-4" data-testid="deal-events">
    <v-card-title class="d-flex align-center text-subtitle-1">
      {{ t('events.deal.title') }}
      <v-spacer />
      <v-btn v-if="canBook" size="small" variant="tonal" prepend-icon="mdi-calendar-plus" data-testid="deal-book" @click="booking = true">{{ t('events.deal.book') }}</v-btn>
    </v-card-title>
    <v-progress-linear v-if="loading" indeterminate />
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mx-4 mb-2">{{ error }}</v-alert>
    <v-list density="compact">
      <v-list-item v-for="row in rows" :key="row.id" :to="`/events/${row.id}`" data-testid="deal-event">
        <v-list-item-title>{{ formatEventDates(row.starts_at, row.ends_at, locale) }} · {{ row.resource.name }}</v-list-item-title>
        <v-list-item-subtitle>
          <v-chip size="x-small" variant="tonal" :color="stateColor(row.state)">
            <template v-if="row.state === 'held' && row.hold_expires_at">{{ t('events.heldUntil', { date: formatDate(row.hold_expires_at, locale) }) }}</template>
            <template v-else>{{ t(`events.states.${row.state}`) }}</template>
          </v-chip>
          <span v-if="row.plan" class="ml-2">{{ t('events.list.seatedOf', { seated: row.plan.seated_count, guests: row.plan.guest_count }) }}</span>
        </v-list-item-subtitle>
      </v-list-item>
      <v-list-item v-if="!loading && !rows.length">
        <v-list-item-subtitle>{{ t('events.deal.none') }}</v-list-item-subtitle>
      </v-list-item>
    </v-list>
    <EventBookingDialog v-model="booking" :deal-id="dealId" @booked="onBooked" />
  </v-card>
</template>
