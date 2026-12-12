<script setup lang="ts">
import { PROPOSAL_STATES, type ProposalState } from '~/types/proposals';
import { formatDate, formatMoney } from '~/utils/crm';
import { proposalStateColor } from '~/utils/proposals';

/**
 * Management > Proposals (root docs/32 §7.3): every proposal the reader can
 * read, newest first, filtered by state and searched by number, title or
 * contact. A proposal is made from its deal ("New proposal" on the deal).
 */
definePageMeta({ middleware: ['auth', 'permissions'] });

const { t, locale } = useI18n();
const router = useRouter();
const { rows, pagination, loading, error, state, q, page, load } = useProposalList();

const stateItems = computed(() => [
  { value: null, title: t('proposals.list.allStates') },
  ...PROPOSAL_STATES.map(s => ({ value: s, title: t(`proposals.states.${s}`) })),
]);

const search = ref('');
let timer: ReturnType<typeof setTimeout> | null = null;
watch(search, (next) => {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    q.value = (next ?? '').trim();
    page.value = 1;
    load();
  }, 350);
});

const setState = (next: ProposalState | null) => {
  state.value = next;
  page.value = 1;
  load();
};

const setPage = (next: number) => {
  page.value = next;
  load();
};

onMounted(load);
</script>

<template>
  <div>
    <div class="d-flex align-center flex-wrap ga-2 mb-4">
      <div>
        <h1 class="text-h4 font-weight-bold">{{ t('proposals.list.title') }}</h1>
        <p class="text-body-2 text-medium-emphasis mb-0">{{ t('proposals.list.subtitle') }}</p>
      </div>
    </div>

    <v-card elevation="0" border>
      <v-card-text class="d-flex flex-wrap ga-3">
        <v-text-field
          v-model="search"
          :placeholder="t('proposals.list.search')"
          prepend-inner-icon="mdi-magnify"
          variant="outlined"
          density="compact"
          hide-details
          clearable
          style="min-width: 240px; max-width: 360px"
          data-testid="proposals-search"
        />
        <v-select
          :model-value="state"
          :items="stateItems"
          :label="t('proposals.list.state')"
          variant="outlined"
          density="compact"
          hide-details
          style="max-width: 220px"
          data-testid="proposals-state"
          @update:model-value="setState"
        />
      </v-card-text>
      <v-progress-linear v-if="loading" indeterminate />
      <v-alert v-if="error" type="error" variant="tonal" class="mx-4 mb-4">{{ error }}</v-alert>
      <v-table density="comfortable" hover data-testid="proposals-table">
        <thead>
          <tr>
            <th>{{ t('proposals.list.number') }}</th>
            <th>{{ t('proposals.list.titleCol') }}</th>
            <th>{{ t('proposals.list.contact') }}</th>
            <th>{{ t('proposals.list.state') }}</th>
            <th>{{ t('proposals.list.validUntil') }}</th>
            <th class="text-right">{{ t('proposals.list.total') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in rows"
            :key="row.id"
            class="cursor-pointer"
            data-testid="proposal-row"
            :data-number="row.number"
            :data-state="row.state"
            @click="router.push(`/proposals/${row.id}`)"
          >
            <td class="font-weight-medium text-no-wrap">{{ row.number }}<span v-if="row.version > 1" class="text-medium-emphasis"> v{{ row.version }}</span></td>
            <td>
              {{ row.title || t('proposals.untitled') }}
              <div v-if="row.deal?.title" class="text-caption text-medium-emphasis">{{ row.deal.title }}</div>
            </td>
            <td>{{ row.contact?.name ?? '—' }}</td>
            <td><v-chip size="small" variant="tonal" :color="proposalStateColor(row.state)">{{ t(`proposals.states.${row.state}`) }}</v-chip></td>
            <td class="text-no-wrap">{{ row.valid_until ? formatDate(row.valid_until, locale) : '—' }}</td>
            <td class="text-right text-no-wrap">{{ formatMoney(row.total, row.currency, locale) }}</td>
          </tr>
          <tr v-if="!loading && !rows.length">
            <td colspan="6" class="text-center text-medium-emphasis py-6">{{ t('proposals.list.none') }}</td>
          </tr>
        </tbody>
      </v-table>
      <div v-if="pagination && pagination.last_page > 1" class="d-flex justify-center py-3">
        <v-pagination :model-value="pagination.current_page" :length="pagination.last_page" density="compact" total-visible="7" data-testid="proposals-pagination" @update:model-value="setPage" />
      </div>
    </v-card>
  </div>
</template>
