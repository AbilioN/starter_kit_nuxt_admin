<script setup lang="ts">
import { EventService } from '~/services/EventService';
import { formatMoney } from '~/utils/crm';
import { formatDay } from '~/utils/events';
import type { SeatSale } from '~/types/events';

/**
 * The seats a contact bought (root docs/28 §14), newest first. Hidden when
 * there are none; an event the reader may not see is named "Private".
 */
const props = defineProps<{ contactId: string }>();

const { t, locale } = useI18n();
const service = new EventService();
const sales = ref<SeatSale[]>([]);

const load = async () => {
  try {
    sales.value = await service.salesOfContact(props.contactId);
  } catch {
    // A reader without this list simply does not see the card.
    sales.value = [];
  }
};

const state = (sale: SeatSale) => {
  if (sale.cancelled_at) return { label: t('events.boxOffice.cancelled'), color: 'grey' };
  return sale.payment_state === 'paid'
    ? { label: t('events.boxOffice.paid'), color: 'success' }
    : { label: t('events.boxOffice.pending'), color: 'warning' };
};

onMounted(load);
watch(() => props.contactId, load);
</script>

<template>
  <v-card v-if="sales.length" elevation="0" border class="mb-4" data-testid="contact-seat-purchases">
    <v-card-title class="text-subtitle-1">{{ t('events.purchases.title') }}</v-card-title>
    <v-list density="compact">
      <v-list-item
        v-for="sale in sales"
        :key="sale.id"
        :to="sale.event ? `/events/${sale.event.id}` : undefined"
        :class="{ 'text-medium-emphasis': !!sale.cancelled_at }"
        data-testid="contact-seat-purchase"
      >
        <v-list-item-title>
          <template v-if="sale.event">{{ sale.event.title || t('events.untitled') }} · {{ formatDay(sale.event.starts_at.slice(0, 10), locale) }}</template>
          <template v-else><v-icon size="14" class="mr-1">mdi-lock-outline</v-icon>{{ t('crm.common.private') }}</template>
        </v-list-item-title>
        <v-list-item-subtitle>
          {{ sale.lines.map(l => l.seat_label).join(', ') }} · {{ formatMoney(sale.total, sale.currency, locale) }}
          <v-chip size="x-small" variant="tonal" class="ml-1" :color="state(sale).color">{{ state(sale).label }}</v-chip>
        </v-list-item-subtitle>
      </v-list-item>
    </v-list>
  </v-card>
</template>
