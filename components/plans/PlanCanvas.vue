<script setup lang="ts">
import type { KonvaEventObject } from 'konva/lib/Node';
import type { Context } from 'konva/lib/Context';
import type { Stage } from 'konva/lib/Stage';
import type { PlanDocument, PlanElement, PlanLayer, SeatState, StagePointer } from '~/types/plans';
import PlanElementNode from '~/components/plans/PlanElementNode.vue';
import PlanSeatsNode from '~/components/plans/PlanSeatsNode.vue';

/**
 * The plan renderer the panel shares between the editor and every reader
 * (root docs/28 §8). One document in centimetres, one scale factor: the
 * stage carries the zoom and pan, every shape stays in real units.
 *
 * - `base` is drawn underneath and never answers the pointer: the room's
 *   structure under a layout or an event plan.
 * - Layers draw in a fixed order: structure, furniture, annotation, seats.
 * - `seatStates` colours seats (free / assigned / sold / held / selected) and
 *   `seatsInteractive` makes them emit `seat-click`: how increment 2 seats
 *   guests and sells seats on the same component.
 * - The `overlay` slot renders inside the content layer, after the seats:
 *   the editor's transformer, selection box and drawing preview.
 */
const props = withDefaults(defineProps<{
  document: PlanDocument;
  base?: PlanDocument | null;
  hiddenLayers?: PlanLayer[];
  /** Elements answer the pointer (selection, drag). */
  interactive?: boolean;
  /** Elements can be dragged. */
  draggable?: boolean;
  seatStates?: Record<string, SeatState>;
  seatsInteractive?: boolean;
  chairColors?: Record<string, string>;
  showSeatLabels?: boolean;
  /** Grid spacing in cm; null draws none. */
  grid?: number | null;
  /** Elements whose seats are hidden, e.g. while a transform stretches them. */
  hiddenSeatsFor?: string[];
  /** Dragging the background pans the view. */
  panEnabled?: boolean;
  /** Small zoom buttons in a corner, for readers. */
  controls?: boolean;
}>(), {
  base: null,
  hiddenLayers: () => [],
  interactive: false,
  draggable: false,
  seatStates: () => ({}),
  seatsInteractive: false,
  chairColors: () => ({}),
  showSeatLabels: true,
  grid: null,
  hiddenSeatsFor: () => [],
  panEnabled: true,
  controls: false,
});

const emit = defineEmits<{
  'element-pointerdown': [id: string, e: KonvaEventObject<PointerEvent>];
  'element-dragmove': [id: string, e: KonvaEventObject<DragEvent>];
  'element-dragend': [id: string, e: KonvaEventObject<DragEvent>];
  'element-dblclick': [id: string, e: KonvaEventObject<MouseEvent>];
  'seat-click': [seatId: string, elementId: string];
  'stage-pointerdown': [p: StagePointer];
  'stage-pointermove': [p: StagePointer];
  'stage-pointerup': [p: StagePointer];
  'stage-dblclick': [p: StagePointer];
  'drop': [p: { evt: DragEvent; pos: { x: number; y: number } }];
}>();

const host = ref<HTMLElement | null>(null);
const stageRef = ref<{ getNode: () => Stage } | null>(null);
const size = reactive({ w: 0, h: 0 });
const view = reactive({ x: 0, y: 0, scale: 1 });

const MIN_SCALE = 0.02;
const MAX_SCALE = 8;
const MARGIN_PX = 24;

const stage = (): Stage | null => stageRef.value?.getNode() ?? null;

const stageConfig = computed(() => ({
  width: size.w,
  height: size.h,
  x: view.x,
  y: view.y,
  scaleX: view.scale,
  scaleY: view.scale,
  draggable: props.panEnabled,
}));

const bounds = computed(() => props.document.bounds ?? props.base?.bounds ?? { w: 2000, h: 1500 });

const boundsRect = computed(() => ({
  name: 'plan-bounds',
  x: 0,
  y: 0,
  width: bounds.value.w,
  height: bounds.value.h,
  fill: '#FFFFFF',
  stroke: '#CBD5E1',
  strokeWidth: 1,
  strokeScaleEnabled: false,
}));

/** Grid lines every `grid` cm, doubled until they are at least 8 px apart. */
const gridShape = computed(() => ({
  listening: false,
  // A custom attribute, so the shape is redrawn when the zoom changes; never
  // `scale`, which is Konva's own transform.
  gridScale: view.scale,
  sceneFunc: (ctx: Context) => {
    if (!props.grid) return;
    let step = props.grid;
    while (step * view.scale < 8) step *= 2;
    const { w, h } = bounds.value;
    ctx.beginPath();
    for (let x = step; x < w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = step; y < h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.setAttr('strokeStyle', '#EEF2F7');
    ctx.setAttr('lineWidth', 1 / view.scale);
    ctx.stroke();
  },
}));

const visible = (el: PlanElement) => !props.hiddenLayers.includes(el.layer);

const byLayer = (doc: PlanDocument | null | undefined, layer: PlanLayer): PlanElement[] =>
  (doc?.elements ?? []).filter(el => el.layer === layer && visible(el));

const baseStructure = computed(() => byLayer(props.base, 'structure'));
const mainStructure = computed(() => byLayer(props.document, 'structure'));
const furniture = computed(() => byLayer(props.document, 'furniture'));
const annotation = computed(() => byLayer(props.document, 'annotation'));
const withSeats = computed(() => props.document.elements.filter(el => visible(el) && (el.seats?.length ?? 0) > 0));
const hiddenSeats = computed(() => new Set(props.hiddenSeatsFor));

/* ── view ─────────────────────────────────────────────────────────────── */

/** Shows the whole room, centred. */
const fit = () => {
  if (size.w === 0 || size.h === 0) return;
  const { w, h } = bounds.value;
  const scale = Math.min((size.w - MARGIN_PX * 2) / w, (size.h - MARGIN_PX * 2) / h);
  view.scale = Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE);
  view.x = (size.w - w * view.scale) / 2;
  view.y = (size.h - h * view.scale) / 2;
};

/** Zooms around a screen point (the pointer, or the centre). */
const zoomAt = (factor: number, at?: { x: number; y: number }) => {
  const point = at ?? { x: size.w / 2, y: size.h / 2 };
  const old = view.scale;
  const next = Math.min(Math.max(old * factor, MIN_SCALE), MAX_SCALE);
  const docX = (point.x - view.x) / old;
  const docY = (point.y - view.y) / old;
  view.scale = next;
  view.x = point.x - docX * next;
  view.y = point.y - docY * next;
};

const onWheel = (e: KonvaEventObject<WheelEvent>) => {
  e.evt.preventDefault();
  const pointer = stage()?.getPointerPosition() ?? undefined;
  zoomAt(e.evt.deltaY > 0 ? 1 / 1.1 : 1.1, pointer);
};

const onStageDrag = (e: KonvaEventObject<DragEvent>) => {
  const s = stage();
  // Element drags bubble up to the stage; only the stage's own drag pans.
  if (!s || e.target !== s) return;
  view.x = s.x();
  view.y = s.y();
};

/* ── pointer ──────────────────────────────────────────────────────────── */

const docPointer = (): { x: number; y: number } => {
  const p = stage()?.getRelativePointerPosition();
  return p ? { x: p.x, y: p.y } : { x: 0, y: 0 };
};

const pointerPayload = (e: KonvaEventObject<PointerEvent | MouseEvent>): StagePointer => ({
  evt: e.evt,
  pos: docPointer(),
  onEmpty: e.target === stage(),
});

const onDrop = (evt: DragEvent) => {
  const s = stage();
  if (!s) return;
  s.setPointersPositions(evt);
  emit('drop', { evt, pos: docPointer() });
};

/* ── export ───────────────────────────────────────────────────────────── */

/**
 * The plan as a PNG, about 3000 px wide whatever the zoom, without the
 * editor's overlay (transformer, selection box).
 */
const exportPng = (): string | null => {
  const s = stage();
  const room = s?.findOne('.plan-bounds');
  if (!s || !room) return null;
  const overlay = s.find('.plan-overlay');
  overlay.forEach(n => n.hide());
  const rect = room.getClientRect();
  const url = s.toDataURL({
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    pixelRatio: Math.min(Math.max(2, 3000 / Math.max(rect.width, 1)), 12),
  });
  overlay.forEach(n => n.show());
  return url;
};

/* ── size ─────────────────────────────────────────────────────────────── */

let observer: ResizeObserver | null = null;
let fitted = false;

onMounted(() => {
  if (!host.value) return;
  observer = new ResizeObserver(([entry]) => {
    size.w = Math.floor(entry.contentRect.width);
    size.h = Math.floor(entry.contentRect.height);
    if (!fitted && size.w > 0 && size.h > 0) {
      fitted = true;
      fit();
    }
  });
  observer.observe(host.value);
});

onBeforeUnmount(() => observer?.disconnect());

defineExpose({ stage, fit, zoomAt, exportPng, docPointer, view });
</script>

<template>
  <div ref="host" class="plan-canvas" @dragover.prevent @drop.prevent="onDrop">
    <konva-stage
      v-if="size.w > 0 && size.h > 0"
      ref="stageRef"
      :config="stageConfig"
      @wheel="onWheel"
      @dragmove="onStageDrag"
      @dragend="onStageDrag"
      @pointerdown="(e: KonvaEventObject<PointerEvent>) => emit('stage-pointerdown', pointerPayload(e))"
      @pointermove="(e: KonvaEventObject<PointerEvent>) => emit('stage-pointermove', pointerPayload(e))"
      @pointerup="(e: KonvaEventObject<PointerEvent>) => emit('stage-pointerup', pointerPayload(e))"
      @dblclick="(e: KonvaEventObject<MouseEvent>) => emit('stage-dblclick', pointerPayload(e))"
    >
      <konva-layer :config="{ listening: false }">
        <konva-rect :config="boundsRect" />
        <konva-shape v-if="grid" :config="gridShape" />
      </konva-layer>

      <konva-layer>
        <konva-group :config="{ name: 'layer-structure' }">
          <PlanElementNode
            v-for="el in baseStructure"
            :key="`base-${el.id}`"
            :element="el"
            :icons="base?.icons ?? {}"
            :listening="false"
          />
          <PlanElementNode
            v-for="el in mainStructure"
            :key="el.id"
            :element="el"
            :icons="document.icons"
            :listening="interactive"
            :draggable="draggable"
            @pointerdown="(e) => emit('element-pointerdown', el.id, e)"
            @dragmove="(e) => emit('element-dragmove', el.id, e)"
            @dragend="(e) => emit('element-dragend', el.id, e)"
            @dblclick="(e) => emit('element-dblclick', el.id, e)"
          />
        </konva-group>

        <konva-group :config="{ name: 'layer-furniture' }">
          <PlanElementNode
            v-for="el in furniture"
            :key="el.id"
            :element="el"
            :icons="document.icons"
            :listening="interactive"
            :draggable="draggable"
            @pointerdown="(e) => emit('element-pointerdown', el.id, e)"
            @dragmove="(e) => emit('element-dragmove', el.id, e)"
            @dragend="(e) => emit('element-dragend', el.id, e)"
            @dblclick="(e) => emit('element-dblclick', el.id, e)"
          />
        </konva-group>

        <konva-group :config="{ name: 'layer-annotation' }">
          <PlanElementNode
            v-for="el in annotation"
            :key="el.id"
            :element="el"
            :icons="document.icons"
            :listening="interactive"
            :draggable="draggable"
            @pointerdown="(e) => emit('element-pointerdown', el.id, e)"
            @dragmove="(e) => emit('element-dragmove', el.id, e)"
            @dragend="(e) => emit('element-dragend', el.id, e)"
            @dblclick="(e) => emit('element-dblclick', el.id, e)"
          />
        </konva-group>

        <konva-group :config="{ name: 'layer-seats', listening: seatsInteractive }">
          <template v-for="el in withSeats" :key="`seats-${el.id}`">
            <PlanSeatsNode
              v-if="!hiddenSeats.has(el.id)"
              :element="el"
              :states="seatStates"
              :chair-colors="chairColors"
              :show-labels="showSeatLabels"
              :interactive="seatsInteractive"
              @seat-click="(seatId, elementId) => emit('seat-click', seatId, elementId)"
            />
          </template>
        </konva-group>

        <slot name="overlay" />
      </konva-layer>
    </konva-stage>

    <div v-if="controls" class="plan-canvas__controls">
      <v-btn icon="mdi-plus" size="x-small" variant="tonal" @click="zoomAt(1.25)" />
      <v-btn icon="mdi-minus" size="x-small" variant="tonal" @click="zoomAt(0.8)" />
      <v-btn icon="mdi-fit-to-screen-outline" size="x-small" variant="tonal" @click="fit" />
    </div>
  </div>
</template>

<style scoped>
.plan-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 240px;
  overflow: hidden;
  background: #F1F5F9;
  touch-action: none;
}

.plan-canvas__controls {
  position: absolute;
  right: 8px;
  bottom: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
</style>
