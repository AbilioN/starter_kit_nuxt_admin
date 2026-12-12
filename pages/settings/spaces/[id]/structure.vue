<script setup lang="ts">
import PlanEditor from '~/components/plans/PlanEditor.vue';
import { PlanService } from '~/services/PlanService';
import { crmErrorMessage } from '~/utils/crm';
import type { PlanDocument, PlanVersion, Resource } from '~/types/plans';

/**
 * The room's fixed shell: walls, doors, windows, columns, the outline
 * (root docs/28 §6). Every layout and every event plan draws the current
 * one, so a change here marks the layouts drawn against the old one.
 */
definePageMeta({ middleware: ['auth'] });

const { t } = useI18n();
const route = useRoute();
const { hasPermission } = usePermissions();
const catalogue = usePlanCatalogue();
const service = new PlanService();

const id = computed(() => String(route.params.id));
const resource = ref<Resource | null>(null);
const structure = ref<PlanVersion | null>(null);
const error = ref<string | null>(null);

const canManage = computed(() => hasPermission('resource-manage'));

const reload = async (): Promise<PlanVersion> => {
  const v = await service.getStructure(id.value);
  structure.value = v;
  return v;
};

const save = (doc: PlanDocument, baseVersion: number) => service.saveStructure(id.value, baseVersion, doc);

onMounted(async () => {
  try {
    const [r] = await Promise.all([service.getResource(id.value), reload(), catalogue.load()]);
    resource.value = r;
  } catch (e) {
    error.value = crmErrorMessage(e);
  }
});
</script>

<template>
  <div class="plan-page">
    <v-btn variant="text" size="small" prepend-icon="mdi-arrow-left" :to="`/settings/spaces/${id}`" class="mb-1">{{ resource?.name ?? t('plans.resources.title') }}</v-btn>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-2">{{ error }}</v-alert>
    <v-card v-if="structure && resource" elevation="0" border class="plan-page__card">
      <PlanEditor
        mode="structure"
        :title="t('plans.structure.editorTitle', { name: resource.name })"
        :initial="structure"
        :readonly="!canManage"
        :save="save"
        :reload="reload"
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
