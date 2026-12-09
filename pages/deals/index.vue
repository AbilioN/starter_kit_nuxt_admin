<script setup lang="ts">
import DealCard from '~/components/crm/DealCard.vue';
import DealFormDialog from '~/components/crm/DealFormDialog.vue';
import SortableHeader from '~/components/shared/SortableHeader.vue';
import { daysSince, formatDate, formatMoney } from '~/utils/crm';
import type { BoardColumn, DealDraft, DealRow } from '~/types/crm';

definePageMeta({ middleware: ['auth', 'permissions'] });

const { t, locale } = useI18n();
const router = useRouter();
const { hasPermission } = usePermissions();
const lookups = useCrmLookups();
const { board, boardFields, rows, pagination, loading, saving, error, query, loadBoard, loadList, move, create } = useDeals();

const canCreate = computed(() => hasPermission('deal-create'));
const canMove = computed(() => hasPermission('deal-update'));

const view = ref<'board' | 'list'>('board');

const reload = () => (view.value === 'board' ? loadBoard() : loadList());

/* ── filters ─────────────────────────────────────────────────────────── */

const search = ref('');
let timer: ReturnType<typeof setTimeout> | null = null;
watch(search, (next) => {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    query.value = { ...query.value, q: (next ?? '').trim(), page: 1 };
    reload();
  }, 350);
});

const setFilter = (patch: Partial<typeof query.value>) => {
  query.value = { ...query.value, ...patch, page: patch.page ?? 1 };
  reload();
};

watch(view, (next) => {
  // The board is always one pipeline; the list may span them all.
  if (next === 'board' && !query.value.pipeline_id) query.value.pipeline_id = lookups.defaultPipeline.value?.id ?? '';
  reload();
});

const pipelineItems = computed(() => lookups.activePipelines.value.map(p => ({ value: p.id, title: p.name })));

const assignedItems = computed(() => [
  { value: '', title: t('crm.common.everyone') },
  { value: 'me', title: t('crm.common.mine') },
  { value: 'none', title: t('crm.common.unassigned') },
  ...lookups.assignees.value.map(a => ({ value: a.id, title: a.name })),
]);

const onSort = ({ sort, direction }: { sort: string; direction: 'asc' | 'desc' }) =>
  setFilter({ sort: sort as typeof query.value.sort, direction });

/* ── board drag and drop ─────────────────────────────────────────────── */

const dragging = ref<DealRow | null>(null);
const over = ref<string | null>(null);

const onDragStart = (deal: DealRow, event: DragEvent) => {
  if (deal.masked || !canMove.value) {
    event.preventDefault();
    return;
  }
  dragging.value = deal;
  event.dataTransfer?.setData('text/plain', deal.id);
};

const onDrop = (column: BoardColumn) => {
  over.value = null;
  const deal = dragging.value;
  dragging.value = null;
  if (!deal || deal.stage_id === column.stage.id) return;

  // A lost deal says why: the one sentence a sales review reads.
  if (column.stage.outcome === 'lost') {
    losing.value = { deal, stageId: column.stage.id };
    lostReason.value = '';
    return;
  }

  move(deal, column.stage.id);
};

const losing = ref<{ deal: DealRow; stageId: string } | null>(null);
const lostReason = ref('');

const confirmLost = async () => {
  if (!losing.value) return;
  const { deal, stageId } = losing.value;
  losing.value = null;
  await move(deal, stageId, lostReason.value.trim() || null);
};

const columnTotal = (column: BoardColumn) => column.totals
  .map(total => formatMoney(total.value, total.currency ?? lookups.currency.value, locale.value))
  .join(' + ');

/* ── create ──────────────────────────────────────────────────────────── */

const dialog = ref(false);

const save = async (draft: DealDraft) => {
  const deal = await create(draft);
  if (deal) {
    dialog.value = false;
    reload();
  }
};

onMounted(async () => {
  await lookups.load();
  query.value.pipeline_id = lookups.defaultPipeline.value?.id ?? '';
  reload();
});
</script>

<template>
  <div class="pb-16">
    <div class="d-flex align-center justify-space-between mb-4 flex-wrap ga-2">
      <div>
        <h1 class="text-h4 font-weight-bold">{{ t('crm.deals.title') }}</h1>
        <p class="text-body-1 text-medium-emphasis">{{ t('crm.deals.subtitle') }}</p>
      </div>
      <div class="d-flex ga-2">
        <v-btn-toggle v-model="view" mandatory density="compact" variant="outlined" divided>
          <v-btn value="board" data-testid="deals-view-board"><v-icon>mdi-view-column-outline</v-icon></v-btn>
          <v-btn value="list" data-testid="deals-view-list"><v-icon>mdi-format-list-bulleted</v-icon></v-btn>
        </v-btn-toggle>
        <v-btn v-if="canCreate" color="primary" prepend-icon="mdi-plus" data-testid="deal-new" @click="dialog = true">{{ t('crm.deals.new') }}</v-btn>
      </div>
    </div>

    <v-card elevation="0" border class="mb-4">
      <v-card-text>
        <v-row dense>
          <v-col cols="12" md="4">
            <v-text-field v-model="search" :label="t('crm.deals.search')" prepend-inner-icon="mdi-magnify" variant="outlined" density="compact" hide-details clearable />
          </v-col>
          <v-col cols="12" sm="4" md="3">
            <v-select
              :model-value="query.pipeline_id"
              :items="view === 'list' ? [{ value: '', title: t('crm.common.all') }, ...pipelineItems] : pipelineItems"
              :label="t('crm.deals.fields.pipeline')"
              variant="outlined"
              density="compact"
              hide-details
              data-testid="deals-pipeline"
              @update:model-value="setFilter({ pipeline_id: $event ?? '' })"
            />
          </v-col>
          <v-col cols="12" sm="4" md="3">
            <v-select :model-value="query.assigned" :items="assignedItems" :label="t('crm.common.assignedTo')" variant="outlined" density="compact" hide-details @update:model-value="setFilter({ assigned: $event ?? '' })" />
          </v-col>
          <v-col v-if="view === 'list'" cols="12" sm="4" md="2">
            <v-select
              :model-value="query.outcome"
              :items="[{ value: '', title: t('crm.common.any') }, { value: 'open', title: t('crm.deals.outcomes.open') }, { value: 'won', title: t('crm.deals.outcomes.won') }, { value: 'lost', title: t('crm.deals.outcomes.lost') }]"
              :label="t('crm.deals.outcome')"
              variant="outlined"
              density="compact"
              hide-details
              @update:model-value="setFilter({ outcome: $event ?? '' })"
            />
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <v-alert v-if="error && !dialog" type="error" variant="tonal" class="mb-4" closable @click:close="error = null">{{ error }}</v-alert>
    <v-progress-linear v-if="loading" indeterminate class="mb-2" />

    <!-- Board -->
    <div v-if="view === 'board' && board" class="board" data-testid="deal-board">
      <div
        v-for="column in board.columns"
        :key="column.stage.id"
        class="board-column"
        :class="{ 'board-column--over': over === column.stage.id }"
        :data-testid="`board-column-${column.stage.name}`"
        @dragover.prevent="over = column.stage.id"
        @dragleave="over = over === column.stage.id ? null : over"
        @drop.prevent="onDrop(column)"
      >
        <div class="board-column__head" :style="{ borderTopColor: column.stage.color ?? '#CBD5E1' }">
          <div class="d-flex align-center">
            <span class="font-weight-medium">{{ column.stage.name }}</span>
            <v-chip size="x-small" variant="tonal" class="ml-2">{{ column.count }}</v-chip>
            <v-icon v-if="column.stage.outcome === 'won'" size="16" color="success" class="ml-1">mdi-trophy-outline</v-icon>
            <v-icon v-else-if="column.stage.outcome === 'lost'" size="16" class="ml-1">mdi-close-circle-outline</v-icon>
          </div>
          <div class="text-caption text-medium-emphasis">{{ columnTotal(column) || ' ' }}</div>
        </div>
        <div class="board-column__body">
          <div v-for="deal in column.deals" :key="deal.id" :draggable="!deal.masked && canMove" @dragstart="onDragStart(deal, $event)">
            <DealCard :deal="deal" :currency="lookups.currency.value" :descriptors="boardFields" />
          </div>
          <p v-if="column.count > column.deals.length" class="text-caption text-medium-emphasis text-center">
            {{ t('crm.deals.more', { n: column.count - column.deals.length }) }}
          </p>
        </div>
      </div>
    </div>

    <!-- List -->
    <v-card v-if="view === 'list'" elevation="0" border>
      <v-table data-testid="deal-list">
        <thead>
          <tr>
            <th><SortableHeader :label="t('crm.deals.fields.title')" column="title" :sort="query.sort" :direction="query.direction" @sort="onSort" /></th>
            <th>{{ t('crm.deals.fields.contact') }}</th>
            <th>{{ t('crm.deals.fields.stage') }}</th>
            <th class="text-right"><SortableHeader :label="t('crm.deals.fields.value')" column="value" :sort="query.sort" :direction="query.direction" @sort="onSort" /></th>
            <th>{{ t('crm.common.assignedTo') }}</th>
            <th><SortableHeader :label="t('crm.deals.inStage')" column="stage_changed_at" :sort="query.sort" :direction="query.direction" @sort="onSort" /></th>
            <th><SortableHeader :label="t('crm.common.created')" column="created_at" :sort="query.sort" :direction="query.direction" @sort="onSort" /></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="deal in rows" :key="deal.id" :class="deal.masked ? 'text-medium-emphasis' : 'crm-row'" @click="!deal.masked && router.push(`/deals/${deal.id}`)">
            <td>
              <template v-if="deal.masked"><v-icon size="14" class="mr-1">mdi-lock-outline</v-icon>{{ t('crm.common.private') }}</template>
              <template v-else>{{ deal.title }}</template>
            </td>
            <td>{{ deal.contact && !Array.isArray(deal.contact) ? deal.contact.name : '' }}</td>
            <td>
              <span class="stage-dot" :style="{ background: deal.stage?.color ?? '#CBD5E1' }" />{{ deal.stage?.name }}
            </td>
            <td class="text-right">{{ formatMoney(deal.value, deal.currency ?? lookups.currency.value, locale) }}</td>
            <td>{{ deal.assigned_to ?? '—' }}</td>
            <td>{{ daysSince(deal.stage_changed_at) !== null ? t('crm.deals.days', { n: daysSince(deal.stage_changed_at) }, daysSince(deal.stage_changed_at) ?? 0) : '' }}</td>
            <td>{{ formatDate(deal.created_at, locale) }}</td>
          </tr>
          <tr v-if="!loading && !rows.length">
            <td colspan="7" class="text-center text-medium-emphasis py-8">{{ t('crm.deals.empty') }}</td>
          </tr>
        </tbody>
      </v-table>
      <div v-if="pagination && pagination.last_page > 1" class="d-flex justify-end pa-3">
        <v-pagination :model-value="pagination.current_page" :length="pagination.last_page" density="compact" total-visible="7" @update:model-value="setFilter({ page: $event })" />
      </div>
    </v-card>

    <DealFormDialog
      v-model="dialog"
      :deal="null"
      :pipelines="lookups.pipelines.value"
      :default-pipeline-id="query.pipeline_id || lookups.defaultPipeline.value?.id || null"
      :assignees="lookups.assignees.value"
      :currency="lookups.currency.value"
      :descriptors="[]"
      :values="[]"
      :saving="saving"
      :error="error"
      @save="save"
    />

    <v-dialog :model-value="!!losing" max-width="440" @update:model-value="losing = null">
      <v-card>
        <v-card-title>{{ t('crm.deals.lostTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field v-model="lostReason" :label="t('crm.deals.lostReason')" variant="outlined" density="compact" autofocus hide-details data-testid="deal-lost-reason" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="losing = null">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" data-testid="deal-lost-confirm" @click="confirmLost">{{ t('crm.deals.markLost') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.board { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 8px; align-items: flex-start; }
.board-column { flex: 0 0 272px; background: rgba(var(--v-theme-on-surface), 0.03); border-radius: 8px; transition: background 0.15s; }
.board-column--over { background: rgba(var(--v-theme-primary), 0.08); }
.board-column__head { padding: 10px 12px 8px; border-top: 3px solid; border-radius: 8px 8px 0 0; }
.board-column__body { padding: 0 8px 8px; min-height: 80px; }
.crm-row { cursor: pointer; }
.crm-row:hover { background: rgba(var(--v-theme-on-surface), 0.04); }
.stage-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }
</style>
