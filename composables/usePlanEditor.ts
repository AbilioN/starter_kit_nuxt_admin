import type { PlanDocument, PlanElement, PlanVersion } from '~/types/plans';
import { emptyDocument, round1, takenIds, withFreshIds } from '~/utils/plans/geometry';

const HISTORY_LIMIT = 100;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * The editor's working copy of one plan document: undo and redo, the
 * selection, and whether there is anything unsaved.
 *
 * History is a stack of committed snapshots. A drag updates the document
 * on every move without committing, and commits once when it ends, so one
 * gesture is one undo step. Per editor instance — never shared state: two
 * editors open in two tabs of the app are two drawings.
 */
export const usePlanEditor = () => {
  const doc = ref<PlanDocument>(emptyDocument());
  const version = ref(0);
  const selection = ref<string[]>([]);

  const undoStack = ref<string[]>([]);
  const redoStack = ref<string[]>([]);
  /** The last committed state, as JSON. */
  const current = ref('');
  /** What the server holds, as JSON. */
  const saved = ref('');

  /** Bumped whenever the committed drawing changes: what the live counter recomputes on. */
  const revision = ref(0);

  const dirty = computed(() => current.value !== saved.value);
  const canUndo = computed(() => undoStack.value.length > 0);
  const canRedo = computed(() => redoStack.value.length > 0);

  const pruneSelection = () => {
    const ids = takenIds(doc.value);
    selection.value = selection.value.filter(id => ids.has(id));
  };

  /**
   * Starts over from a version the server sent: history and selection are
   * cleared. `adjust` runs before the snapshot is taken, for corrections that
   * are not edits (a layout takes the room's current bounds).
   */
  const load = (v: PlanVersion, adjust?: (doc: PlanDocument) => void) => {
    doc.value = clone(v.document);
    adjust?.(doc.value);
    version.value = v.version;
    current.value = JSON.stringify(doc.value);
    saved.value = current.value;
    undoStack.value = [];
    redoStack.value = [];
    selection.value = [];
    revision.value++;
  };

  /**
   * After a save: the server's copy becomes the drawing (it normalises —
   * drops unknown keys, forces the bounds), and history stays, so a save
   * can still be undone locally.
   */
  const markSaved = (v: PlanVersion) => {
    doc.value = clone(v.document);
    version.value = v.version;
    current.value = JSON.stringify(doc.value);
    saved.value = current.value;
    pruneSelection();
    revision.value++;
  };

  /** Records the drawing as one undo step; nothing happens when it did not change. */
  const commit = (): boolean => {
    const next = JSON.stringify(doc.value);
    if (next === current.value) return false;
    undoStack.value.push(current.value);
    if (undoStack.value.length > HISTORY_LIMIT) undoStack.value.shift();
    redoStack.value = [];
    current.value = next;
    revision.value++;
    return true;
  };

  /** Throws away uncommitted live changes (a cancelled gesture). */
  const revert = () => {
    doc.value = JSON.parse(current.value) as PlanDocument;
    pruneSelection();
  };

  const undo = () => {
    commit();
    const previous = undoStack.value.pop();
    if (previous === undefined) return;
    redoStack.value.push(current.value);
    current.value = previous;
    doc.value = JSON.parse(previous) as PlanDocument;
    pruneSelection();
    revision.value++;
  };

  const redo = () => {
    const next = redoStack.value.pop();
    if (next === undefined) return;
    undoStack.value.push(current.value);
    current.value = next;
    doc.value = JSON.parse(next) as PlanDocument;
    pruneSelection();
    revision.value++;
  };

  const byId = (id: string): PlanElement | undefined => doc.value.elements.find(e => e.id === id);

  const selected = computed<PlanElement[]>(() => {
    const ids = new Set(selection.value);
    return doc.value.elements.filter(e => ids.has(e.id));
  });

  const select = (ids: string[], add = false) => {
    selection.value = add ? [...new Set([...selection.value, ...ids])] : [...ids];
  };

  const toggle = (id: string) => {
    selection.value = selection.value.includes(id)
      ? selection.value.filter(x => x !== id)
      : [...selection.value, id];
  };

  /** Adds elements (fresh ids where they collide) and selects them. */
  const add = (elements: PlanElement[]): PlanElement[] => {
    const fresh = withFreshIds(elements, takenIds(doc.value));
    doc.value.elements.push(...fresh);
    selection.value = fresh.map(e => e.id);
    commit();
    return fresh;
  };

  const removeSelected = () => {
    if (selection.value.length === 0) return;
    const ids = new Set(selection.value);
    doc.value.elements = doc.value.elements.filter(e => !ids.has(e.id));
    selection.value = [];
    commit();
  };

  /** Copies the selection, offset by one grid step down and right. */
  const duplicateSelected = (offset: number) => {
    if (selection.value.length === 0) return;
    const copies = clone(selected.value).map(e => ({ ...e, x: round1(e.x + offset), y: round1(e.y + offset) }));
    add(copies);
  };

  /** Puts the selection on top of its layer (array order is z-order). */
  const bringToFront = () => {
    const ids = new Set(selection.value);
    doc.value.elements = [...doc.value.elements.filter(e => !ids.has(e.id)), ...doc.value.elements.filter(e => ids.has(e.id))];
    commit();
  };

  const sendToBack = () => {
    const ids = new Set(selection.value);
    doc.value.elements = [...doc.value.elements.filter(e => ids.has(e.id)), ...doc.value.elements.filter(e => !ids.has(e.id))];
    commit();
  };

  return {
    doc, version, selection, selected, dirty, canUndo, canRedo, revision,
    load, markSaved, commit, revert, undo, redo,
    byId, select, toggle, add, removeSelected, duplicateSelected, bringToFront, sendToBack,
  };
};

export type PlanEditorState = ReturnType<typeof usePlanEditor>;
