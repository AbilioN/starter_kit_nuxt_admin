<script setup lang="ts">
import type { DealOutcome, Pipeline, PipelineStage } from '~/types/crm';

definePageMeta({ middleware: ['auth', 'permissions'] });

const { t } = useI18n();
const { hasPermission } = usePermissions();
const lookups = useCrmLookups();
const settings = usePipelineSettings();

const canManage = computed(() => hasPermission('pipeline-manage'));

const selectedId = ref<string | null>(null);
const selected = computed<Pipeline | null>(() =>
  lookups.pipelines.value.find(p => p.id === selectedId.value) ?? lookups.pipelines.value[0] ?? null);

const outcomeItems = computed(() => (['open', 'won', 'lost'] as DealOutcome[]).map(o => ({ value: o, title: t(`crm.deals.outcomes.${o}`) })));

/* ── pipelines ───────────────────────────────────────────────────────── */

const pipelineDialog = ref(false);
const pipelineName = ref('');
const pipelineEditing = ref<Pipeline | null>(null);

const openNewPipeline = () => {
  pipelineEditing.value = null;
  pipelineName.value = '';
  pipelineDialog.value = true;
};

const openRename = (pipeline: Pipeline) => {
  pipelineEditing.value = pipeline;
  pipelineName.value = pipeline.name;
  pipelineDialog.value = true;
};

const savePipeline = async () => {
  const name = pipelineName.value.trim();
  if (!name) return;

  const ok = pipelineEditing.value
    ? await settings.renamePipeline(pipelineEditing.value.id, name)
    : await settings.createPipeline(name, [
      // A new pipeline starts with the three outcomes every pipeline needs;
      // the tenant renames them and adds what sits in between.
      { name: t('crm.pipelines.starter.new'), outcome: 'open', color: '#6B7280' },
      { name: t('crm.pipelines.starter.won'), outcome: 'won', color: '#059669' },
      { name: t('crm.pipelines.starter.lost'), outcome: 'lost', color: '#DC2626' },
    ]);

  if (ok) {
    pipelineDialog.value = false;
    if (!pipelineEditing.value) selectedId.value = lookups.pipelines.value[lookups.pipelines.value.length - 1]?.id ?? null;
  }
};

/* ── stages ──────────────────────────────────────────────────────────── */

const stageDialog = ref(false);
const stageDraft = ref<Partial<PipelineStage>>({});

const openNewStage = () => {
  stageDraft.value = { name: '', color: '#2563EB', outcome: 'open', grants_portal: false };
  stageDialog.value = true;
};

const openEditStage = (stage: PipelineStage) => {
  stageDraft.value = { ...stage };
  stageDialog.value = true;
};

const saveStage = async () => {
  if (!selected.value || !stageDraft.value.name?.trim()) return;

  const payload = {
    name: stageDraft.value.name.trim(),
    color: stageDraft.value.color,
    outcome: stageDraft.value.outcome,
    grants_portal: !!stageDraft.value.grants_portal,
  };

  const ok = stageDraft.value.id
    ? await settings.updateStage(stageDraft.value.id, payload)
    : await settings.createStage(selected.value.id, payload);

  if (ok) stageDialog.value = false;
};

/** Up or down by one; the server receives the whole order. */
const shift = async (index: number, by: -1 | 1) => {
  if (!selected.value) return;
  const ids = selected.value.stages.map(s => s.id);
  const target = index + by;
  if (target < 0 || target >= ids.length) return;
  [ids[index], ids[target]] = [ids[target], ids[index]];
  await settings.reorder(selected.value.id, ids);
};

/* ── retiring a stage that holds deals asks where they go ────────────── */

const retiring = ref<PipelineStage | null>(null);
const moveTo = ref<string | null>(null);

const moveTargets = computed(() => lookups.stageOptions.value.filter(o => o.value !== retiring.value?.id));

const openRetire = (stage: PipelineStage) => {
  retiring.value = stage;
  moveTo.value = null;
};

const doRetire = async () => {
  if (!retiring.value) return;
  if (await settings.retireStage(retiring.value.id, retiring.value.deal_count ? moveTo.value : null)) retiring.value = null;
};

onMounted(() => lookups.load(true));
</script>

<template>
  <div class="pb-16">
    <h2 class="text-h5 mb-1">{{ t('crm.pipelines.title') }}</h2>
    <p class="text-body-2 text-medium-emphasis mb-4">{{ t('crm.pipelines.subtitle') }}</p>

    <v-alert v-if="settings.error.value" type="error" variant="tonal" class="mb-4" closable @click:close="settings.error.value = null">{{ settings.error.value }}</v-alert>
    <v-progress-linear v-if="lookups.loading.value" indeterminate class="mb-2" />

    <v-row>
      <v-col cols="12" md="4">
        <v-card elevation="0" border>
          <v-list density="compact" data-testid="pipeline-list">
            <v-list-item
              v-for="pipeline in lookups.pipelines.value"
              :key="pipeline.id"
              :active="selected?.id === pipeline.id"
              :class="{ 'text-medium-emphasis': !pipeline.is_active }"
              @click="selectedId = pipeline.id"
            >
              <v-list-item-title>
                {{ pipeline.name }}
                <v-chip v-if="pipeline.is_default" size="x-small" color="primary" variant="tonal" class="ml-1">{{ t('crm.pipelines.default') }}</v-chip>
                <v-chip v-if="!pipeline.is_active" size="x-small" variant="tonal" class="ml-1">{{ t('crm.pipelines.retired') }}</v-chip>
              </v-list-item-title>
              <v-list-item-subtitle>{{ t('crm.pipelines.stageCount', { n: pipeline.stages.filter(s => s.is_active).length }) }}</v-list-item-subtitle>
            </v-list-item>
          </v-list>
          <v-card-actions v-if="canManage">
            <v-btn variant="tonal" size="small" prepend-icon="mdi-plus" data-testid="pipeline-new" @click="openNewPipeline">{{ t('crm.pipelines.new') }}</v-btn>
          </v-card-actions>
        </v-card>
      </v-col>

      <v-col v-if="selected" cols="12" md="8">
        <v-card elevation="0" border>
          <v-card-title class="d-flex align-center flex-wrap ga-2">
            {{ selected.name }}
            <v-spacer />
            <template v-if="canManage">
              <v-btn size="small" variant="text" prepend-icon="mdi-pencil" @click="openRename(selected)">{{ t('crm.pipelines.rename') }}</v-btn>
              <v-btn v-if="!selected.is_default && selected.is_active" size="small" variant="text" prepend-icon="mdi-star-outline" @click="settings.makeDefault(selected.id)">{{ t('crm.pipelines.makeDefault') }}</v-btn>
              <v-btn v-if="!selected.is_default && selected.is_active" size="small" variant="text" prepend-icon="mdi-eye-off" @click="settings.retirePipeline(selected.id)">{{ t('crm.pipelines.retire') }}</v-btn>
              <v-btn v-if="!selected.is_active" size="small" variant="text" prepend-icon="mdi-eye" @click="settings.reactivatePipeline(selected.id)">{{ t('crm.pipelines.reactivate') }}</v-btn>
            </template>
          </v-card-title>
          <v-card-text>
            <v-table density="compact" data-testid="stage-list">
              <tbody>
                <tr v-for="(stage, index) in selected.stages" :key="stage.id" :class="{ 'text-medium-emphasis': !stage.is_active }">
                  <td style="width: 34px"><span class="stage-dot" :style="{ background: stage.color ?? '#CBD5E1' }" /></td>
                  <td>
                    {{ stage.name }}
                    <v-chip v-if="!stage.is_active" size="x-small" variant="tonal" class="ml-1">{{ t('crm.pipelines.retired') }}</v-chip>
                  </td>
                  <td>
                    <v-chip v-if="stage.outcome !== 'open'" size="x-small" :color="stage.outcome === 'won' ? 'success' : undefined" variant="tonal" class="mr-1">{{ t(`crm.deals.outcomes.${stage.outcome}`) }}</v-chip>
                    <v-chip v-if="stage.grants_portal" size="x-small" variant="tonal">{{ t('crm.pipelines.grantsPortal') }}</v-chip>
                  </td>
                  <td class="text-caption text-medium-emphasis">{{ t('crm.pipelines.dealCount', { n: stage.deal_count ?? 0 }, stage.deal_count ?? 0) }}</td>
                  <td class="text-right text-no-wrap">
                    <template v-if="canManage">
                      <v-btn icon="mdi-arrow-up" size="x-small" variant="text" :disabled="index === 0" @click="shift(index, -1)" />
                      <v-btn icon="mdi-arrow-down" size="x-small" variant="text" :disabled="index === selected.stages.length - 1" @click="shift(index, 1)" />
                      <v-btn icon="mdi-pencil" size="x-small" variant="text" @click="openEditStage(stage)" />
                      <v-btn v-if="stage.is_active" icon="mdi-eye-off" size="x-small" variant="text" :data-testid="`stage-retire-${stage.name}`" @click="openRetire(stage)" />
                      <v-btn v-else icon="mdi-eye" size="x-small" variant="text" @click="settings.reactivateStage(stage.id)" />
                    </template>
                  </td>
                </tr>
              </tbody>
            </v-table>
            <v-btn v-if="canManage" class="mt-3" size="small" variant="tonal" prepend-icon="mdi-plus" data-testid="stage-new" @click="openNewStage">{{ t('crm.pipelines.newStage') }}</v-btn>
            <p class="text-caption text-medium-emphasis mt-4 mb-0">{{ t('crm.pipelines.outcomeHelp') }}</p>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog v-model="pipelineDialog" max-width="420">
      <v-card>
        <v-card-title>{{ pipelineEditing ? t('crm.pipelines.rename') : t('crm.pipelines.new') }}</v-card-title>
        <v-card-text>
          <v-text-field v-model="pipelineName" :label="t('crm.pipelines.name')" variant="outlined" density="compact" autofocus hide-details data-testid="pipeline-name" />
          <p v-if="!pipelineEditing" class="text-caption text-medium-emphasis mt-3 mb-0">{{ t('crm.pipelines.starterHint') }}</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="pipelineDialog = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="settings.saving.value" :disabled="!pipelineName.trim()" data-testid="pipeline-save" @click="savePipeline">{{ t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="stageDialog" max-width="460">
      <v-card>
        <v-card-title>{{ stageDraft.id ? t('crm.pipelines.editStage') : t('crm.pipelines.newStage') }}</v-card-title>
        <v-card-text>
          <v-text-field v-model="stageDraft.name" :label="t('crm.pipelines.stageName')" variant="outlined" density="compact" autofocus data-testid="stage-name" />
          <v-select v-model="stageDraft.outcome" :items="outcomeItems" :label="t('crm.deals.outcome')" variant="outlined" density="compact" :hint="t('crm.pipelines.outcomeHint')" persistent-hint class="mb-3" />
          <v-text-field v-model="stageDraft.color" :label="t('crm.pipelines.color')" type="color" variant="outlined" density="compact" />
          <v-checkbox v-model="stageDraft.grants_portal" :label="t('crm.pipelines.grantsPortal')" density="compact" hide-details />
          <p class="text-caption text-medium-emphasis ml-10">{{ t('crm.pipelines.grantsPortalHint') }}</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="stageDialog = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="settings.saving.value" :disabled="!stageDraft.name?.trim()" data-testid="stage-save" @click="saveStage">{{ t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :model-value="!!retiring" max-width="460" @update:model-value="retiring = null">
      <v-card v-if="retiring">
        <v-card-title>{{ t('crm.pipelines.retireStageTitle', { name: retiring.name }) }}</v-card-title>
        <v-card-text>
          <template v-if="retiring.deal_count">
            <p class="mb-3">{{ t('crm.pipelines.retireStageMove', { n: retiring.deal_count }, retiring.deal_count) }}</p>
            <v-select v-model="moveTo" :items="moveTargets" :label="t('crm.pipelines.moveTo')" variant="outlined" density="compact" data-testid="stage-move-to" />
          </template>
          <p v-else>{{ t('crm.pipelines.retireStageEmpty') }}</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="retiring = null">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="settings.saving.value" :disabled="!!retiring.deal_count && !moveTo" data-testid="stage-retire-confirm" @click="doRetire">{{ t('crm.pipelines.retire') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.stage-dot { display: inline-block; width: 12px; height: 12px; border-radius: 50%; }
</style>
