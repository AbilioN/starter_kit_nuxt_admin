<script setup lang="ts">
import type {
  PlanCategory, PlanElementDefaults, PlanElementType, PlanElementTypeDraft, PlanKind, PlanLayer, SeatRule,
} from '~/types/plans';
import { PLAN_CATEGORIES, PLAN_KINDS, PLAN_LAYERS } from '~/types/plans';

/**
 * Creating or editing a catalogue type (root docs/28 §5): a shape, a default
 * size, where its seats go, its colours and icon, kind-specific starting
 * values, and an optional unit price — which is what makes it a priced extra
 * (a Tiffany chair, a photo booth) on every plan that uses it.
 */
const props = defineProps<{
  modelValue: boolean;
  type: PlanElementType | null;
  saving: boolean;
}>();

const emit = defineEmits<{
  'update:modelValue': [open: boolean];
  save: [draft: PlanElementTypeDraft];
}>();

const { t } = useI18n();

const LOCALES = ['en', 'pt', 'es', 'fr'] as const;
type RuleType = 'none' | SeatRule['type'];

const form = reactive({
  key: '',
  labels: { en: '', pt: '', es: '', fr: '' } as Record<(typeof LOCALES)[number], string>,
  category: 'decor' as PlanCategory,
  kind: 'rect' as PlanKind,
  layer: 'furniture' as PlanLayer,
  default_w: 100,
  default_h: 100,
  rule: 'none' as RuleType,
  count: 10,
  spacing: 60,
  ends: false,
  fill: '#FFFFFF',
  stroke: '#334155',
  icon: '',
  unit_price: '',
  thickness: 20,
  angle: 90,
  leaves: 1,
  density: 0,
  text: '',
  font_size: 30,
});

watch(() => props.modelValue, (open) => {
  if (!open) return;
  const type = props.type;
  const rule = type?.seat_rule ?? null;
  const d: PlanElementDefaults = type?.defaults ?? {};
  Object.assign(form, {
    key: type?.key ?? '',
    labels: { en: '', pt: '', es: '', fr: '', ...(type?.labels ?? {}) },
    category: type?.category ?? 'decor',
    kind: type?.kind ?? 'rect',
    layer: type?.layer ?? 'furniture',
    default_w: type?.default_w ?? 100,
    default_h: type?.default_h ?? 100,
    rule: (rule?.type ?? 'none') as RuleType,
    count: rule?.type === 'around' ? rule.count : 10,
    spacing: rule && (rule.type === 'sides' || rule.type === 'row') ? rule.spacing : 60,
    ends: rule?.type === 'sides' ? !!rule.ends : false,
    fill: type?.style?.fill ?? '#FFFFFF',
    stroke: type?.style?.stroke ?? '#334155',
    icon: type?.icon ?? '',
    unit_price: type?.unit_price ?? '',
    thickness: d.thickness ?? 20,
    angle: d.angle ?? 90,
    leaves: d.leaves ?? 1,
    density: d.zone?.standing_per_m2 ?? 0,
    text: d.text ?? '',
    font_size: d.font_size ?? 30,
  });
});

const items = <T extends string>(values: readonly T[], prefix: string) => values.map(v => ({ value: v, title: t(`${prefix}.${v}`) }));
const categoryItems = computed(() => items(PLAN_CATEGORIES, 'plans.categories'));
const kindItems = computed(() => items(PLAN_KINDS, 'plans.kinds'));
const layerItems = computed(() => items(PLAN_LAYERS, 'plans.layers'));
const ruleItems = computed(() => items(['none', 'around', 'sides', 'row', 'single'] as const, 'plans.seatRules'));

const keyValid = computed(() => /^[a-z0-9_]{2,40}$/.test(form.key));
const iconValid = computed(() => form.icon.length <= 4096 && /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]*$/.test(form.icon));
const valid = computed(() => (props.type || keyValid.value) && iconValid.value && Object.values(form.labels).some(l => l.trim() !== '')
  && Number(form.default_w) > 0 && Number(form.default_h) > 0);

const isZone = computed(() => form.category === 'zone');

const submit = () => {
  if (!valid.value) return;

  const rule: SeatRule | null = form.rule === 'none'
    ? null
    : form.rule === 'around'
      ? { type: 'around', count: Math.max(1, Math.floor(Number(form.count))) }
      : form.rule === 'sides'
        ? { type: 'sides', spacing: Math.max(20, Math.round(Number(form.spacing))), ends: form.ends }
        : form.rule === 'row'
          ? { type: 'row', spacing: Math.max(20, Math.round(Number(form.spacing))) }
          : { type: 'single' };

  const defaults: PlanElementDefaults = {};
  if (form.kind === 'polyline') defaults.thickness = Number(form.thickness);
  if (form.kind === 'arc') {
    defaults.angle = Number(form.angle);
    defaults.leaves = Number(form.leaves) === 2 ? 2 : 1;
  }
  if (isZone.value && Number(form.density) > 0) defaults.zone = { standing_per_m2: Number(form.density) };
  if (form.kind === 'text') {
    // An empty string reaches the server as null, which is not a text.
    if (form.text.trim() !== '') defaults.text = form.text.trim();
    defaults.font_size = Number(form.font_size);
  }
  // A polygon placed whole (the triangle shape) keeps the points it came with:
  // this form has no field for them, and losing them turns it into a free shape.
  const points = props.type?.defaults?.points;
  if (form.kind === 'polygon' && Array.isArray(points) && points.length >= 3) defaults.points = points;

  const labels = Object.fromEntries(Object.entries(form.labels).filter(([, v]) => v.trim() !== '').map(([k, v]) => [k, v.trim()]));
  const price = String(form.unit_price ?? '').trim().replace(',', '.');

  const draft: PlanElementTypeDraft = {
    labels,
    category: form.category,
    kind: form.kind,
    layer: form.layer,
    // Whole centimetres, as the catalogue stores them.
    default_w: Math.round(Number(form.default_w)),
    default_h: Math.round(Number(form.default_h)),
    seat_rule: rule,
    style: {
      fill: form.fill || null,
      stroke: form.stroke || null,
      // Not on the form either: kept, so a save does not reset a line's width.
      ...(props.type?.style?.stroke_width != null ? { stroke_width: props.type.style.stroke_width } : {}),
    },
    icon: form.icon.trim() || null,
    defaults: Object.keys(defaults).length > 0 ? defaults : null,
    unit_price: price === '' ? null : price,
  };
  if (!props.type) draft.key = form.key;

  emit('save', draft);
};
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="640" scrollable @update:model-value="(v: boolean) => emit('update:modelValue', v)">
    <v-card>
      <v-card-title>{{ type ? t('plans.catalogue.edit') : t('plans.catalogue.new') }}</v-card-title>
      <v-card-text>
        <v-alert v-if="type?.is_system" type="info" variant="tonal" density="compact" class="mb-3">{{ t('plans.catalogue.systemHint') }}</v-alert>

        <v-text-field
          v-model="form.key"
          :label="t('plans.catalogue.key')"
          :hint="t('plans.catalogue.keyHint')"
          persistent-hint
          :disabled="!!type"
          :error="!type && form.key !== '' && !keyValid"
          variant="outlined"
          density="compact"
          class="mb-2"
          data-testid="type-key"
        />

        <div class="text-subtitle-2 mb-1">{{ t('plans.catalogue.names') }}</div>
        <div class="d-flex flex-wrap ga-2">
          <v-text-field
            v-for="loc in LOCALES"
            :key="loc"
            v-model="form.labels[loc]"
            :label="loc.toUpperCase()"
            variant="outlined"
            density="compact"
            style="min-width: 130px"
            :data-testid="`type-label-${loc}`"
          />
        </div>

        <div class="d-flex flex-wrap ga-2">
          <v-select v-model="form.category" :items="categoryItems" :label="t('plans.catalogue.category')" variant="outlined" density="compact" style="min-width: 160px" />
          <v-select v-model="form.kind" :items="kindItems" :label="t('plans.catalogue.kind')" variant="outlined" density="compact" style="min-width: 140px" />
          <v-select v-model="form.layer" :items="layerItems" :label="t('plans.catalogue.layer')" variant="outlined" density="compact" style="min-width: 140px" />
        </div>

        <div class="d-flex ga-2">
          <v-text-field v-model="form.default_w" :label="t('plans.editor.width')" type="number" suffix="cm" variant="outlined" density="compact" />
          <v-text-field v-model="form.default_h" :label="t('plans.editor.depth')" type="number" suffix="cm" variant="outlined" density="compact" />
          <v-text-field v-model="form.unit_price" :label="t('plans.catalogue.unitPrice')" :hint="t('plans.catalogue.unitPriceHint')" persistent-hint variant="outlined" density="compact" data-testid="type-price" />
        </div>

        <div class="d-flex ga-2 mt-2 align-center">
          <v-select v-model="form.rule" :items="ruleItems" :label="t('plans.catalogue.seatRule')" variant="outlined" density="compact" style="max-width: 220px" />
          <v-text-field v-if="form.rule === 'around'" v-model="form.count" :label="t('plans.editor.seatCount')" type="number" variant="outlined" density="compact" />
          <v-text-field v-if="form.rule === 'sides' || form.rule === 'row'" v-model="form.spacing" :label="t('plans.catalogue.spacing')" type="number" suffix="cm" variant="outlined" density="compact" />
          <v-checkbox v-if="form.rule === 'sides'" v-model="form.ends" :label="t('plans.catalogue.ends')" density="compact" hide-details />
        </div>

        <div class="d-flex ga-2">
          <v-text-field v-model="form.fill" :label="t('plans.editor.fill')" type="color" variant="outlined" density="compact" />
          <v-text-field v-model="form.stroke" :label="t('plans.editor.stroke')" type="color" variant="outlined" density="compact" />
        </div>

        <div class="d-flex ga-2">
          <v-text-field v-if="form.kind === 'polyline'" v-model="form.thickness" :label="t('plans.editor.thickness')" type="number" suffix="cm" variant="outlined" density="compact" />
          <template v-if="form.kind === 'arc'">
            <v-text-field v-model="form.angle" :label="t('plans.editor.angle')" type="number" suffix="°" variant="outlined" density="compact" />
            <v-select v-model="form.leaves" :items="[1, 2].map(n => ({ value: n, title: t('plans.editor.leaves', { n }, n) }))" :label="t('plans.catalogue.leaves')" variant="outlined" density="compact" />
          </template>
          <v-text-field v-if="isZone" v-model="form.density" :label="t('plans.editor.standingDensity')" type="number" step="0.5" variant="outlined" density="compact" />
          <template v-if="form.kind === 'text'">
            <v-text-field v-model="form.text" :label="t('plans.editor.text')" variant="outlined" density="compact" />
            <v-text-field v-model="form.font_size" :label="t('plans.editor.fontSize')" type="number" suffix="cm" variant="outlined" density="compact" />
          </template>
        </div>

        <div class="d-flex ga-3 align-start">
          <v-textarea
            v-model="form.icon"
            :label="t('plans.catalogue.icon')"
            :hint="t('plans.catalogue.iconHint')"
            persistent-hint
            :error="!iconValid"
            variant="outlined"
            density="compact"
            rows="2"
            auto-grow
            class="flex-grow-1"
          />
          <div class="type-icon-preview" :style="{ background: form.fill, borderColor: form.stroke }">
            <svg v-if="form.icon && iconValid" viewBox="0 0 24 24" width="32" height="32"><path :d="form.icon" :fill="form.stroke" /></svg>
          </div>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="emit('update:modelValue', false)">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="saving" :disabled="!valid" data-testid="type-save" @click="submit">{{ t('common.actions.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.type-icon-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border: 2px solid;
  border-radius: 6px;
  flex: 0 0 auto;
}
</style>
