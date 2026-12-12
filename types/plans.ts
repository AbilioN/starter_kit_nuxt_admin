/**
 * Spaces and floor plans (root docs/28, contract in §15).
 *
 * The plan document is the contract every client renders: the panel, the
 * web portal and the Flutter app share this format, not code. Everything is
 * in centimetres; a renderer applies one scale factor.
 */

export type PlanKind = 'rect' | 'circle' | 'ellipse' | 'polyline' | 'polygon' | 'arc' | 'text' | 'icon';

export const PLAN_KINDS: PlanKind[] = ['rect', 'circle', 'ellipse', 'polyline', 'polygon', 'arc', 'text', 'icon'];

export type PlanLayer = 'structure' | 'furniture' | 'annotation';

export const PLAN_LAYERS: PlanLayer[] = ['structure', 'furniture', 'annotation'];

export type PlanCategory =
  | 'table' | 'row' | 'seating' | 'shape' | 'structure' | 'zone' | 'service' | 'decor' | 'marker' | 'annotation';

/** In the server's order (PlanElementType::CATEGORIES); the palette groups by it. */
export const PLAN_CATEGORIES: PlanCategory[] = [
  'table', 'row', 'seating', 'shape', 'structure', 'zone', 'service', 'decor', 'marker', 'annotation',
];

/** A seat, positioned relative to its element's centre and rotated with it. */
export interface PlanSeat {
  /** Always `<elementId>.s<n>`, n from 1. Guest assignments and sales point at it. */
  id: string;
  x: number;
  y: number;
  rotation?: number;
  /** What a person reads: "4" at a table, "C12" in a row. */
  label?: string;
  /** The price-list key; empty means the default price. */
  section?: string;
  /** Catalogue key of the chair model; absent means the standard `chair`. */
  chair?: string;
}

export interface PlanElementStyle {
  fill?: string | null;
  stroke?: string | null;
  stroke_width?: number | null;
  /** A key of the document's `icons` dictionary. */
  icon?: string | null;
}

export type PlanPropValue = string | number | boolean | null;

export interface PlanElement {
  id: string;
  /** A known PlanKind; a reader draws anything else as its bounding box. */
  kind: PlanKind | string;
  layer: PlanLayer;
  /** The catalogue key it was placed from. */
  type?: string | null;
  label?: string | null;
  /** Centre, size and rotation (degrees clockwise), whatever the kind. */
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  style?: PlanElementStyle;
  props?: Record<string, PlanPropValue>;
  seats?: PlanSeat[];
  /** polyline / polygon: relative to the centre, unrotated. */
  points?: [number, number][];
  /** polyline: the wall's thickness. */
  thickness?: number;
  /** Standing capacity of an area: dance floor, standing zone. */
  zone?: { standing_per_m2: number } | null;
  /** text */
  text?: string;
  font_size?: number;
  /** arc (a door): how far it opens, default 90. */
  angle?: number;
  /** arc: 1 or 2 leaves, default 1. */
  leaves?: number;
}

export interface PlanDocument {
  schema: 1;
  unit: 'cm';
  bounds: { w: number; h: number };
  /** SVG path data on a 24 × 24 viewbox, keyed by catalogue key. */
  icons: Record<string, string>;
  elements: PlanElement[];
}

export interface PlanCount {
  type: string;
  count: number;
}

export interface PlanExtra {
  type: string;
  label: string;
  count: number;
  unit_price: string;
  total: string;
}

/** Computed by the server on every save (§15.3). */
export interface PlanSummary {
  element_count: number;
  seats: number;
  standing: number;
  area_m2: number;
  sections: Record<string, number>;
  counts: PlanCount[];
  extras: PlanExtra[];
  extras_total: string;
}

/** Where the editor and the generators put seats (§15.2). */
export type SeatRule =
  | { type: 'around'; count: number }
  | { type: 'sides'; spacing: number; ends?: boolean }
  | { type: 'row'; spacing: number }
  | { type: 'single' };

/** Kind-specific starting values copied into a new element when placed. */
export interface PlanElementDefaults {
  thickness?: number;
  angle?: number;
  leaves?: number;
  zone?: { standing_per_m2: number };
  text?: string;
  font_size?: number;
  /** A polygon placed whole (a triangle): its points, relative to the centre of a default_w × default_h box. */
  points?: [number, number][];
}

export interface PlanElementType {
  id: string;
  key: string;
  labels: Partial<Record<'en' | 'pt' | 'es' | 'fr', string>>;
  /** Resolved by the server for the reader's locale. */
  label: string;
  category: PlanCategory;
  kind: PlanKind;
  layer: PlanLayer;
  default_w: number;
  default_h: number;
  seat_rule: SeatRule | null;
  style: { fill?: string | null; stroke?: string | null; stroke_width?: number | null } | null;
  /** SVG path data, 24 × 24 viewbox. */
  icon: string | null;
  defaults: PlanElementDefaults | null;
  /** Decimal string, e.g. "3.50". */
  unit_price: string | null;
  is_system: boolean;
  is_active: boolean;
  position: number;
}

export type PlanElementTypeDraft = Partial<Omit<PlanElementType, 'id' | 'label' | 'is_system'>>;

export type ResourceKind = 'space' | 'item';

export interface Resource {
  id: string;
  name: string;
  kind: ResourceKind;
  description: string | null;
  booking_unit: 'day' | 'range';
  buffer_before_minutes: number;
  buffer_after_minutes: number;
  default_hold_days: number;
  area_m2: number | string | null;
  structure_version: number;
  /** Clients may move, add and remove furniture in their own event's plan (root docs/29 §5.5). */
  customer_can_rearrange?: boolean;
  position: number;
  is_active: boolean;
  layout_count?: number;
  created_at?: string;
  updated_at?: string;
}

export type ResourceDraft = Partial<Pick<Resource,
  'name' | 'kind' | 'description' | 'booking_unit' | 'buffer_before_minutes'
  | 'buffer_after_minutes' | 'default_hold_days' | 'position' | 'is_active' | 'customer_can_rearrange'>>;

export interface SpaceLayout {
  id: string;
  resource_id: string;
  name: string;
  current_version: number;
  structure_version: number;
  /** Drawn against an older structure: the room changed since. */
  stale: boolean;
  capacity_seated: number;
  capacity_standing: number;
  element_count: number;
  position: number;
  is_active: boolean;
  updated_at?: string;
}

export interface ResourceDetail extends Resource {
  layouts: SpaceLayout[];
}

export interface PlanAuthor {
  id: string;
  name: string;
}

/** One saved version of a structure or layout document. */
export interface PlanVersion {
  version: number;
  document: PlanDocument;
  summary: PlanSummary | null;
  updated_at?: string | null;
  updated_by?: PlanAuthor | null;
}

export interface SpaceLayoutDetail extends SpaceLayout {
  document: PlanDocument;
  summary: PlanSummary | null;
  updated_by: PlanAuthor | null;
  resource: { id: string; name: string };
  structure: { version: number; document: PlanDocument };
}

/** The 409 body's `data`: who saved in between. */
export interface PlanConflict {
  version: number;
  updated_by: PlanAuthor | null;
  updated_at: string | null;
}

export type PlanGenerator = 'rows' | 'banquet';

export interface PlanArea {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RowsGeneratorParams {
  area: PlanArea;
  type?: string;
  seat_spacing?: number;
  row_spacing?: number;
  aisle_width?: number;
  blocks?: number;
  first_row?: string;
  section?: string;
  chair?: string;
}

export interface BanquetGeneratorParams {
  area: PlanArea;
  type: string;
  gap?: number;
  start_number?: number;
  section?: string;
  chair?: string;
}

/** How a reader colours a seat (increment 2: guests and sales). */
export type SeatState = 'free' | 'assigned' | 'sold' | 'held' | 'selected';

/** What the plan canvas reports about a pointer event on its stage. */
export interface StagePointer {
  evt: PointerEvent | MouseEvent;
  /** Document coordinates, in cm. */
  pos: { x: number; y: number };
  /** True when the pointer hit no element: the background or the locked base. */
  onEmpty: boolean;
}
