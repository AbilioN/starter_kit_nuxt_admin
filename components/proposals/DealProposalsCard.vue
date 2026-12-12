<script setup lang="ts">
import { ProposalService } from '~/services/ProposalService';
import type { ProposalRow } from '~/types/proposals';
import { crmErrorMessage, formatDate, formatMoney } from '~/utils/crm';
import { proposalStateColor } from '~/utils/proposals';

/**
 * A deal's proposals (root docs/32 §7.1): number and version, state, total
 * and validity, newest first, and "New proposal" for whoever may change the
 * deal and holds `proposal-manage`. Names used by the help corpus:
 * "Proposals", "New proposal".
 */
const props = defineProps<{ dealId: string; dealTitle: string | null; canCreate: boolean }>();

const { t, locale } = useI18n();
const router = useRouter();
const service = new ProposalService();

const rows = ref<ProposalRow[]>([]);
const loading = ref(false);
const creating = ref(false);
const error = ref<string | null>(null);

const load = async () => {
  loading.value = true;
  error.value = null;
  try {
    rows.value = await service.ofDeal(props.dealId);
  } catch (e) {
    error.value = crmErrorMessage(e);
  } finally {
    loading.value = false;
  }
};

/** A draft with the organisation's defaults (terms, payment terms, validity), then its editor. */
const create = async () => {
  creating.value = true;
  error.value = null;
  try {
    const proposal = await service.create(props.dealId, props.dealTitle ? { title: props.dealTitle } : {});
    await router.push(`/proposals/${proposal.id}`);
  } catch (e) {
    error.value = crmErrorMessage(e);
  } finally {
    creating.value = false;
  }
};

onMounted(load);
watch(() => props.dealId, load);
</script>

<template>
  <v-card elevation="0" border class="mb-4" data-testid="deal-proposals">
    <v-card-title class="d-flex align-center text-subtitle-1">
      {{ t('proposals.deal.title') }}
      <v-spacer />
      <v-btn v-if="canCreate" size="small" variant="tonal" prepend-icon="mdi-file-document-plus-outline" :loading="creating" data-testid="proposal-new" @click="create">{{ t('proposals.deal.new') }}</v-btn>
    </v-card-title>
    <v-progress-linear v-if="loading" indeterminate />
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mx-4 mb-2">{{ error }}</v-alert>
    <v-list density="compact">
      <v-list-item
        v-for="row in rows"
        :key="row.id"
        :to="`/proposals/${row.id}`"
        data-testid="deal-proposal"
        :data-number="row.number"
        :data-state="row.state"
      >
        <v-list-item-title class="d-flex align-center flex-wrap ga-2">
          <span class="font-weight-medium">{{ row.number }}</span>
          <span v-if="row.version > 1" class="text-medium-emphasis">v{{ row.version }}</span>
          <v-chip size="x-small" variant="tonal" :color="proposalStateColor(row.state)">{{ t(`proposals.states.${row.state}`) }}</v-chip>
          <v-spacer />
          <span class="font-weight-medium">{{ formatMoney(row.total, row.currency, locale) }}</span>
        </v-list-item-title>
        <v-list-item-subtitle>
          {{ row.title || t('proposals.untitled') }}
          <template v-if="row.valid_until"> · {{ t('proposals.validUntil', { date: formatDate(row.valid_until, locale) }) }}</template>
        </v-list-item-subtitle>
      </v-list-item>
      <v-list-item v-if="!loading && !rows.length">
        <v-list-item-subtitle>{{ t('proposals.deal.none') }}</v-list-item-subtitle>
      </v-list-item>
    </v-list>
  </v-card>
</template>
