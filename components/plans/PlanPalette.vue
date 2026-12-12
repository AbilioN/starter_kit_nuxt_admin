<script setup lang="ts">
import type { PlanCategory, PlanElementType } from '~/types/plans';
import { PLAN_CATEGORIES } from '~/types/plans';
import { defaultPoints, isDrawnType } from '~/utils/plans/factory';

/**
 * The editor's palette: the catalogue's active types for the layers being
 * edited, grouped by category. A click arms the type (the next click on the
 * plan places it; a wall or a zone is then drawn point by point); a type can
 * also be dragged onto the plan.
 */
const props = defineProps<{
  types: PlanElementType[];
  armed: string | null;
  labelOf: (type: PlanElementType) => string;
}>();

const emit = defineEmits<{ arm: [type: PlanElementType] }>();

const { t } = useI18n();
const filter = ref('');

const groups = computed(() => {
  const term = filter.value.trim().toLowerCase();
  const matches = props.types.filter(type => !term || props.labelOf(type).toLowerCase().includes(term) || type.key.includes(term));
  return PLAN_CATEGORIES
    .map((category: PlanCategory) => ({ category, items: matches.filter(type => type.category === category) }))
    .filter(g => g.items.length > 0);
});

const onDragStart = (evt: DragEvent, type: PlanElementType) => {
  evt.dataTransfer?.setData('text/plan-type', type.key);
  if (evt.dataTransfer) evt.dataTransfer.effectAllowed = 'copy';
};

/** A small swatch drawn from the type's own style and icon. */
const swatch = (type: PlanElementType) => (glyph(type)
  ? { background: 'transparent', borderColor: 'transparent' }
  : {
      background: type.style?.fill ?? '#FFFFFF',
      borderColor: type.style?.stroke ?? '#334155',
      borderRadius: type.kind === 'circle' || type.kind === 'ellipse' ? '50%' : '3px',
    });

/**
 * Lines and polygons are not boxes: they get their outline instead, in a
 * 14 × 14 view — a triangle from its own points, a free shape as a pentagon.
 */
const glyph = (type: PlanElementType): { points: string | null } | null => {
  if (type.kind === 'polyline') return { points: null };
  if (type.kind !== 'polygon') return null;
  const points = defaultPoints(type);
  if (!points) return { points: '7,1 13,5.5 11,13 3,13 1,5.5' };
  const w = type.default_w || 1;
  const h = type.default_h || 1;
  return { points: points.map(([x, y]) => `${(7 + (x / w) * 12).toFixed(1)},${(7 + (y / h) * 12).toFixed(1)}`).join(' ') };
};
</script>

<template>
  <div class="plan-palette">
    <v-text-field
      v-model="filter"
      :placeholder="t('plans.editor.paletteFilter')"
      prepend-inner-icon="mdi-magnify"
      variant="outlined"
      density="compact"
      hide-details
      clearable
      class="mb-2"
    />
    <div v-for="group in groups" :key="group.category" class="mb-2">
      <div class="text-caption text-medium-emphasis text-uppercase mb-1">{{ t(`plans.categories.${group.category}`) }}</div>
      <div
        v-for="type in group.items"
        :key="type.key"
        class="plan-palette__item"
        :class="{ 'plan-palette__item--armed': armed === type.key }"
        :data-testid="`palette-${type.key}`"
        draggable="true"
        @dragstart="onDragStart($event, type)"
        @click="emit('arm', type)"
      >
        <span class="plan-palette__swatch" :style="swatch(type)">
          <svg v-if="type.icon" viewBox="0 0 24 24" width="14" height="14"><path :d="type.icon" :fill="type.style?.stroke ?? '#334155'" /></svg>
          <svg v-else-if="glyph(type)" viewBox="0 0 14 14" width="16" height="16">
            <line v-if="!glyph(type)?.points" x1="1" y1="12" x2="13" y2="2" :stroke="type.style?.stroke ?? '#334155'" stroke-width="2" />
            <polygon v-else :points="glyph(type)?.points ?? ''" :fill="type.style?.fill ?? '#FFFFFF'" :stroke="type.style?.stroke ?? '#334155'" stroke-width="1" />
          </svg>
        </span>
        <span class="text-body-2 text-truncate">{{ labelOf(type) }}</span>
        <v-icon v-if="isDrawnType(type)" size="x-small" class="ml-auto text-medium-emphasis" :title="t('plans.editor.drawHint')">mdi-vector-polyline</v-icon>
      </div>
    </div>
    <p v-if="groups.length === 0" class="text-caption text-medium-emphasis">{{ t('plans.editor.paletteEmpty') }}</p>
  </div>
</template>

<style scoped>
.plan-palette__item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 6px;
  border-radius: 6px;
  cursor: pointer;
  user-select: none;
}

.plan-palette__item:hover {
  background: rgba(var(--v-theme-primary), 0.06);
}

.plan-palette__item--armed {
  background: rgba(var(--v-theme-primary), 0.14);
}

.plan-palette__swatch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  border: 1.5px solid;
}
</style>
