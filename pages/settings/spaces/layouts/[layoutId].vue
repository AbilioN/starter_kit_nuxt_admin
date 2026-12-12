<script setup lang="ts">
import PlanEditor from '~/components/plans/PlanEditor.vue';
import { PlanService } from '~/services/PlanService';
import { crmErrorMessage } from '~/utils/crm';
import type { PlanDocument, PlanVersion, SpaceLayoutDetail } from '~/types/plans';

/**
 * A named arrangement of furniture over the room's structure — "Banquet,
 * 120 at round tables" (root docs/28 §6). The structure is drawn locked
 * underneath; it is edited on its own screen.
 */
definePageMeta({ middleware: ['auth'] });

const { t } = useI18n();
const route = useRoute();
const { hasPermission } = usePermissions();
const catalogue = usePlanCatalogue();
const service = new PlanService();

const layoutId = computed(() => String(route.params.layoutId));
const layout = ref<SpaceLayoutDetail | null>(null);
const error = ref<string | null>(null);

const canManage = computed(() => hasPermission('resource-manage'));

const asVersion = (l: SpaceLayoutDetail): PlanVersion => ({
  version: l.current_version,
  document: l.document,
  summary: l.summary,
  updated_by: l.updated_by,
  updated_at: l.updated_at,
});

const initial = computed(() => (layout.value ? asVersion(layout.value) : null));

const reload = async (): Promise<PlanVersion> => {
  layout.value = await service.getLayout(layoutId.value);
  return asVersion(layout.value);
};

/** Sent with the structure version it was drawn against, which clears "the room changed". */
const save = (doc: PlanDocument, baseVersion: number) =>
  service.saveLayout(layoutId.value, baseVersion, doc, layout.value?.structure.version ?? 0);

const onSaved = (v: PlanVersion) => {
  if (!layout.value) return;
  layout.value = {
    ...layout.value,
    current_version: v.version,
    structure_version: layout.value.structure.version,
    stale: false,
  };
};

onMounted(async () => {
  try {
    await Promise.all([reload(), catalogue.load()]);
  } catch (e) {
    error.value = crmErrorMessage(e);
  }
});
</script>

<template>
  <div class="plan-page">
    <v-btn
      variant="text"
      size="small"
      prepend-icon="mdi-arrow-left"
      :to="layout ? `/settings/spaces/${layout.resource.id}` : '/settings/spaces'"
      class="mb-1"
    >{{ layout?.resource.name ?? t('plans.resources.title') }}</v-btn>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-2">{{ error }}</v-alert>
    <v-alert v-if="layout?.stale" type="warning" variant="tonal" density="compact" class="mb-2" data-testid="layout-stale">
      {{ t('plans.layouts.staleBanner') }}
    </v-alert>
    <v-alert v-if="layout && !layout.is_active" type="info" variant="tonal" density="compact" class="mb-2">{{ t('plans.layouts.retiredBanner') }}</v-alert>
    <v-card v-if="layout && initial" elevation="0" border class="plan-page__card">
      <PlanEditor
        mode="layout"
        :title="layout.name"
        :initial="initial"
        :base="layout.structure.document"
        :readonly="!canManage"
        :save="save"
        :reload="reload"
        @saved="onSaved"
      />
    </v-card>
    <v-progress-linear v-else-if="!error" indeterminate />
  </div>
</template>

<style scoped>
.plan-page__card {
  height: calc(100vh - 170px);
  min-height: 560px;
}
</style>
