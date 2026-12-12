<script setup lang="ts">
import type { KonvaEventObject, Node as KonvaNode } from 'konva/lib/Node';
import type { Transformer } from 'konva/lib/shapes/Transformer';
import type { PlanSaveResult } from '~/services/PlanService';
import type {
  PlanArea, PlanConflict, PlanDocument, PlanElement, PlanElementType, PlanLayer, PlanVersion, StagePointer,
} from '~/types/plans';
import PlanCanvas from '~/components/plans/PlanCanvas.vue';
import PlanPalette from '~/components/plans/PlanPalette.vue';
import PlanPropertiesPanel from '~/components/plans/PlanPropertiesPanel.vue';
import PlanGenerateDialog from '~/components/plans/PlanGenerateDialog.vue';
import { boxesIntersect, elementBounds, previewSummary, round1, type PreviewSummary } from '~/utils/plans/geometry';
import { elementFromPoints, elementFromType, embedIcon } from '~/utils/plans/factory';
import { reseat } from '~/utils/plans/seats';
import { crmErrorMessage, formatDateTime } from '~/utils/crm';

/**
 * The floor-plan editor (root docs/28 §8.1), in three modes:
 *
 * - `structure`: the room's fixed shell — walls, doors, windows, columns.
 * - `layout`: furniture over the structure, which is drawn locked underneath.
 * - `event`: the same as `layout`, on one event's own copy of the plan
 *   (§14). The event page wraps `save` for what only an event can refuse:
 *   a change that unseats guests or removes a sold seat.
 *
 * The page owns loading and the HTTP calls (`save`, `reload`); this
 * component owns the drawing. A save sends the version it started from and
 * a 409 says who saved in between: there is no live co-editing (§6).
 */
const props = defineProps<{
  mode: 'structure' | 'layout' | 'event';
  title: string;
  initial: PlanVersion;
  /** Layout and event modes: the structure, drawn locked underneath. */
  base?: PlanDocument | null;
  readonly?: boolean;
  save: (doc: PlanDocument, baseVersion: number) => Promise<PlanSaveResult>;
  reload: () => Promise<PlanVersion>;
}>();

const emit = defineEmits<{ saved: [version: PlanVersion] }>();

const { t, locale } = useI18n();
const editor = usePlanEditor();
const { hasPermission } = usePermissions();
const catalogue = usePlanCatalogue();

const canvasRef = ref<InstanceType<typeof PlanCanvas> | null>(null);
const trRef = ref<{ getNode: () => Transformer } | null>(null);

const editableLayers = computed<PlanLayer[]>(() => (props.mode === 'structure' ? ['structure'] : ['furniture', 'annotation']));
const hiddenLayers = computed<PlanLayer[]>(() => (props.mode === 'structure' ? ['furniture', 'annotation'] : []));
const paletteTypes = computed(() => catalogue.active.value.filter(type => editableLayers.value.includes(type.layer)));
const typesByKey = computed(() => catalogue.byKey.value);

const loadInitial = (v: PlanVersion) => editor.load(v, (doc) => {
  // A layout's bounds are the room's; the server forces them on save too.
  if (props.mode !== 'structure' && props.base) doc.bounds = { ...props.base.bounds };
});

loadInitial(props.initial);

/* ── tools ────────────────────────────────────────────────────────────── */

type Tool = 'select' | 'pan' | 'place' | 'draw';

const tool = ref<Tool>('select');
const armed = ref<PlanElementType | null>(null);
const drawPoints = ref<[number, number][]>([]);
const hover = ref<[number, number] | null>(null);
const rubber = ref<{ x0: number; y0: number; x1: number; y1: number; additive: boolean } | null>(null);
const spaceDown = ref(false);
const transforming = ref<string[]>([]);
const grid = ref<number>(10);
const snapOn = ref(true);
const seatLabels = ref(true);

const snap = (v: number): number => (snapOn.value && grid.value > 0 ? Math.round(v / grid.value) * grid.value : round1(v));
const snapPoint = (p: { x: number; y: number }): [number, number] => [snap(p.x), snap(p.y)];

/**
 * Keeps a centre inside the room. The server refuses a layout element whose
 * centre is outside the room's bounds, so the editor never puts one there.
 */
const clampX = (x: number): number => Math.min(Math.max(x, 0), editor.doc.value.bounds.w);
const clampY = (y: number): number => Math.min(Math.max(y, 0), editor.doc.value.bounds.h);
const inRoom = ([x, y]: [number, number]): [number, number] => [clampX(x), clampY(y)];

const panning = computed(() => spaceDown.value || tool.value === 'pan');

const arm = (type: PlanElementType) => {
  if (props.readonly) return;
  if (armed.value?.key === type.key) {
    cancelTool();
    return;
  }
  armed.value = type;
  tool.value = 'place';
  drawPoints.value = [];
};

const cancelTool = () => {
  tool.value = 'select';
  armed.value = null;
  drawPoints.value = [];
  hover.value = null;
  rubber.value = null;
};

const isPath = (type: PlanElementType) => type.kind === 'polyline' || type.kind === 'polygon';

/** Places one element of the armed type; Shift keeps the type armed for the next click. */
const placeAt = (type: PlanElementType, at: [number, number], keepArmed: boolean) => {
  if (isPath(type)) {
    tool.value = 'draw';
    drawPoints.value = [at];
    return;
  }
  editor.add([elementFromType(type, at[0], at[1], editor.doc.value, typesByKey.value)]);
  if (!keepArmed) cancelTool();
};

/** Ends a wall or an outline: two points for a wall, three for an area. */
const finishDraw = () => {
  const type = armed.value;
  const points = drawPoints.value.filter((p, i, all) => i === 0 || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]);
  if (type && points.length >= (type.kind === 'polygon' ? 3 : 2)) {
    editor.add([elementFromPoints(type, points, editor.doc.value)]);
  }
  cancelTool();
};

/* ── pointer ──────────────────────────────────────────────────────────── */

const onStagePointerDown = (p: StagePointer) => {
  if (panning.value || (p.evt as MouseEvent).button === 1) return;
  if (props.readonly) {
    if (p.onEmpty) editor.select([]);
    return;
  }

  if (tool.value === 'draw') {
    drawPoints.value.push(inRoom(snapPoint(p.pos)));
    return;
  }
  if (tool.value === 'place' && armed.value) {
    placeAt(armed.value, inRoom(snapPoint(p.pos)), p.evt.shiftKey);
    return;
  }
  if (tool.value === 'select' && p.onEmpty) {
    const additive = p.evt.shiftKey || p.evt.ctrlKey || p.evt.metaKey;
    rubber.value = { x0: p.pos.x, y0: p.pos.y, x1: p.pos.x, y1: p.pos.y, additive };
    if (!additive) editor.select([]);
  }
};

const onStagePointerMove = (p: StagePointer) => {
  if (rubber.value) {
    rubber.value.x1 = p.pos.x;
    rubber.value.y1 = p.pos.y;
  }
  hover.value = tool.value === 'draw' ? inRoom(snapPoint(p.pos)) : null;
};

const onStagePointerUp = () => {
  const r = rubber.value;
  rubber.value = null;
  if (!r) return;
  const box = { minX: Math.min(r.x0, r.x1), minY: Math.min(r.y0, r.y1), maxX: Math.max(r.x0, r.x1), maxY: Math.max(r.y0, r.y1) };
  const scale = canvasRef.value?.view.scale ?? 1;
  if ((box.maxX - box.minX) * scale < 3 && (box.maxY - box.minY) * scale < 3) return;
  const ids = editor.doc.value.elements
    .filter(el => editableLayers.value.includes(el.layer) && boxesIntersect(elementBounds(el), box))
    .map(el => el.id);
  editor.select(ids, r.additive);
};

const onStageDblClick = () => {
  if (tool.value === 'draw') finishDraw();
};

const onElementPointerDown = (id: string, e: KonvaEventObject<PointerEvent>) => {
  if (tool.value !== 'select' || panning.value) return;
  const evt = e.evt;
  if (evt.shiftKey || evt.ctrlKey || evt.metaKey) editor.toggle(id);
  else if (!editor.selection.value.includes(id)) editor.select([id]);
};

const stageNode = () => canvasRef.value?.stage() ?? null;
const findNode = (id: string): KonvaNode | null => (stageNode()?.findOne(`#${id}`) as KonvaNode | undefined) ?? null;

/** Copies where Konva moved the selected groups into the drawing. */
const syncPositions = (ids: string[]) => {
  for (const id of ids) {
    const node = findNode(id);
    const el = editor.byId(id);
    if (!node || !el) continue;
    el.x = round1(node.x());
    el.y = round1(node.y());
  }
};

const onElementDragMove = (id: string, e: KonvaEventObject<DragEvent>) => {
  const node = e.target;
  node.x(clampX(snapOn.value ? snap(node.x()) : node.x()));
  node.y(clampY(snapOn.value ? snap(node.y()) : node.y()));
  syncPositions([...new Set([id, ...editor.selection.value])]);
};

const onElementDragEnd = (id: string) => {
  syncPositions([...new Set([id, ...editor.selection.value])]);
  editor.commit();
};

const onDrop = ({ evt, pos }: { evt: DragEvent; pos: { x: number; y: number } }) => {
  if (props.readonly) return;
  const key = evt.dataTransfer?.getData('text/plan-type');
  const type = key ? typesByKey.value.get(key) : undefined;
  if (!type || !editableLayers.value.includes(type.layer)) return;
  // A wall or an area dropped gets a default shape; it can be resized.
  const [x, y] = inRoom(snapPoint(pos));
  editor.add([elementFromType(type, x, y, editor.doc.value, typesByKey.value)]);
  cancelTool();
};

/* ── transformer ──────────────────────────────────────────────────────── */

const singleCircle = computed(() => editor.selected.value.length === 1 && editor.selected.value[0].kind === 'circle');

const ALL_ANCHORS = ['top-left', 'top-center', 'top-right', 'middle-right', 'middle-left', 'bottom-left', 'bottom-center', 'bottom-right'];
const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

const trConfig = computed(() => ({
  name: 'plan-overlay',
  rotationSnaps: [0, 45, 90, 135, 180, 225, 270, 315],
  rotationSnapTolerance: 4,
  ignoreStroke: true,
  flipEnabled: false,
  keepRatio: singleCircle.value,
  enabledAnchors: singleCircle.value ? CORNERS : ALL_ANCHORS,
  borderStroke: '#2563EB',
  anchorStroke: '#2563EB',
  anchorSize: 9,
  resizeEnabled: !props.readonly,
  rotateEnabled: !props.readonly,
  boundBoxFunc: (oldBox: { width: number; height: number }, newBox: { width: number; height: number }) =>
    (Math.abs(newBox.width) < 4 || Math.abs(newBox.height) < 4 ? oldBox : newBox),
}));

const attachTransformer = () => {
  const tr = trRef.value?.getNode();
  if (!tr) return;
  const nodes = tool.value === 'select'
    ? editor.selection.value.map(findNode).filter((n): n is KonvaNode => n !== null)
    : [];
  tr.nodes(nodes);
  tr.getLayer()?.batchDraw();
};

watch(
  () => [editor.selection.value, editor.doc.value, editor.doc.value.elements.length, tool.value],
  () => nextTick(attachTransformer),
  { flush: 'post' },
);

const onTransformStart = () => {
  transforming.value = [...editor.selection.value];
};

/** Bakes the transformer's scale into sizes (and points), and reseats tables. */
const onTransformEnd = () => {
  const tr = trRef.value?.getNode();
  for (const node of tr?.nodes() ?? []) {
    const el = editor.byId(node.id());
    if (!el) continue;
    const sx = Math.abs(node.scaleX());
    const sy = Math.abs(node.scaleY());
    if (el.points) el.points = el.points.map(([px, py]) => [round1(px * sx), round1(py * sy)]);
    el.w = Math.max(1, round1(el.w * sx));
    el.h = Math.max(1, round1(el.h * sy));
    if (el.kind === 'polyline') el.h = Math.max(el.h, el.thickness ?? 1);
    el.x = round1(clampX(node.x()));
    el.y = round1(clampY(node.y()));
    node.position({ x: el.x, y: el.y });
    el.rotation = round1(((node.rotation() % 360) + 360) % 360);
    node.scaleX(1);
    node.scaleY(1);
    const rule = el.type ? typesByKey.value.get(el.type)?.seat_rule ?? null : null;
    if (rule) el.seats = reseat(el, rule);
  }
  transforming.value = [];
  editor.commit();
};

/* ── overlay shapes ───────────────────────────────────────────────────── */

const rubberConfig = computed(() => {
  const r = rubber.value!;
  return {
    name: 'plan-overlay',
    x: Math.min(r.x0, r.x1),
    y: Math.min(r.y0, r.y1),
    width: Math.abs(r.x1 - r.x0),
    height: Math.abs(r.y1 - r.y0),
    fill: 'rgba(37, 99, 235, 0.08)',
    stroke: '#2563EB',
    strokeWidth: 1,
    strokeScaleEnabled: false,
    listening: false,
  };
});

const drawConfig = computed(() => ({
  name: 'plan-overlay',
  points: [...drawPoints.value, ...(hover.value ? [hover.value] : [])].flat(),
  closed: armed.value?.kind === 'polygon',
  stroke: '#2563EB',
  strokeWidth: armed.value?.kind === 'polyline' ? (armed.value?.defaults?.thickness ?? 20) : 2,
  opacity: 0.6,
  fill: armed.value?.kind === 'polygon' ? 'rgba(37, 99, 235, 0.08)' : undefined,
  listening: false,
}));

/* ── keyboard ─────────────────────────────────────────────────────────── */

let commitTimer: ReturnType<typeof setTimeout> | null = null;

/** A burst of edits in the properties panel becomes one undo step. */
const scheduleCommit = () => {
  if (commitTimer) clearTimeout(commitTimer);
  commitTimer = setTimeout(() => {
    commitTimer = null;
    editor.commit();
  }, 400);
};

const flushCommit = () => {
  if (commitTimer) {
    clearTimeout(commitTimer);
    commitTimer = null;
  }
  editor.commit();
};

const isTyping = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

const nudge = (dx: number, dy: number) => {
  for (const el of editor.selected.value) {
    el.x = round1(clampX(el.x + dx));
    el.y = round1(clampY(el.y + dy));
  }
  scheduleCommit();
};

/**
 * The shortcuts listen on the window, so an editor on screen but hidden —
 * the event page keeps its Plan tab mounted under the Seating tab, to keep
 * unsaved work — must not answer them: Delete there would remove what was
 * selected here, and Ctrl+S would save a drawing nobody is looking at.
 */
const root = ref<HTMLElement | null>(null);
const shown = () => !!root.value && root.value.offsetParent !== null;

const onKeyDown = (e: KeyboardEvent) => {
  if (isTyping(e.target) || !shown()) return;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();

  if (e.code === 'Space') {
    spaceDown.value = true;
    e.preventDefault();
    return;
  }
  if (key === 'escape') {
    if (tool.value !== 'select') cancelTool();
    else editor.select([]);
    return;
  }
  if (props.readonly) return;

  if (mod && key === 's') {
    e.preventDefault();
    void save();
  } else if (mod && key === 'z' && !e.shiftKey) {
    e.preventDefault();
    flushCommit();
    editor.undo();
  } else if (mod && ((key === 'z' && e.shiftKey) || key === 'y')) {
    e.preventDefault();
    flushCommit();
    editor.redo();
  } else if (mod && key === 'd') {
    e.preventDefault();
    editor.duplicateSelected(grid.value || 10);
  } else if (key === 'delete' || key === 'backspace') {
    e.preventDefault();
    editor.removeSelected();
  } else if (key === 'enter' && tool.value === 'draw') {
    finishDraw();
  } else if (key.startsWith('arrow') && editor.selection.value.length > 0) {
    e.preventDefault();
    const step = (grid.value || 1) * (e.shiftKey ? 10 : 1);
    nudge(key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0, key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0);
  } else if (key === 'v' && !mod) {
    cancelTool();
  }
};

const onKeyUp = (e: KeyboardEvent) => {
  if (e.code === 'Space') spaceDown.value = false;
};

/* ── the live counter ─────────────────────────────────────────────────── */

const summary = shallowRef<PreviewSummary>(previewSummary(editor.doc.value, typesByKey.value, props.mode !== 'structure' ? props.base : null));

watch(
  () => [editor.revision.value, typesByKey.value],
  () => {
    summary.value = previewSummary(editor.doc.value, typesByKey.value, props.mode !== 'structure' ? props.base : null);
  },
);

const money = (n: number) => n.toLocaleString(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ── fill area ────────────────────────────────────────────────────────── */

const generateOpen = ref(false);

const fillTarget = computed<{ area: PlanArea; isRoom: boolean }>(() => {
  const sel = editor.selected.value;
  if (sel.length === 1 && ['rect', 'polygon'].includes(sel[0].kind)) {
    const el = sel[0];
    return { area: { x: el.x, y: el.y, w: el.w, h: el.h }, isRoom: false };
  }
  const b = editor.doc.value.bounds;
  return { area: { x: b.w / 2, y: b.h / 2, w: b.w, h: b.h }, isRoom: true };
});

const onGenerated = (elements: PlanElement[]) => {
  for (const el of elements) {
    const type = el.type ? typesByKey.value.get(el.type) : undefined;
    if (type?.icon && !editor.doc.value.icons[type.key]) {
      embedIcon(editor.doc.value, type);
      el.style = { ...(el.style ?? {}), icon: type.key };
    }
  }
  editor.add(elements);
};

/* ── save, reload, export ─────────────────────────────────────────────── */

const saving = ref(false);
const saveErrors = ref<string[]>([]);
const conflict = ref<PlanConflict | null>(null);
const conflictOpen = ref(false);
const reloading = ref(false);
const savedToast = ref(false);

const save = async () => {
  if (props.readonly || saving.value) return;
  flushCommit();
  saving.value = true;
  saveErrors.value = [];
  try {
    const result = await props.save(JSON.parse(JSON.stringify(editor.doc.value)) as PlanDocument, editor.version.value);
    if (result.ok) {
      editor.markSaved(result.version);
      savedToast.value = true;
      emit('saved', result.version);
    } else if ('conflict' in result) {
      conflict.value = result.conflict;
      conflictOpen.value = true;
    } else {
      const lines = Object.entries(result.errors).slice(0, 5).map(([path, messages]) => `${path}: ${messages[0]}`);
      saveErrors.value = lines.length > 0 ? lines : [result.message];
    }
  } catch (e) {
    saveErrors.value = [crmErrorMessage(e)];
  } finally {
    saving.value = false;
  }
};

/** Throws away the local drawing for what the server holds now. */
const reloadFromServer = async () => {
  reloading.value = true;
  try {
    loadInitial(await props.reload());
    conflictOpen.value = false;
    saveErrors.value = [];
  } catch (e) {
    saveErrors.value = [crmErrorMessage(e)];
  } finally {
    reloading.value = false;
  }
};

const exportPng = () => {
  const url = canvasRef.value?.exportPng();
  if (!url) return;
  const a = document.createElement('a');
  a.href = url;
  a.download = `${props.title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'plan'}.png`;
  a.click();
};

/* ── leaving with unsaved work ────────────────────────────────────────── */

const onBeforeUnload = (e: BeforeUnloadEvent) => {
  if (!editor.dirty.value) return;
  e.preventDefault();
  e.returnValue = '';
};

onBeforeRouteLeave(() => {
  flushCommit();
  if (editor.dirty.value && !window.confirm(t('plans.editor.unsavedConfirm'))) return false;
  return true;
});

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('beforeunload', onBeforeUnload);
  void catalogue.load();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  window.removeEventListener('beforeunload', onBeforeUnload);
  if (commitTimer) clearTimeout(commitTimer);
});

const gridItems = [
  { value: 5, title: '5 cm' },
  { value: 10, title: '10 cm' },
  { value: 25, title: '25 cm' },
  { value: 0, title: '—' },
];

const canvasCursor = computed(() => {
  if (panning.value) return 'grab';
  if (tool.value === 'place' || tool.value === 'draw') return 'crosshair';
  return 'default';
});

defineExpose({ editor, save });
</script>

<template>
  <div ref="root" class="plan-editor" data-testid="plan-editor">
    <div class="plan-editor__toolbar">
      <div class="d-flex align-center ga-2 flex-wrap">
        <span class="text-subtitle-1 font-weight-medium mr-1">{{ title }}</span>
        <v-chip size="x-small" variant="tonal">{{ t('plans.editor.version', { n: editor.version.value }) }}</v-chip>
        <v-chip v-if="editor.dirty.value" size="x-small" color="warning" variant="tonal" data-testid="plan-dirty">{{ t('plans.editor.unsaved') }}</v-chip>
        <v-chip v-if="readonly" size="x-small" variant="tonal">{{ t('plans.editor.readonly') }}</v-chip>

        <v-divider vertical class="mx-1" />

        <v-btn-toggle :model-value="tool === 'pan' ? 'pan' : 'select'" density="compact" variant="outlined" divided mandatory>
          <v-btn value="select" size="small" icon="mdi-cursor-default-outline" :title="t('plans.editor.toolSelect')" @click="cancelTool" />
          <v-btn value="pan" size="small" icon="mdi-hand-back-right-outline" :title="t('plans.editor.toolPan')" @click="tool = 'pan'" />
        </v-btn-toggle>

        <template v-if="!readonly">
          <v-btn size="small" variant="text" icon="mdi-undo" :disabled="!editor.canUndo.value" :title="t('plans.editor.undo')" data-testid="plan-undo" @click="flushCommit(); editor.undo()" />
          <v-btn size="small" variant="text" icon="mdi-redo" :disabled="!editor.canRedo.value" :title="t('plans.editor.redo')" @click="editor.redo()" />
        </template>

        <v-select
          v-model="grid"
          :items="gridItems"
          :label="t('plans.editor.grid')"
          density="compact"
          variant="outlined"
          hide-details
          style="max-width: 110px"
          @update:model-value="(v: number) => (snapOn = v > 0)"
        />
        <v-btn size="small" variant="text" :icon="seatLabels ? 'mdi-numeric' : 'mdi-numeric-off'" :title="t('plans.editor.seatLabels')" @click="seatLabels = !seatLabels" />
        <v-btn size="small" variant="text" icon="mdi-magnify-plus-outline" @click="canvasRef?.zoomAt(1.25)" />
        <v-btn size="small" variant="text" icon="mdi-magnify-minus-outline" @click="canvasRef?.zoomAt(0.8)" />
        <v-btn size="small" variant="text" icon="mdi-fit-to-screen-outline" :title="t('plans.editor.fit')" @click="canvasRef?.fit()" />

        <v-spacer />

        <div class="plan-editor__counter text-body-2" data-testid="plan-counter">
          <span><v-icon size="small">mdi-seat-outline</v-icon> <b data-testid="plan-seats">{{ summary.seats }}</b></span>
          <span v-if="summary.standing > 0"><v-icon size="small">mdi-account-multiple-outline</v-icon> {{ summary.standing }}</span>
          <span v-if="mode === 'structure'">{{ summary.areaM2.toLocaleString(locale) }} m²</span>
          <span v-if="summary.extras.length > 0" :title="t('plans.editor.extrasTitle')"><v-icon size="small">mdi-tag-outline</v-icon> {{ money(summary.extrasTotal) }}</span>
        </div>

        <v-btn size="small" variant="text" prepend-icon="mdi-image-outline" @click="exportPng">PNG</v-btn>
        <v-btn
          v-if="!readonly"
          size="small"
          color="primary"
          variant="flat"
          prepend-icon="mdi-content-save-outline"
          :loading="saving"
          :disabled="!editor.dirty.value"
          data-testid="plan-save"
          @click="save"
        >{{ t('common.actions.save') }}</v-btn>
      </div>
      <v-alert v-if="saveErrors.length" type="error" variant="tonal" density="compact" class="mt-2" closable @click:close="saveErrors = []">
        <div v-for="line in saveErrors" :key="line">{{ line }}</div>
      </v-alert>
    </div>

    <div class="plan-editor__body">
      <aside v-if="!readonly" class="plan-editor__palette">
        <PlanPalette :types="paletteTypes" :armed="armed?.key ?? null" :label-of="catalogue.labelOf" @arm="arm" />
      </aside>

      <div class="plan-editor__canvas" :style="{ cursor: canvasCursor }">
        <PlanCanvas
          ref="canvasRef"
          :document="editor.doc.value"
          :base="mode !== 'structure' ? base ?? null : null"
          :hidden-layers="hiddenLayers"
          :interactive="tool === 'select' && !panning"
          :draggable="tool === 'select' && !panning && !readonly"
          :pan-enabled="panning"
          :grid="grid || null"
          :show-seat-labels="seatLabels"
          :chair-colors="catalogue.chairColors.value"
          :hidden-seats-for="transforming"
          @stage-pointerdown="onStagePointerDown"
          @stage-pointermove="onStagePointerMove"
          @stage-pointerup="onStagePointerUp"
          @stage-dblclick="onStageDblClick"
          @element-pointerdown="onElementPointerDown"
          @element-dragmove="onElementDragMove"
          @element-dragend="onElementDragEnd"
          @drop="onDrop"
        >
          <template #overlay>
            <konva-transformer ref="trRef" :config="trConfig" @transformstart="onTransformStart" @transformend="onTransformEnd" />
            <konva-rect v-if="rubber" :config="rubberConfig" />
            <konva-line v-if="tool === 'draw' && drawPoints.length > 0" :config="drawConfig" />
          </template>
        </PlanCanvas>

        <div v-if="tool === 'draw'" class="plan-editor__hint">{{ t('plans.editor.drawHint') }}</div>
        <div v-else-if="tool === 'place' && armed" class="plan-editor__hint">{{ t('plans.editor.placeHint', { name: catalogue.labelOf(armed) }) }}</div>
        <div v-else-if="mode !== 'structure' && !readonly" class="plan-editor__hint plan-editor__hint--quiet">{{ t('plans.editor.structureLocked') }}</div>
      </div>

      <aside class="plan-editor__props">
        <PlanPropertiesPanel
          :editor="editor"
          :mode="mode === 'structure' ? 'structure' : 'layout'"
          :can-generate="mode !== 'event' || hasPermission('resource-manage')"
          :types-by-key="typesByKey"
          :chair-models="catalogue.chairModels.value"
          :label-of="catalogue.labelOf"
          :readonly="readonly"
          @changed="scheduleCommit"
          @fill-area="generateOpen = true"
        />

        <v-divider class="my-3" />
        <div class="text-subtitle-2 mb-1">{{ t('plans.editor.capacity') }}</div>
        <div class="text-body-2">{{ t('plans.editor.seatedCount', { n: summary.seats }) }}</div>
        <div v-if="summary.standing > 0" class="text-body-2">{{ t('plans.editor.standingCount', { n: summary.standing }) }}</div>
        <div v-for="(n, name) in summary.sections" :key="name" class="text-caption text-medium-emphasis">
          {{ name ? t('plans.editor.sectionSeats', { section: name, n }) : t('plans.editor.defaultSectionSeats', { n }) }}
        </div>
        <template v-if="summary.extras.length > 0">
          <div class="text-subtitle-2 mt-3 mb-1">{{ t('plans.editor.extrasTitle') }}</div>
          <div v-for="line in summary.extras" :key="line.type" class="d-flex text-body-2">
            <span class="text-truncate">{{ line.count }} × {{ catalogue.labelOf(typesByKey.get(line.type)) || line.label }}</span>
            <v-spacer />
            <span>{{ money(Number(line.total)) }}</span>
          </div>
          <div class="d-flex text-body-2 font-weight-medium mt-1">
            <span>{{ t('plans.editor.extrasTotal') }}</span>
            <v-spacer />
            <span data-testid="plan-extras-total">{{ money(summary.extrasTotal) }}</span>
          </div>
        </template>
        <p class="text-caption text-medium-emphasis mt-4 mb-0">{{ t('plans.editor.shortcuts') }}</p>
      </aside>
    </div>

    <PlanGenerateDialog
      v-model="generateOpen"
      :area="fillTarget.area"
      :area-is-room="fillTarget.isRoom"
      :types="catalogue.active.value"
      :chair-models="catalogue.chairModels.value"
      :label-of="catalogue.labelOf"
      @generated="onGenerated"
    />

    <v-dialog v-model="conflictOpen" max-width="480" persistent>
      <v-card>
        <v-card-title>{{ t('plans.editor.conflictTitle') }}</v-card-title>
        <v-card-text>
          <p v-if="conflict?.updated_by">
            {{ t('plans.editor.conflictBy', { name: conflict.updated_by.name, at: formatDateTime(conflict.updated_at, locale) }) }}
          </p>
          <p v-else>{{ t('plans.editor.conflictUnknown') }}</p>
          <p class="text-body-2 text-medium-emphasis mb-0">{{ t('plans.editor.conflictHint') }}</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="conflictOpen = false">{{ t('plans.editor.keepEditing') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="reloading" data-testid="plan-reload" @click="reloadFromServer">{{ t('plans.editor.reload') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="savedToast" timeout="2000" color="success">{{ t('common.saved') }}</v-snackbar>
  </div>
</template>

<style scoped>
.plan-editor {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 520px;
}

.plan-editor__toolbar {
  padding: 8px 4px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.plan-editor__body {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
}

.plan-editor__palette {
  flex: 0 0 210px;
  overflow-y: auto;
  padding: 8px;
  border-right: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.plan-editor__canvas {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
}

.plan-editor__props {
  flex: 0 0 280px;
  overflow-y: auto;
  padding: 10px;
  border-left: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.plan-editor__counter {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-right: 8px;
}

.plan-editor__hint {
  position: absolute;
  top: 8px;
  left: 50%;
  transform: translateX(-50%);
  padding: 4px 10px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.8);
  color: #FFFFFF;
  font-size: 12px;
  pointer-events: none;
}

.plan-editor__hint--quiet {
  background: rgba(15, 23, 42, 0.45);
}
</style>
