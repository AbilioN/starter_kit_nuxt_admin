<script setup lang="ts">
import CustomFieldValue from '~/components/CustomFields/CustomFieldValue.vue';
import { daysSince, formatMoney } from '~/utils/crm';
import type { DealRow } from '~/types/crm';
import type { CustomFieldDescriptor } from '~/types/custom-fields';

/**
 * One deal on the board. A colleague's deal keeps its place in the column —
 * whose it is and how long it has been there — and shows nothing else.
 */
const props = defineProps<{
  deal: DealRow;
  currency: string;
  descriptors: CustomFieldDescriptor[];
}>();

const { t, locale } = useI18n();

const days = computed(() => daysSince(props.deal.stage_changed_at));

const badges = computed(() => (props.deal.custom ?? [])
  .map(value => ({ value, descriptor: props.descriptors.find(f => f.field === value.field) }))
  .filter(pair => !!pair.descriptor && pair.value.text));
</script>

<template>
  <v-card
    :variant="props.deal.masked ? 'tonal' : 'outlined'"
    :to="props.deal.masked ? undefined : `/deals/${props.deal.id}`"
    class="deal-card mb-2"
    density="compact"
    data-testid="deal-card"
  >
    <v-card-text class="pa-3">
      <template v-if="props.deal.masked">
        <div class="text-body-2 text-medium-emphasis"><v-icon size="14" class="mr-1">mdi-lock-outline</v-icon>{{ t('crm.common.private') }}</div>
      </template>
      <template v-else>
        <div class="text-body-2 font-weight-medium">{{ props.deal.title }}</div>
        <div v-if="props.deal.contact && !Array.isArray(props.deal.contact)" class="text-caption text-medium-emphasis">{{ props.deal.contact.name }}</div>
        <div v-if="props.deal.value" class="text-body-2 mt-1">{{ formatMoney(props.deal.value, props.deal.currency ?? props.currency, locale) }}</div>
        <div v-if="badges.length" class="d-flex flex-wrap mt-1">
          <CustomFieldValue v-for="pair in badges" :key="pair.value.field" :descriptor="pair.descriptor!" :value="pair.value" />
        </div>
      </template>
      <div class="d-flex justify-space-between text-caption text-medium-emphasis mt-1">
        <span>{{ props.deal.assigned_to ?? t('crm.common.unassigned') }}</span>
        <span v-if="days !== null" :title="t('crm.deals.daysInStage')">{{ t('crm.deals.days', { n: days }, days) }}</span>
      </div>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.deal-card { cursor: grab; }
</style>
