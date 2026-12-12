<script setup lang="ts">
import PlanElementTypeDialog from '~/components/plans/PlanElementTypeDialog.vue';
import type { PlanElementType, PlanElementTypeDraft, SeatRule } from '~/types/plans';
import { PLAN_CATEGORIES } from '~/types/plans';

/**
 * The element catalogue (root docs/28 §5): what the editor's palette offers.
 * It is all data, no runtime DDL — a tenant-defined type is a row. System
 * types can be edited and retired, never deleted; prices are the tenant's.
 */
definePageMeta({ middleware: ['auth', 'permissions'] });

const { t, locale } = useI18n();
const { hasPermission } = usePermissions();
const catalogue = usePlanCatalogue();

const canManage = computed(() => hasPermission('resource-manage'));
const showRetired = ref(false);
const category = ref<string | null>(null);

const rows = computed(() => catalogue.types.value
  .filter(type => showRetired.value || type.is_active)
  .filter(type => !category.value || type.category === category.value)
  .sort((a, b) => PLAN_CATEGORIES.indexOf(a.category) - PLAN_CATEGORIES.indexOf(b.category) || a.position - b.position));

const categoryItems = computed(() => PLAN_CATEGORIES.map(c => ({ value: c, title: t(`plans.categories.${c}`) })));

const ruleText = (rule: SeatRule | null): string => {
  if (!rule) return '—';
  switch (rule.type) {
    case 'around': return t('plans.seatRuleText.around', { n: rule.count });
    case 'sides': return t(rule.ends ? 'plans.seatRuleText.sidesEnds' : 'plans.seatRuleText.sides', { spacing: rule.spacing });
    case 'row': return t('plans.seatRuleText.row', { spacing: rule.spacing });
    default: return t('plans.seatRules.single');
  }
};

const price = (type: PlanElementType) => (type.unit_price === null || type.unit_price === ''
  ? '—'
  : Number(type.unit_price).toLocaleString(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const dialog = ref(false);
const editing = ref<PlanElementType | null>(null);

const openNew = () => {
  editing.value = null;
  dialog.value = true;
};

const openEdit = (type: PlanElementType) => {
  editing.value = type;
  dialog.value = true;
};

const onSave = async (draft: PlanElementTypeDraft) => {
  const ok = editing.value ? await catalogue.update(editing.value.id, draft) : await catalogue.create(draft);
  if (ok) dialog.value = false;
};

onMounted(() => catalogue.load(true));
</script>

<template>
  <div class="pb-16">
    <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/settings/spaces" class="mb-2">{{ t('plans.resources.title') }}</v-btn>
    <div class="d-flex align-center flex-wrap ga-2 mb-1">
      <h2 class="text-h5">{{ t('plans.catalogue.title') }}</h2>
      <v-spacer />
      <v-btn v-if="canManage" color="primary" variant="flat" prepend-icon="mdi-plus" data-testid="type-new" @click="openNew">{{ t('plans.catalogue.new') }}</v-btn>
    </div>
    <p class="text-body-2 text-medium-emphasis mb-4">{{ t('plans.catalogue.subtitle') }}</p>

    <v-alert v-if="catalogue.error.value" type="error" variant="tonal" class="mb-4" closable @click:close="catalogue.error.value = null">{{ catalogue.error.value }}</v-alert>
    <v-progress-linear v-if="catalogue.loading.value" indeterminate class="mb-2" />

    <div class="d-flex align-center ga-3 mb-2">
      <v-select v-model="category" :items="categoryItems" :label="t('plans.catalogue.category')" variant="outlined" density="compact" hide-details clearable style="max-width: 240px" />
      <v-checkbox v-model="showRetired" :label="t('plans.resources.showRetired')" density="compact" hide-details />
    </div>

    <v-card elevation="0" border>
      <v-table density="compact" data-testid="type-list">
        <thead>
          <tr>
            <th />
            <th>{{ t('common.labels.name') }}</th>
            <th>{{ t('plans.catalogue.category') }}</th>
            <th>{{ t('plans.catalogue.size') }}</th>
            <th>{{ t('plans.catalogue.seatRule') }}</th>
            <th>{{ t('plans.catalogue.unitPrice') }}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="type in rows" :key="type.id" :class="{ 'text-medium-emphasis': !type.is_active }" :data-testid="`type-row-${type.key}`">
            <td style="width: 36px">
              <span class="type-swatch" :style="{ background: type.style?.fill ?? '#FFFFFF', borderColor: type.style?.stroke ?? '#334155', borderRadius: type.kind === 'circle' || type.kind === 'ellipse' ? '50%' : '3px' }">
                <svg v-if="type.icon" viewBox="0 0 24 24" width="14" height="14"><path :d="type.icon" :fill="type.style?.stroke ?? '#334155'" /></svg>
              </span>
            </td>
            <td>
              {{ catalogue.labelOf(type) }}
              <div class="text-caption text-medium-emphasis">{{ type.key }} · {{ t(`plans.kinds.${type.kind}`) }} · {{ t(`plans.layers.${type.layer}`) }}</div>
            </td>
            <td>
              {{ t(`plans.categories.${type.category}`) }}
              <v-chip v-if="type.is_system" size="x-small" variant="tonal" class="ml-1">{{ t('plans.catalogue.system') }}</v-chip>
              <v-chip v-if="!type.is_active" size="x-small" variant="tonal" class="ml-1">{{ t('plans.retired') }}</v-chip>
            </td>
            <td class="text-no-wrap">{{ type.default_w }} × {{ type.default_h }} cm</td>
            <td>{{ ruleText(type.seat_rule) }}</td>
            <td>{{ price(type) }}</td>
            <td class="text-right text-no-wrap">
              <template v-if="canManage">
                <v-btn icon="mdi-pencil" size="x-small" variant="text" :data-testid="`type-edit-${type.key}`" @click="openEdit(type)" />
                <v-btn v-if="type.is_active" icon="mdi-eye-off" size="x-small" variant="text" :title="t('plans.retire')" @click="catalogue.retire(type.id)" />
                <v-btn v-else icon="mdi-eye" size="x-small" variant="text" :title="t('plans.reactivate')" @click="catalogue.reactivate(type.id)" />
              </template>
            </td>
          </tr>
        </tbody>
      </v-table>
    </v-card>

    <PlanElementTypeDialog v-model="dialog" :type="editing" :saving="catalogue.saving.value" @save="onSave" />
  </div>
</template>

<style scoped>
.type-swatch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 1.5px solid;
}
</style>
