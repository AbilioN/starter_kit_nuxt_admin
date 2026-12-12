<script setup lang="ts">
import { PlanService } from '~/services/PlanService';
import { crmErrorMessage } from '~/utils/crm';
import type { PlanArea, PlanElement, PlanElementType, PlanGenerator } from '~/types/plans';

/**
 * "Fill this area" (root docs/28 §7.2): the server's generators, never a
 * copy in TypeScript. Rows of seats for a theatre or a ceremony, or a grid
 * of tables for a banquet; the area is the selected shape, or the room.
 */
const props = defineProps<{
  modelValue: boolean;
  area: PlanArea;
  areaIsRoom: boolean;
  types: PlanElementType[];
  chairModels: PlanElementType[];
  labelOf: (type: PlanElementType) => string;
}>();

const emit = defineEmits<{
  'update:modelValue': [open: boolean];
  generated: [elements: PlanElement[]];
}>();

const { t } = useI18n();
const service = new PlanService();

const generator = ref<PlanGenerator>('banquet');
const busy = ref(false);
const error = ref<string | null>(null);

const rowTypes = computed(() => props.types.filter(type => type.category === 'row' && type.seat_rule?.type === 'row'));
const tableTypes = computed(() => props.types.filter(type => type.category === 'table' && !!type.seat_rule));

const rows = reactive({
  type: 'seat_row',
  seat_spacing: 50,
  row_spacing: 90,
  aisle_width: 120,
  blocks: 2,
  first_row: 'A',
  section: '',
  chair: 'chair',
});

const banquet = reactive({
  type: '',
  gap: 60,
  start_number: 1,
  section: '',
  chair: 'chair',
});

watch(() => props.modelValue, (open) => {
  if (!open) return;
  error.value = null;
  if (!tableTypes.value.some(type => type.key === banquet.type)) {
    banquet.type = tableTypes.value.find(type => type.key === 'round_table_10')?.key ?? tableTypes.value[0]?.key ?? '';
  }
  if (!rowTypes.value.some(type => type.key === rows.type)) rows.type = rowTypes.value[0]?.key ?? 'seat_row';
});

const typeItems = (list: PlanElementType[]) => list.map(type => ({ value: type.key, title: props.labelOf(type) }));
const chairItems = computed(() => props.chairModels.map(type => ({ value: type.key, title: props.labelOf(type) })));

const optional = (value: string) => (value.trim() === '' ? undefined : value.trim());

const run = async () => {
  busy.value = true;
  error.value = null;
  try {
    const area = { ...props.area };
    const chair = (value: string) => (value && value !== 'chair' ? value : undefined);
    const elements = generator.value === 'rows'
      ? await service.generate('rows', {
        area,
        type: rows.type,
        seat_spacing: Number(rows.seat_spacing),
        row_spacing: Number(rows.row_spacing),
        aisle_width: Number(rows.aisle_width),
        blocks: Number(rows.blocks),
        first_row: optional(rows.first_row),
        section: optional(rows.section),
        chair: chair(rows.chair),
      })
      : await service.generate('banquet', {
        area,
        type: banquet.type,
        gap: Number(banquet.gap),
        start_number: Number(banquet.start_number),
        section: optional(banquet.section),
        chair: chair(banquet.chair),
      });

    if (elements.length === 0) {
      error.value = t('plans.generator.nothingFits');
      return;
    }
    emit('generated', elements);
    emit('update:modelValue', false);
  } catch (e) {
    error.value = crmErrorMessage(e);
  } finally {
    busy.value = false;
  }
};
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="520" @update:model-value="(v: boolean) => emit('update:modelValue', v)">
    <v-card>
      <v-card-title>{{ t('plans.generator.title') }}</v-card-title>
      <v-card-text>
        <p class="text-body-2 text-medium-emphasis mb-3">
          {{ areaIsRoom ? t('plans.generator.areaRoom') : t('plans.generator.areaShape') }}
          ({{ (area.w / 100).toFixed(1) }} × {{ (area.h / 100).toFixed(1) }} m)
        </p>
        <v-btn-toggle v-model="generator" mandatory density="compact" variant="outlined" divided class="mb-4">
          <v-btn value="banquet" data-testid="generator-banquet">{{ t('plans.generator.banquet') }}</v-btn>
          <v-btn value="rows" data-testid="generator-rows">{{ t('plans.generator.rows') }}</v-btn>
        </v-btn-toggle>

        <template v-if="generator === 'banquet'">
          <v-select v-model="banquet.type" :items="typeItems(tableTypes)" :label="t('plans.generator.tableType')" variant="outlined" density="compact" data-testid="generator-table-type" />
          <div class="d-flex ga-2">
            <v-text-field v-model="banquet.gap" :label="t('plans.generator.gap')" type="number" suffix="cm" variant="outlined" density="compact" />
            <v-text-field v-model="banquet.start_number" :label="t('plans.generator.startNumber')" type="number" variant="outlined" density="compact" />
          </div>
          <div class="d-flex ga-2">
            <v-text-field v-model="banquet.section" :label="t('plans.editor.section')" variant="outlined" density="compact" />
            <v-select v-model="banquet.chair" :items="chairItems" :label="t('plans.editor.chairModel')" variant="outlined" density="compact" />
          </div>
        </template>

        <template v-else>
          <v-select v-model="rows.type" :items="typeItems(rowTypes)" :label="t('plans.generator.rowType')" variant="outlined" density="compact" />
          <div class="d-flex ga-2">
            <v-text-field v-model="rows.seat_spacing" :label="t('plans.generator.seatSpacing')" type="number" suffix="cm" variant="outlined" density="compact" />
            <v-text-field v-model="rows.row_spacing" :label="t('plans.generator.rowSpacing')" type="number" suffix="cm" variant="outlined" density="compact" />
          </div>
          <div class="d-flex ga-2">
            <v-text-field v-model="rows.blocks" :label="t('plans.generator.blocks')" type="number" min="1" max="4" variant="outlined" density="compact" />
            <v-text-field v-model="rows.aisle_width" :label="t('plans.generator.aisleWidth')" type="number" suffix="cm" variant="outlined" density="compact" />
            <v-text-field v-model="rows.first_row" :label="t('plans.generator.firstRow')" variant="outlined" density="compact" maxlength="2" />
          </div>
          <div class="d-flex ga-2">
            <v-text-field v-model="rows.section" :label="t('plans.editor.section')" variant="outlined" density="compact" />
            <v-select v-model="rows.chair" :items="chairItems" :label="t('plans.editor.chairModel')" variant="outlined" density="compact" />
          </div>
        </template>

        <v-alert v-if="error" type="error" variant="tonal" density="compact">{{ error }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="emit('update:modelValue', false)">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="generator === 'banquet' && !banquet.type" data-testid="generator-run" @click="run">{{ t('plans.generator.run') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
