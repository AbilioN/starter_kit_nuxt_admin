<script setup lang="ts">
import type { MoneyTotal, SalesPeriodPreset, SalesQuery } from '~/types/sales';
import { formatMoney } from '~/utils/crm';

/**
 * The sales dashboard (root docs/34 §2): where inquiries come from, how
 * deals convert stage by stage, the value in the pipeline, and the spaces'
 * months ahead. Over the deals this reader can read; the filters live in
 * the URL. Every number is the server's.
 */
definePageMeta({ middleware: ['auth', 'permissions'] });

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const { data, loading, error, load } = useSalesDashboard();
const crm = useCrmLookups();

/* ── chart colours (validated, dataviz palette slots 1 and 2 on #ffffff) ── */
// Inquiries are slot 1 and wins slot 2 everywhere on this page, so a colour
// always means the same thing. Slot 2 is under 3:1 on white: the months
// carry a table view, and the tables above are the numbers themselves.
const INQUIRIES = '#257de0';
const WON = '#f47230';
const INK_SECONDARY = '#666666';
const GRID = '#e7e7e7';
const AXIS = '#c2c2c2';

/* ── the filters, in the URL ───────────────────────────────────────────── */

const PRESETS: SalesPeriodPreset[] = ['last12', 'year', 'last90', 'custom'];
const one = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

const query = computed<SalesQuery>(() => {
  const period = one(route.query.period);
  return {
    period: PRESETS.includes(period as SalesPeriodPreset) ? (period as SalesPeriodPreset) : 'last12',
    from: one(route.query.from),
    to: one(route.query.to),
    pipeline: one(route.query.pipeline),
    person: one(route.query.person),
    group: one(route.query.group) ?? 'source',
  };
});

const setQuery = (patch: Partial<Record<keyof SalesQuery, string | null>>) => {
  const next: Record<string, string> = {};
  const merged = { ...query.value, ...patch };
  for (const [key, value] of Object.entries(merged)) {
    if (value === null || value === '') continue;
    if (key === 'period' && value === 'last12') continue;
    if (key === 'group' && value === 'source') continue;
    if ((key === 'from' || key === 'to') && merged.period !== 'custom') continue;
    next[key] = String(value);
  }
  router.replace({ query: next });
};

const customFrom = ref<string>('');
const customTo = ref<string>('');
watch(() => [query.value.from, query.value.to], ([from, to]) => {
  customFrom.value = from ?? data.value?.period.from ?? '';
  customTo.value = to ?? data.value?.period.to ?? '';
}, { immediate: true });

const onPreset = (preset: SalesPeriodPreset) => {
  if (preset === 'custom') {
    setQuery({ period: 'custom', from: data.value?.period.from ?? null, to: data.value?.period.to ?? null });
  } else {
    setQuery({ period: preset, from: null, to: null });
  }
};
const applyCustom = () => {
  if (customFrom.value && customTo.value) setQuery({ period: 'custom', from: customFrom.value, to: customTo.value });
};

watch(query, (q) => load(q), { immediate: true, deep: true });
onMounted(() => crm.load());

const pipelineItems = computed(() => [
  ...(crm.lookups.value?.pipelines ?? []).filter(p => p.is_active).map(p => ({ title: p.name, value: p.id })),
  { title: t('sales.filters.allPipelines'), value: 'all' },
]);
const pipelineValue = computed(() => query.value.pipeline ?? data.value?.pipeline?.id ?? (data.value ? 'all' : null));

const personItems = computed(() => [
  { title: t('sales.filters.everyone'), value: '' },
  ...(data.value?.people ?? []).map(p => ({ title: p.name, value: p.id })),
]);
const periodItems = computed(() => PRESETS.map(p => ({ title: t(`sales.filters.presets.${p}`), value: p })));

/* ── formatting ─────────────────────────────────────────────────────────── */

const percent = (v: number | null) =>
  v === null ? '—' : new Intl.NumberFormat(locale.value, { style: 'percent', maximumFractionDigits: 0 }).format(v);
const count = (n: number) => new Intl.NumberFormat(locale.value).format(n);
const moneyList = (totals: MoneyTotal[] | null | undefined) =>
  totals && totals.length ? totals.map(m => formatMoney(m.value, m.currency, locale.value)).join(' · ') : '—';
/** The value in the tenant's currency, for a chart that can show one. */
const main = (totals: MoneyTotal[]) => Number(totals.find(m => m.currency === data.value?.currency)?.value ?? 0);
const monthLabel = (ym: string, style: 'short' | 'long' = 'short') => {
  const [y, m] = ym.split('-').map(Number);
  return new Intl.DateTimeFormat(locale.value, { month: style, year: style === 'long' ? 'numeric' : '2-digit', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, 1)));
};
const dayLabel = (d: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

const scopeLine = computed(() => {
  if (!data.value) return '';
  if (data.value.scope === 'person') {
    const name = data.value.people?.find(p => p.id === query.value.person)?.name ?? '';
    return t('sales.scope.person', { name });
  }
  return t(`sales.scope.${data.value.scope}`);
});

const sourceLabel = (row: { key: string | null; label: string | null }) => {
  if (row.key === null) return query.value.group === 'form' ? t('sales.sources.notFromForm') : t('sales.sources.notSet');
  if (row.label) return row.label;
  return query.value.group === 'source' ? t(`crm.contacts.sources.${row.key}`) : row.key;
};
const groupItems = computed(() => (data.value?.sources.options ?? []).map(o => ({
  title: o.key === 'source' ? t('sales.sources.bySource') : o.key === 'form' ? t('sales.sources.byForm') : (o.label ?? o.key),
  value: o.key,
})));
const maxInquiries = computed(() => Math.max(1, ...(data.value?.sources.rows ?? []).map(r => r.inquiries)));
const maxReached = computed(() => Math.max(1, ...(data.value?.funnel?.stages ?? []).map(s => s.reached)));

/* ── the months: two charts, one axis each, and their table ─────────────── */

const showMonthTable = ref(false);
const categories = computed(() => (data.value?.months ?? []).map(m => monthLabel(m.month)));
/**
 * Columns stay thin (at most ~22px each) however few months there are:
 * ApexCharts takes a share of each month's slot, so the share is worked out
 * from a typical plot width.
 */
const columnWidth = (barsPerMonth: number) => {
  const slot = 480 / Math.max(1, categories.value.length);
  return `${Math.max(10, Math.min(60, Math.round(((barsPerMonth * 22) / slot) * 100)))}%`;
};
const baseChart = (id: string, barsPerMonth: number) => ({
  chart: { id, toolbar: { show: false }, zoom: { enabled: false }, fontFamily: 'inherit', animations: { enabled: false } },
  dataLabels: { enabled: false },
  grid: { borderColor: GRID, strokeDashArray: 0, padding: { left: 8, right: 8 } },
  xaxis: {
    categories: categories.value,
    axisBorder: { color: AXIS },
    axisTicks: { show: false },
    labels: { style: { colors: INK_SECONDARY } },
  },
  plotOptions: { bar: { columnWidth: columnWidth(barsPerMonth), borderRadius: 4, borderRadiusApplication: 'end' } },
  // The 2px surface gap between neighbouring columns.
  stroke: { show: true, width: 2, colors: ['#ffffff'] },
  states: { hover: { filter: { type: 'lighten', value: 0.08 } } },
});

const countsOptions = computed(() => ({
  ...baseChart('sales-counts', 2),
  colors: [INQUIRIES, WON],
  yaxis: { min: 0, forceNiceScale: true, labels: { style: { colors: INK_SECONDARY }, formatter: (v: number) => count(Math.round(v)) } },
  legend: { position: 'top', horizontalAlign: 'left', labels: { colors: INK_SECONDARY }, markers: { shape: 'square', size: 6 } },
  tooltip: { shared: true, intersect: false, y: { formatter: (v: number) => count(v) } },
}));
const countsSeries = computed(() => [
  { name: t('sales.months.inquiries'), data: (data.value?.months ?? []).map(m => m.inquiries) },
  { name: t('sales.months.won'), data: (data.value?.months ?? []).map(m => m.won) },
]);

const valueOptions = computed(() => ({
  ...baseChart('sales-value', 1),
  colors: [WON],
  yaxis: {
    min: 0,
    forceNiceScale: true,
    labels: {
      style: { colors: INK_SECONDARY },
      formatter: (v: number) => new Intl.NumberFormat(locale.value, { notation: 'compact', maximumFractionDigits: 1 }).format(v),
    },
  },
  legend: { show: false },
  tooltip: { y: { formatter: (v: number) => formatMoney(v, data.value?.currency ?? 'EUR', locale.value) } },
}));
const valueSeries = computed(() => [
  { name: t('sales.months.value', { currency: data.value?.currency ?? '' }), data: (data.value?.months ?? []).map(m => main(m.won_totals)) },
]);
const otherCurrencies = computed(() => {
  const set = new Set<string>();
  for (const m of data.value?.months ?? []) for (const total of m.won_totals) if (total.currency !== data.value?.currency) set.add(total.currency);
  return [...set];
});
</script>

<template>
  <div>
    <div class="d-flex flex-wrap align-end justify-space-between ga-2 mb-4">
      <div>
        <h1 class="text-h4 font-weight-bold">{{ t('sales.title') }}</h1>
        <p class="text-body-2 text-medium-emphasis mb-0" data-testid="sales-scope" :data-scope="data?.scope">
          {{ scopeLine }}<template v-if="data"> · {{ dayLabel(data.period.from) }} – {{ dayLabel(data.period.to) }}</template>
        </p>
      </div>
    </div>

    <!-- Filters: one row above everything they change -->
    <div class="d-flex flex-wrap align-center ga-3 mb-4" data-testid="sales-filters">
      <v-select
        :model-value="query.period"
        :items="periodItems"
        :label="t('sales.filters.period')"
        variant="outlined"
        density="compact"
        hide-details
        style="max-width: 200px"
        data-testid="sales-period"
        @update:model-value="onPreset"
      />
      <template v-if="query.period === 'custom'">
        <v-text-field v-model="customFrom" type="date" :label="t('sales.filters.from')" variant="outlined" density="compact" hide-details style="max-width: 170px" data-testid="sales-from" @change="applyCustom" />
        <v-text-field v-model="customTo" type="date" :label="t('sales.filters.to')" variant="outlined" density="compact" hide-details style="max-width: 170px" data-testid="sales-to" @change="applyCustom" />
      </template>
      <v-select
        :model-value="pipelineValue"
        :items="pipelineItems"
        :label="t('sales.filters.pipeline')"
        variant="outlined"
        density="compact"
        hide-details
        style="max-width: 240px"
        data-testid="sales-pipeline"
        @update:model-value="(v: string) => setQuery({ pipeline: v })"
      />
      <v-select
        v-if="data?.people"
        :model-value="query.person ?? ''"
        :items="personItems"
        :label="t('sales.filters.person')"
        variant="outlined"
        density="compact"
        hide-details
        style="max-width: 240px"
        data-testid="sales-person"
        @update:model-value="(v: string) => setQuery({ person: v || null })"
      />
      <v-progress-circular v-if="loading" indeterminate size="20" width="2" color="primary" />
    </div>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" data-testid="sales-error">{{ error }}</v-alert>

    <template v-if="data">
      <!-- Headline figures -->
      <v-row dense class="mb-2" data-testid="sales-headline">
        <v-col cols="12" sm="6" md>
          <v-card elevation="0" border class="pa-4 h-100" data-testid="tile-inquiries">
            <div class="text-body-2 text-medium-emphasis">{{ t('sales.tiles.inquiries') }}</div>
            <div class="text-h4 font-weight-semibold" data-testid="tile-value">{{ count(data.headline.inquiries) }}</div>
          </v-card>
        </v-col>
        <v-col cols="12" sm="6" md>
          <v-card elevation="0" border class="pa-4 h-100" data-testid="tile-won">
            <div class="text-body-2 text-medium-emphasis">{{ t('sales.tiles.won') }}</div>
            <div class="text-h4 font-weight-semibold" data-testid="tile-value">{{ count(data.headline.won.count) }}</div>
            <div class="text-caption text-medium-emphasis" data-testid="tile-money">{{ moneyList(data.headline.won.totals) }}</div>
          </v-card>
        </v-col>
        <v-col cols="12" sm="6" md>
          <v-card elevation="0" border class="pa-4 h-100" data-testid="tile-win-rate">
            <div class="text-body-2 text-medium-emphasis">{{ t('sales.tiles.winRate') }}</div>
            <div class="text-h4 font-weight-semibold" data-testid="tile-value">{{ percent(data.headline.win_rate) }}</div>
            <div class="text-caption text-medium-emphasis">{{ t('sales.tiles.closed', { won: count(data.headline.won.count), lost: count(data.headline.lost) }) }}</div>
          </v-card>
        </v-col>
        <v-col cols="12" sm="6" md>
          <v-card elevation="0" border class="pa-4 h-100" data-testid="tile-open">
            <div class="text-body-2 text-medium-emphasis">{{ t('sales.tiles.open') }}</div>
            <div class="text-h4 font-weight-semibold" data-testid="tile-value">{{ count(data.headline.open.count) }}</div>
            <div class="text-caption text-medium-emphasis" data-testid="tile-money">{{ moneyList(data.headline.open.totals) }} · {{ t('sales.tiles.openHint') }}</div>
          </v-card>
        </v-col>
        <v-col cols="12" sm="6" md>
          <v-card elevation="0" border class="pa-4 h-100" data-testid="tile-days">
            <div class="text-body-2 text-medium-emphasis">{{ t('sales.tiles.daysToWin') }}</div>
            <div class="text-h4 font-weight-semibold" data-testid="tile-value">
              {{ data.headline.median_days_to_win === null ? '—' : t('sales.tiles.days', { n: count(data.headline.median_days_to_win) }) }}
            </div>
            <div class="text-caption text-medium-emphasis">{{ t('sales.tiles.median') }}</div>
          </v-card>
        </v-col>
      </v-row>

      <v-row>
        <!-- Where inquiries come from -->
        <v-col cols="12" lg="6">
          <v-card elevation="0" border class="h-100" data-testid="sales-sources">
            <v-card-title class="d-flex flex-wrap align-center ga-2 text-subtitle-1 font-weight-bold">
              <span class="flex-grow-1">{{ t('sales.sources.title') }}</span>
              <v-select
                :model-value="query.group"
                :items="groupItems"
                :label="t('sales.sources.groupBy')"
                variant="outlined"
                density="compact"
                hide-details
                style="max-width: 240px"
                data-testid="sales-group"
                @update:model-value="(v: string) => setQuery({ group: v })"
              />
            </v-card-title>
            <v-card-text>
              <p v-if="!data.sources.rows.length" class="text-body-2 text-medium-emphasis mb-0">{{ t('sales.empty') }}</p>
              <v-table v-else density="compact" class="sales-table">
                <thead>
                  <tr>
                    <th>{{ query.group === 'source' ? t('sales.sources.source') : groupItems.find(g => g.value === query.group)?.title }}</th>
                    <th class="text-end">{{ t('sales.sources.inquiries') }}</th>
                    <th class="text-end">{{ t('sales.sources.won') }}</th>
                    <th class="text-end">{{ t('sales.sources.winRate') }}</th>
                    <th class="text-end">{{ t('sales.sources.value') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in data.sources.rows" :key="row.key ?? '-'" data-testid="source-row" :data-key="row.key ?? ''">
                    <td>
                      <div>{{ sourceLabel(row) }}</div>
                      <div class="bar-track" :title="`${sourceLabel(row)}: ${count(row.inquiries)}`">
                        <div class="bar" :style="{ width: `${(row.inquiries / maxInquiries) * 100}%`, background: INQUIRIES }" />
                      </div>
                    </td>
                    <td class="text-end tabular" data-testid="source-inquiries">{{ count(row.inquiries) }}</td>
                    <td class="text-end tabular" data-testid="source-won">{{ count(row.won) }}</td>
                    <td class="text-end tabular">{{ percent(row.win_rate) }}</td>
                    <td class="text-end tabular">{{ moneyList(row.won_totals) }}</td>
                  </tr>
                </tbody>
              </v-table>
            </v-card-text>
          </v-card>
        </v-col>

        <!-- Conversion by stage -->
        <v-col cols="12" lg="6">
          <v-card elevation="0" border class="h-100" data-testid="sales-funnel">
            <v-card-title class="text-subtitle-1 font-weight-bold">
              {{ t('sales.funnel.title') }}<template v-if="data.pipeline"> · {{ data.pipeline.name }}</template>
            </v-card-title>
            <v-card-subtitle class="text-wrap">{{ t('sales.funnel.hint') }}</v-card-subtitle>
            <v-card-text>
              <p v-if="!data.funnel" class="text-body-2 text-medium-emphasis mb-0" data-testid="sales-funnel-none">{{ t('sales.funnel.choosePipeline') }}</p>
              <template v-else>
                <v-table density="compact" class="sales-table">
                  <thead>
                    <tr>
                      <th>{{ t('sales.funnel.stage') }}</th>
                      <th class="text-end">{{ t('sales.funnel.reached') }}</th>
                      <th class="text-end">{{ t('sales.funnel.fromPrevious') }}</th>
                      <th class="text-end">{{ t('sales.funnel.now') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="stage in data.funnel.stages" :key="stage.id" data-testid="funnel-row" :data-stage="stage.name">
                      <td>
                        <div>{{ stage.name }}</div>
                        <div class="bar-track" :title="`${stage.name}: ${count(stage.reached)}`">
                          <div class="bar" :style="{ width: `${(stage.reached / maxReached) * 100}%`, background: INQUIRIES }" />
                        </div>
                      </td>
                      <td class="text-end tabular" data-testid="funnel-reached">{{ count(stage.reached) }}</td>
                      <td class="text-end tabular">{{ percent(stage.from_previous) }}</td>
                      <td class="text-end tabular">
                        <template v-if="stage.now === null">—</template>
                        <template v-else>
                          <div data-testid="funnel-now">{{ count(stage.now) }}</div>
                          <div class="text-caption text-medium-emphasis">{{ moneyList(stage.now_totals) }}</div>
                        </template>
                      </td>
                    </tr>
                    <tr data-testid="funnel-lost">
                      <td>{{ t('sales.funnel.lost') }}</td>
                      <td class="text-end tabular" data-testid="funnel-lost-count">{{ count(data.funnel.lost.count) }}</td>
                      <td colspan="2" class="text-caption text-medium-emphasis">
                        <span v-for="(where, i) in data.funnel.lost.by_stage" :key="where.stage_id ?? '-'" data-testid="funnel-lost-from">
                          {{ i ? ' · ' : '' }}{{ t('sales.funnel.lostFrom', { stage: where.name ?? t('sales.funnel.unknownStage'), n: count(where.count) }) }}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </v-table>
                <div v-if="data.funnel.lost.reasons.length" class="mt-3" data-testid="funnel-reasons">
                  <div class="text-body-2 font-weight-medium mb-1">{{ t('sales.funnel.reasons') }}</div>
                  <div v-for="reason in data.funnel.lost.reasons" :key="reason.reason" class="d-flex justify-space-between text-body-2">
                    <span>{{ reason.reason }}</span><span class="tabular text-medium-emphasis">{{ count(reason.count) }}</span>
                  </div>
                </div>
              </template>
            </v-card-text>
          </v-card>
        </v-col>

        <!-- The months: counts and value, two charts on their own axes -->
        <v-col cols="12" lg="6">
          <v-card elevation="0" border class="h-100" data-testid="sales-months">
            <v-card-title class="text-subtitle-1 font-weight-bold">{{ t('sales.months.countsTitle') }}</v-card-title>
            <v-card-text>
              <apexchart type="bar" height="260" :options="countsOptions" :series="countsSeries" />
            </v-card-text>
          </v-card>
        </v-col>
        <v-col cols="12" lg="6">
          <v-card elevation="0" border class="h-100" data-testid="sales-value">
            <v-card-title class="text-subtitle-1 font-weight-bold">{{ t('sales.months.valueTitle', { currency: data.currency }) }}</v-card-title>
            <v-card-text>
              <apexchart type="bar" height="260" :options="valueOptions" :series="valueSeries" />
              <p v-if="otherCurrencies.length" class="text-caption text-medium-emphasis mb-0">
                {{ t('sales.months.otherCurrencies', { list: otherCurrencies.join(', ') }) }}
              </p>
            </v-card-text>
          </v-card>
        </v-col>
        <v-col cols="12">
          <v-btn variant="text" size="small" :prepend-icon="showMonthTable ? 'mdi-chevron-up' : 'mdi-table'" data-testid="sales-months-table-toggle" @click="showMonthTable = !showMonthTable">
            {{ showMonthTable ? t('sales.months.hideTable') : t('sales.months.showTable') }}
          </v-btn>
          <v-table v-if="showMonthTable" density="compact" class="sales-table mt-2" data-testid="sales-months-table">
            <thead>
              <tr>
                <th>{{ t('sales.months.month') }}</th>
                <th class="text-end">{{ t('sales.months.inquiries') }}</th>
                <th class="text-end">{{ t('sales.months.won') }}</th>
                <th class="text-end">{{ t('sales.sources.value') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in data.months" :key="m.month" data-testid="month-row" :data-month="m.month">
                <td>{{ monthLabel(m.month, 'long') }}</td>
                <td class="text-end tabular">{{ count(m.inquiries) }}</td>
                <td class="text-end tabular">{{ count(m.won) }}</td>
                <td class="text-end tabular">{{ moneyList(m.won_totals) }}</td>
              </tr>
            </tbody>
          </v-table>
        </v-col>

        <!-- Occupancy, the months ahead -->
        <v-col v-if="data.occupancy" cols="12">
          <v-card elevation="0" border data-testid="sales-occupancy">
            <v-card-title class="text-subtitle-1 font-weight-bold">{{ t('sales.occupancy.title') }}</v-card-title>
            <v-card-subtitle class="text-wrap">{{ t('sales.occupancy.hint') }}</v-card-subtitle>
            <v-card-text>
              <p v-if="!data.occupancy.spaces.length" class="text-body-2 text-medium-emphasis mb-0">{{ t('sales.occupancy.none') }}</p>
              <div v-else class="overflow-x-auto">
                <v-table density="compact" class="sales-table">
                  <thead>
                    <tr>
                      <th>{{ t('sales.occupancy.space') }}</th>
                      <th v-for="m in data.occupancy.months" :key="m" class="text-center">{{ monthLabel(m) }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="space in data.occupancy.spaces" :key="space.id" data-testid="occupancy-row" :data-space="space.name">
                      <td class="text-no-wrap">{{ space.name }}</td>
                      <td v-for="(cell, i) in space.cells" :key="i" class="text-center tabular" :data-month="data.occupancy.months[i]">
                        <template v-if="cell.confirmed || cell.held">
                          <span v-if="cell.confirmed" class="font-weight-medium" data-testid="occupancy-confirmed">{{ count(cell.confirmed) }}</span>
                          <span v-if="cell.held" class="text-medium-emphasis text-caption" data-testid="occupancy-held"> {{ t('sales.occupancy.held', { n: count(cell.held) }) }}</span>
                        </template>
                        <span v-else class="text-disabled">·</span>
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>
  </div>
</template>

<style scoped>
.tabular {
  font-variant-numeric: tabular-nums;
}
.bar-track {
  height: 6px;
  margin-top: 4px;
  max-width: 220px;
}
.bar {
  height: 6px;
  min-width: 2px;
  border-radius: 0 4px 4px 0;
}
.sales-table :deep(th) {
  white-space: nowrap;
}
</style>
