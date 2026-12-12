<script setup lang="ts">
import type { PlanEditorState } from '~/composables/usePlanEditor';
import type { PlanElement, PlanElementType, SeatRule } from '~/types/plans';
import PlanColourField from '~/components/plans/PlanColourField.vue';
import {
  reseat, reseatElement, relabelSeats, seatsAreChairs, setShapeSeats, shapeSeatMode, shapeSeatModes,
  SHAPE_MAX_SEATS, widthForSeats, type ShapeSeatMode,
} from '~/utils/plans/seats';
import { round1 } from '~/utils/plans/geometry';
import { nextTableNumber } from '~/utils/plans/factory';

/**
 * What the selection is, and what can be changed about it. Every edit goes
 * straight into the drawing and reports `changed`; the editor turns a burst
 * of edits into one undo step.
 */
const props = defineProps<{
  editor: PlanEditorState;
  mode: 'structure' | 'layout';
  typesByKey: Map<string, PlanElementType>;
  chairModels: PlanElementType[];
  labelOf: (type: PlanElementType) => string;
  readonly?: boolean;
  /** The generators need `resource-manage`; an event's editor may not have it. Always passed: an absent boolean prop reads false. */
  canGenerate?: boolean;
}>();

const emit = defineEmits<{ changed: []; 'fill-area': [] }>();

const { t } = useI18n();

const selected = computed(() => props.editor.selected.value);
const single = computed<PlanElement | null>(() => (selected.value.length === 1 ? selected.value[0] : null));
const typeOf = (el: PlanElement | null) => (el?.type ? props.typesByKey.get(el.type) ?? null : null);
const singleType = computed(() => typeOf(single.value));
const rule = computed<SeatRule | null>(() => singleType.value?.seat_rule ?? null);

const changed = () => emit('changed');

const num = (value: unknown, fallback = 0): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
};

/* ── geometry ─────────────────────────────────────────────────────────── */

const setGeometry = (key: 'x' | 'y' | 'w' | 'h' | 'rotation', value: unknown) => {
  const el = single.value;
  if (!el) return;
  const n = num(value, el[key]);
  if ((key === 'w' || key === 'h') && n <= 0) return;
  if ((key === 'w' || key === 'h') && el.points) {
    const factor = n / (el[key] || 1);
    el.points = el.points.map(([px, py]) => (key === 'w' ? [round1(px * factor), py] : [px, round1(py * factor)]));
  }
  el[key] = round1(n);
  if (key === 'w' || key === 'h') {
    const seats = reseatElement(el, singleType.value);
    if (seats) el.seats = seats;
  }
  changed();
};

/* ── seats ────────────────────────────────────────────────────────────── */

const seatCount = computed(() => single.value?.seats?.length ?? 0);

const setSeatCount = (value: unknown) => {
  const el = single.value;
  const r = rule.value;
  if (!el || !r || r.type === 'single') return;
  const n = Math.max(0, Math.min(200, Math.floor(num(value, seatCount.value))));
  if (r.type === 'around') {
    el.seats = reseat(el, r, n);
  } else {
    el.w = widthForSeats(r, n, el.w);
    el.seats = reseat(el, r);
  }
  changed();
};

/* ── a shape's seats (docs/28 §15.7) ───────────────────────────────────── */

const isShape = computed(() => singleType.value?.category === 'shape');
const shapeModes = computed<ShapeSeatMode[]>(() => (single.value ? shapeSeatModes(single.value.kind) : []));
const shapeMode = computed<ShapeSeatMode>(() => (single.value ? shapeSeatMode(single.value) : 'none'));
const shapeCount = computed(() => Number(single.value?.props?.seat_count ?? single.value?.seats?.length ?? 0));

/**
 * A seated shape gets a number, like a table, the first time it takes
 * seats: its seats then read "5 · 2" on a ticket rather than a bare "2"
 * that every other shape would share.
 */
const numberIfUnlabelled = (el: PlanElement) => {
  if (el.label) return;
  const n = nextTableNumber(props.editor.doc.value);
  el.label = String(n);
  el.props = { ...(el.props ?? {}), table_number: n };
};

const setShapeMode = (mode: ShapeSeatMode | null) => {
  const el = single.value;
  if (!el || !mode || mode === shapeMode.value) return;
  setShapeSeats(el, mode);
  if (mode !== 'none') numberIfUnlabelled(el);
  changed();
};

const setShapeCount = (value: unknown) => {
  const el = single.value;
  const mode = shapeMode.value;
  if (!el || (mode !== 'around' && mode !== 'sides')) return;
  const n = Math.floor(num(value, shapeCount.value));
  setShapeSeats(el, mode, Math.max(mode === 'sides' ? 2 : 1, Math.min(SHAPE_MAX_SEATS, n)));
  changed();
};

const setTableNumber = (value: unknown) => {
  const el = single.value;
  if (!el) return;
  const n = Math.max(1, Math.floor(num(value, 1)));
  const old = el.props?.table_number;
  el.props = { ...(el.props ?? {}), table_number: n };
  // The label follows the number unless someone renamed the table.
  if (!el.label || el.label === String(old ?? '')) el.label = String(n);
  changed();
};

const setRowLabel = (value: string | null) => {
  const el = single.value;
  if (!el) return;
  el.props = { ...(el.props ?? {}), row_label: (value ?? '').trim().slice(0, 10) };
  relabelSeats(el, rule.value);
  changed();
};

/** Elements of the selection whose seats are chairs (tables and rows). */
const chairHolders = computed(() => selected.value.filter(el => seatsAreChairs(typeOf(el)?.category) && (el.seats?.length ?? 0) > 0));
const seatHolders = computed(() => selected.value.filter(el => (el.seats?.length ?? 0) > 0));

/** The value every seat of the selection shares, or null when they differ. */
const sharedSeatValue = (key: 'section' | 'chair', holders: PlanElement[]): string | null => {
  const values = new Set(holders.flatMap(el => (el.seats ?? []).map(s => s[key] ?? '')));
  return values.size === 1 ? [...values][0] : null;
};

const section = computed(() => sharedSeatValue('section', seatHolders.value));
const chair = computed(() => {
  const v = sharedSeatValue('chair', chairHolders.value);
  return v === '' ? 'chair' : v;
});

const knownSections = computed(() => {
  const all = new Set<string>();
  for (const el of props.editor.doc.value.elements) for (const s of el.seats ?? []) if (s.section) all.add(s.section);
  return [...all].sort();
});

const setSection = (value: string | null) => {
  const v = (value ?? '').trim().slice(0, 40);
  for (const el of seatHolders.value) {
    el.seats = (el.seats ?? []).map(({ section: _old, ...seat }) => (v ? { ...seat, section: v } : seat));
  }
  changed();
};

const setChair = (key: string | null) => {
  for (const el of chairHolders.value) {
    // The standard chair is the default: left out, the document stays small.
    el.seats = (el.seats ?? []).map(({ chair: _old, ...seat }) => (key && key !== 'chair' ? { ...seat, chair: key } : seat));
  }
  changed();
};

const chairItems = computed(() => props.chairModels.map(type => ({
  value: type.key,
  title: type.unit_price ? `${props.labelOf(type)} (+${Number(type.unit_price).toFixed(2)})` : props.labelOf(type),
})));

/* ── style and kind-specific values ───────────────────────────────────── */

/** One value when every selected element shares it; null otherwise. */
const sharedStyle = (key: 'fill' | 'stroke'): string | null => {
  const values = new Set(selected.value.map(el => el.style?.[key] ?? null));
  return values.size === 1 ? [...values][0] : null;
};
/** A line has one colour, its stroke; a fill is meaningless on it. */
const allLines = computed(() => selected.value.length > 0 && selected.value.every(el => el.kind === 'polyline'));

const setStyle = (key: 'fill' | 'stroke', value: string | null) => {
  for (const el of selected.value) el.style = { ...(el.style ?? {}), [key]: value || null };
  changed();
};

const setNumber = (key: 'thickness' | 'angle' | 'font_size', value: unknown, min: number, max: number) => {
  const el = single.value;
  if (!el) return;
  el[key] = Math.min(max, Math.max(min, num(value, min)));
  if (key === 'thickness' && el.kind === 'polyline') el.h = Math.max(el.h, el.thickness ?? 1);
  changed();
};

const setLeaves = (value: number) => {
  if (!single.value) return;
  single.value.leaves = value === 2 ? 2 : 1;
  changed();
};

const setDensity = (value: unknown) => {
  const el = single.value;
  if (!el) return;
  const d = Math.min(10, Math.max(0, num(value, 0)));
  el.zone = d > 0 ? { standing_per_m2: d } : null;
  changed();
};

const setText = (key: 'label' | 'text', value: string | null) => {
  const el = single.value;
  if (!el) return;
  if (key === 'text') el.text = (value ?? '').slice(0, 500);
  else el.label = (value ?? '').slice(0, 120) || null;
  changed();
};

/* ── the room (structure, nothing selected) ───────────────────────────── */

const setBounds = (key: 'w' | 'h', metres: unknown) => {
  const cm = Math.round(num(metres, 0) * 100);
  if (cm < 100 || cm > 50000) return;
  props.editor.doc.value.bounds = { ...props.editor.doc.value.bounds, [key]: cm };
  changed();
};

const isZone = computed(() => !!single.value && (!!single.value.zone || singleType.value?.category === 'zone'));
</script>

<template>
  <div class="plan-props">
    <!-- Nothing selected -->
    <template v-if="selected.length === 0">
      <div class="text-subtitle-2 mb-2">{{ mode === 'structure' ? t('plans.editor.room') : t('plans.editor.layout') }}</div>
      <template v-if="mode === 'structure'">
        <div class="d-flex ga-2">
          <v-text-field
            :model-value="editor.doc.value.bounds.w / 100"
            :label="t('plans.editor.roomWidth')"
            type="number"
            suffix="m"
            variant="outlined"
            density="compact"
            :disabled="readonly"
            data-testid="room-width"
            @change="(e: Event) => setBounds('w', (e.target as HTMLInputElement).value)"
          />
          <v-text-field
            :model-value="editor.doc.value.bounds.h / 100"
            :label="t('plans.editor.roomDepth')"
            type="number"
            suffix="m"
            variant="outlined"
            density="compact"
            :disabled="readonly"
            data-testid="room-depth"
            @change="(e: Event) => setBounds('h', (e.target as HTMLInputElement).value)"
          />
        </div>
        <p class="text-caption text-medium-emphasis">{{ t('plans.editor.structureHint') }}</p>
      </template>
      <template v-else>
        <p class="text-caption text-medium-emphasis">{{ t('plans.editor.layoutHint') }}</p>
      </template>
      <v-btn v-if="!readonly && mode === 'layout' && canGenerate" size="small" variant="tonal" prepend-icon="mdi-view-grid-plus-outline" block class="mt-2" data-testid="fill-area" @click="emit('fill-area')">{{ t('plans.generator.open') }}</v-btn>
    </template>

    <template v-else>
      <div class="text-subtitle-2 mb-2">
        <template v-if="single">{{ singleType ? labelOf(singleType) : single.kind }}</template>
        <template v-else>{{ t('plans.editor.selectedCount', { n: selected.length }) }}</template>
      </div>

      <template v-if="single">
        <v-text-field
          v-if="single.kind === 'text'"
          :model-value="single.text ?? ''"
          :label="t('plans.editor.text')"
          variant="outlined"
          density="compact"
          :disabled="readonly"
          @update:model-value="(v: string) => setText('text', v)"
        />
        <v-text-field
          v-else
          :model-value="single.label ?? ''"
          :label="t('plans.editor.label')"
          variant="outlined"
          density="compact"
          :disabled="readonly"
          data-testid="prop-label"
          @update:model-value="(v: string) => setText('label', v)"
        />

        <div class="d-flex ga-2">
          <v-text-field :model-value="single.x" label="x" type="number" suffix="cm" variant="outlined" density="compact" :disabled="readonly" @change="(e: Event) => setGeometry('x', (e.target as HTMLInputElement).value)" />
          <v-text-field :model-value="single.y" label="y" type="number" suffix="cm" variant="outlined" density="compact" :disabled="readonly" @change="(e: Event) => setGeometry('y', (e.target as HTMLInputElement).value)" />
        </div>
        <div class="d-flex ga-2">
          <v-text-field :model-value="single.w" :label="t('plans.editor.width')" type="number" suffix="cm" variant="outlined" density="compact" :disabled="readonly" data-testid="prop-w" @change="(e: Event) => setGeometry('w', (e.target as HTMLInputElement).value)" />
          <v-text-field :model-value="single.h" :label="t('plans.editor.depth')" type="number" suffix="cm" variant="outlined" density="compact" :disabled="readonly" @change="(e: Event) => setGeometry('h', (e.target as HTMLInputElement).value)" />
        </div>
        <v-text-field :model-value="single.rotation" :label="t('plans.editor.rotation')" type="number" suffix="°" variant="outlined" density="compact" :disabled="readonly" @change="(e: Event) => setGeometry('rotation', (e.target as HTMLInputElement).value)" />

        <template v-if="isShape && shapeModes.length > 0">
          <div class="text-caption text-medium-emphasis mb-1">{{ t('plans.editor.shapeSeats') }}</div>
          <v-chip-group
            :model-value="shapeMode"
            mandatory
            column
            selected-class="text-primary"
            class="mb-1"
            :disabled="readonly"
            data-testid="prop-seat-mode"
            @update:model-value="setShapeMode"
          >
            <v-chip
              v-for="m in shapeModes"
              :key="m"
              :value="m"
              size="small"
              variant="outlined"
              filter
              :disabled="readonly"
              :data-testid="`prop-seat-mode-${m}`"
            >{{ t(`plans.editor.shapeSeatModes.${m}`) }}</v-chip>
          </v-chip-group>
          <v-text-field
            v-if="shapeMode === 'around' || shapeMode === 'sides'"
            :model-value="shapeCount"
            :label="t('plans.editor.seatCount')"
            type="number"
            :min="shapeMode === 'sides' ? 2 : 1"
            :max="SHAPE_MAX_SEATS"
            variant="outlined"
            density="compact"
            class="mb-2"
            :disabled="readonly"
            data-testid="prop-shape-seat-count"
            @change="(e: Event) => setShapeCount((e.target as HTMLInputElement).value)"
          />
        </template>

        <v-text-field
          v-if="singleType?.category === 'table'"
          :model-value="single.props?.table_number ?? ''"
          :label="t('plans.editor.tableNumber')"
          type="number"
          variant="outlined"
          density="compact"
          :disabled="readonly"
          data-testid="prop-table-number"
          @change="(e: Event) => setTableNumber((e.target as HTMLInputElement).value)"
        />
        <v-text-field
          v-if="singleType?.category === 'row'"
          :model-value="String(single.props?.row_label ?? '')"
          :label="t('plans.editor.rowLabel')"
          variant="outlined"
          density="compact"
          :disabled="readonly"
          @update:model-value="setRowLabel"
        />
        <v-text-field
          v-if="rule && rule.type !== 'single'"
          :model-value="seatCount"
          :label="t('plans.editor.seatCount')"
          :hint="rule.type === 'around' ? undefined : t('plans.editor.seatCountHint')"
          :persistent-hint="rule.type !== 'around'"
          type="number"
          variant="outlined"
          density="compact"
          :disabled="readonly"
          data-testid="prop-seat-count"
          class="mb-2"
          @change="(e: Event) => setSeatCount((e.target as HTMLInputElement).value)"
        />

        <v-text-field
          v-if="single.kind === 'polyline'"
          :model-value="single.thickness ?? 20"
          :label="t('plans.editor.thickness')"
          type="number"
          suffix="cm"
          variant="outlined"
          density="compact"
          :disabled="readonly"
          @change="(e: Event) => setNumber('thickness', (e.target as HTMLInputElement).value, 1, 200)"
        />
        <template v-if="single.kind === 'arc'">
          <v-text-field :model-value="single.angle ?? 90" :label="t('plans.editor.angle')" type="number" suffix="°" variant="outlined" density="compact" :disabled="readonly" @change="(e: Event) => setNumber('angle', (e.target as HTMLInputElement).value, 1, 360)" />
          <v-btn-toggle :model-value="single.leaves === 2 ? 2 : 1" density="compact" mandatory variant="outlined" divided class="mb-3" :disabled="readonly" @update:model-value="setLeaves">
            <v-btn :value="1" size="small">{{ t('plans.editor.leaves', { n: 1 }, 1) }}</v-btn>
            <v-btn :value="2" size="small">{{ t('plans.editor.leaves', { n: 2 }, 2) }}</v-btn>
          </v-btn-toggle>
        </template>
        <v-text-field
          v-if="single.kind === 'text'"
          :model-value="single.font_size ?? 30"
          :label="t('plans.editor.fontSize')"
          type="number"
          suffix="cm"
          variant="outlined"
          density="compact"
          :disabled="readonly"
          @change="(e: Event) => setNumber('font_size', (e.target as HTMLInputElement).value, 5, 500)"
        />
        <v-text-field
          v-if="isZone"
          :model-value="single.zone?.standing_per_m2 ?? 0"
          :label="t('plans.editor.standingDensity')"
          :hint="t('plans.editor.standingDensityHint')"
          persistent-hint
          type="number"
          step="0.5"
          variant="outlined"
          density="compact"
          class="mb-2"
          :disabled="readonly"
          @change="(e: Event) => setDensity((e.target as HTMLInputElement).value)"
        />
      </template>

      <template v-if="seatHolders.length > 0">
        <v-combobox
          :model-value="section"
          :items="knownSections"
          :label="t('plans.editor.section')"
          :placeholder="section === null ? t('plans.editor.mixed') : t('plans.editor.sectionDefault')"
          :hint="t('plans.editor.sectionHint')"
          persistent-hint
          variant="outlined"
          density="compact"
          clearable
          class="mb-2"
          :disabled="readonly"
          data-testid="prop-section"
          @update:model-value="(v: string | null) => setSection(v)"
        />
      </template>
      <v-select
        v-if="chairHolders.length > 0 && chairItems.length > 0"
        :model-value="chair"
        :items="chairItems"
        :label="t('plans.editor.chairModel')"
        :placeholder="t('plans.editor.mixed')"
        :hint="t('plans.editor.chairModelHint')"
        persistent-hint
        variant="outlined"
        density="compact"
        class="mb-2"
        :disabled="readonly"
        data-testid="prop-chair"
        @update:model-value="setChair"
      />

      <PlanColourField
        v-if="!allLines"
        :model-value="sharedStyle('fill')"
        :label="t('plans.editor.fill')"
        :disabled="readonly"
        testid="prop-fill"
        @update:model-value="(v: string) => setStyle('fill', v)"
      />
      <PlanColourField
        :model-value="sharedStyle('stroke')"
        :label="allLines ? t('plans.editor.lineColour') : t('plans.editor.stroke')"
        :disabled="readonly"
        testid="prop-stroke"
        @update:model-value="(v: string) => setStyle('stroke', v)"
      />

      <div v-if="!readonly" class="d-flex flex-wrap ga-1 mt-1">
        <v-btn size="small" variant="tonal" prepend-icon="mdi-content-copy" @click="editor.duplicateSelected(10)">{{ t('plans.editor.duplicate') }}</v-btn>
        <v-btn size="small" variant="tonal" color="error" prepend-icon="mdi-delete-outline" data-testid="prop-delete" @click="editor.removeSelected()">{{ t('common.actions.delete') }}</v-btn>
        <v-btn size="small" variant="text" prepend-icon="mdi-arrange-bring-to-front" @click="editor.bringToFront()">{{ t('plans.editor.front') }}</v-btn>
        <v-btn size="small" variant="text" prepend-icon="mdi-arrange-send-to-back" @click="editor.sendToBack()">{{ t('plans.editor.back') }}</v-btn>
        <v-btn v-if="mode === 'layout' && canGenerate && single && ['rect', 'polygon'].includes(single.kind)" size="small" variant="text" prepend-icon="mdi-view-grid-plus-outline" @click="emit('fill-area')">{{ t('plans.generator.fillThis') }}</v-btn>
      </div>
    </template>
  </div>
</template>

<style scoped>
.plan-props :deep(.v-input) {
  margin-bottom: 4px;
}
</style>
