import type { PlanCategory, PlanElement, PlanElementType, PlanSeat, SeatRule } from '~/types/plans';

/**
 * Where a table's or a row's seats go (root docs/28 §15.2).
 *
 * The same rule exists in PHP, in the server's generators. The duplication
 * is deliberate and harmless: readers draw the stored seats and never apply
 * a rule, so two copies that disagree only put a seat a few centimetres off.
 * Keep the formulas identical anyway — order and labels matter, because
 * guests and sales point at seat ids.
 */

/** Distance from a table's edge to the centre of its chairs, in cm. */
export const SEAT_OFFSET = 35;

/** How big a seat is drawn, in cm: a chair is about 45 cm across. */
export const SEAT_RADIUS = 20;

export interface SeatSpot {
  x: number;
  y: number;
  rotation: number;
}

/** One decimal, like the server. */
const r1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * The positions of a rule's seats around an element of size w × h, relative
 * to its centre and unrotated.
 *
 * - around N: first seat at the top, clockwise.
 * - sides S: clockwise from the top-left — the top row left to right, the
 *   right end, the bottom row right to left, the left end.
 * - row S: left to right along the centre line.
 * - single: one seat at the centre.
 */
export const seatSpots = (rule: SeatRule, w: number, h: number, countOverride?: number): SeatSpot[] => {
  switch (rule.type) {
    case 'around': {
      const n = Math.max(0, Math.floor(countOverride ?? rule.count));
      const r = Math.max(w, h) / 2 + SEAT_OFFSET;
      return Array.from({ length: n }, (_, i) => {
        const theta = (i * 2 * Math.PI) / n;
        return { x: r1(r * Math.sin(theta)), y: r1(-r * Math.cos(theta)), rotation: r1((theta * 180) / Math.PI) };
      });
    }
    case 'sides': {
      const along = alongX(w, rule.spacing);
      const top = -(h / 2 + SEAT_OFFSET);
      const bottom = h / 2 + SEAT_OFFSET;
      const end = w / 2 + SEAT_OFFSET;
      const spots: SeatSpot[] = along.map(x => ({ x, y: r1(top), rotation: 0 }));
      if (rule.ends) spots.push({ x: r1(end), y: 0, rotation: 90 });
      spots.push(...[...along].reverse().map(x => ({ x, y: r1(bottom), rotation: 180 })));
      if (rule.ends) spots.push({ x: r1(-end), y: 0, rotation: 270 });
      return spots;
    }
    case 'row':
      return alongX(w, rule.spacing).map(x => ({ x, y: 0, rotation: 0 }));
    case 'single':
      return [{ x: 0, y: 0, rotation: 0 }];
    default:
      return [];
  }
};

/** floor(w/S) positions centred along the width: x_i = −w/2 + offset + S/2 + i·S. */
const alongX = (w: number, spacing: number): number[] => {
  if (!(spacing > 0)) return [];
  const n = Math.max(0, Math.floor(w / spacing));
  const offset = (w - n * spacing) / 2;
  return Array.from({ length: n }, (_, i) => r1(-w / 2 + offset + spacing / 2 + i * spacing));
};

/** "4" at a table; "C12" in a row whose `row_label` is "C". */
export const seatLabel = (element: PlanElement, index: number, rule: SeatRule): string =>
  rule.type === 'row' ? `${element.props?.row_label ?? ''}${index + 1}` : String(index + 1);

/**
 * Recomputes an element's seats from its rule, keeping what a person set on
 * them: a seat keeps its section and chair model by position, and seats a
 * resize adds take the value every old seat shared, if they shared one.
 */
export const reseat = (element: PlanElement, rule: SeatRule | null, countOverride?: number): PlanSeat[] => {
  if (!rule) return element.seats ?? [];

  const old = element.seats ?? [];
  const count = rule.type === 'around' ? (countOverride ?? (old.length > 0 ? old.length : rule.count)) : undefined;
  const shared = (key: 'section' | 'chair'): string | undefined => {
    if (old.length === 0) return undefined;
    const first = old[0][key];
    return old.every(s => s[key] === first) ? first : undefined;
  };
  const sharedSection = shared('section');
  const sharedChair = shared('chair');

  return seatSpots(rule, element.w, element.h, count).map((spot, i) => {
    const seat: PlanSeat = {
      id: `${element.id}.s${i + 1}`,
      x: spot.x,
      y: spot.y,
      rotation: spot.rotation,
      label: seatLabel(element, i, rule),
    };
    const section = i < old.length ? old[i].section : sharedSection;
    const chair = i < old.length ? old[i].chair : sharedChair;
    if (section) seat.section = section;
    if (chair) seat.chair = chair;
    return seat;
  });
};

/** Relabels seats after a row's letter or a table's seats changed, keeping positions. */
export const relabelSeats = (element: PlanElement, rule: SeatRule | null): void => {
  if (!rule || !element.seats) return;
  element.seats = element.seats.map((seat, i) => ({ ...seat, id: `${element.id}.s${i + 1}`, label: seatLabel(element, i, rule) }));
};

/**
 * The width a rule needs to hold N seats, for "number of seats" on a long
 * table or a row: seats there follow from the width, so the width follows
 * from the number.
 */
export const widthForSeats = (rule: SeatRule, seats: number, currentW: number): number => {
  switch (rule.type) {
    case 'row':
      return Math.max(rule.spacing, seats * rule.spacing);
    case 'sides': {
      const perSide = Math.max(1, Math.ceil((seats - (rule.ends ? 2 : 0)) / 2));
      return perSide * rule.spacing;
    }
    default:
      return currentW;
  }
};

/** Whether an element's seats are chairs to count by model (tables, rows and shapes), per the summary rule. */
export const seatsAreChairs = (category: PlanCategory | null | undefined): boolean =>
  category === 'table' || category === 'row' || category === 'shape';

/* ── shapes (docs/28 §15.7) ───────────────────────────────────────────── */

/**
 * A shape has no seat rule of its own: each placed shape chooses its seats,
 * and the choice is kept in two scalar props, `seat_mode` and `seat_count`
 * (the server refuses arrays in props). The seats themselves are stored
 * like any table's; the server never recomputes them.
 */
export type ShapeSeatMode = 'none' | 'single' | 'around' | 'sides';

export const SHAPE_SEAT_MODES: ShapeSeatMode[] = ['none', 'single', 'around', 'sides'];

/** The most seats one shape can take. */
export const SHAPE_MAX_SEATS = 100;

/** What a shape of this kind can offer: around a round one, around or along a rectangle, one seat in anything else. */
export const shapeSeatModes = (kind: PlanElement['kind']): ShapeSeatMode[] => {
  switch (kind) {
    case 'circle':
    case 'ellipse':
      return ['none', 'single', 'around'];
    case 'rect':
      return ['none', 'single', 'around', 'sides'];
    case 'polygon':
      return ['none', 'single'];
    default:
      return [];
  }
};

export const shapeSeatMode = (element: PlanElement): ShapeSeatMode => {
  const mode = element.props?.seat_mode;
  return typeof mode === 'string' && (SHAPE_SEAT_MODES as string[]).includes(mode) ? mode as ShapeSeatMode : 'none';
};

/** A count that suits the outline: a chair every 60 cm or so. */
export const defaultShapeSeatCount = (mode: ShapeSeatMode, w: number, h: number): number => {
  if (mode === 'around') {
    const a = w / 2 + SEAT_OFFSET;
    const b = h / 2 + SEAT_OFFSET;
    // Ramanujan's perimeter of an ellipse; a rectangle's is close enough here.
    const perimeter = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
    return Math.min(SHAPE_MAX_SEATS, Math.max(2, Math.floor(perimeter / 60)));
  }
  if (mode === 'sides') return Math.min(SHAPE_MAX_SEATS, Math.max(2, 2 * Math.floor(Math.max(w, h) / 60)));
  return mode === 'single' ? 1 : 0;
};

/**
 * Seat positions for a shape, relative to its centre and unrotated, just
 * outside its outline:
 *
 * - single: at the centre — the shape IS the chair (a stool, an armchair);
 * - around a circle or an ellipse: evenly by angle on the ellipse
 *   SEAT_OFFSET larger, first seat at the top, clockwise (a circle gives
 *   exactly a round table's seats);
 * - around a rectangle: evenly along the rectangle SEAT_OFFSET larger,
 *   first seat at the top centre, clockwise, each facing the shape;
 * - sides: along the two long sides, the first side clockwise from its
 *   start, the second back again — top left→right then bottom right→left
 *   on a wide shape; right top→bottom then left bottom→top on a tall one.
 */
export const shapeSeatSpots = (kind: PlanElement['kind'], mode: ShapeSeatMode, w: number, h: number, count: number): SeatSpot[] => {
  const n = Math.max(0, Math.min(SHAPE_MAX_SEATS, Math.floor(count)));
  if (mode === 'single') return [{ x: 0, y: 0, rotation: 0 }];
  if (n === 0 || mode === 'none') return [];

  if (mode === 'around' && (kind === 'circle' || kind === 'ellipse')) {
    const a = w / 2 + SEAT_OFFSET;
    const b = h / 2 + SEAT_OFFSET;
    return Array.from({ length: n }, (_, i) => {
      const theta = (i * 2 * Math.PI) / n;
      return { x: r1(a * Math.sin(theta)), y: r1(-b * Math.cos(theta)), rotation: r1((theta * 180) / Math.PI) };
    });
  }

  if (mode === 'around' && kind === 'rect') {
    const hw = w / 2 + SEAT_OFFSET;
    const hh = h / 2 + SEAT_OFFSET;
    const perimeter = 4 * (hw + hh);
    return Array.from({ length: n }, (_, i) => {
      // Distance travelled clockwise from the top centre.
      let d = (i * perimeter) / n;
      if (d < hw) return { x: r1(d), y: r1(-hh), rotation: 0 };
      d -= hw;
      if (d < 2 * hh) return { x: r1(hw), y: r1(-hh + d), rotation: 90 };
      d -= 2 * hh;
      if (d < 2 * hw) return { x: r1(hw - d), y: r1(hh), rotation: 180 };
      d -= 2 * hw;
      if (d < 2 * hh) return { x: r1(-hw), y: r1(hh - d), rotation: 270 };
      d -= 2 * hh;
      return { x: r1(-hw + d), y: r1(-hh), rotation: 0 };
    });
  }

  if (mode === 'sides' && kind === 'rect') {
    const first = Math.ceil(n / 2);
    const second = n - first;
    const spread = (length: number, k: number) => Array.from({ length: k }, (_, i) => -length / 2 + ((i + 0.5) * length) / k);
    if (w >= h) {
      const top = spread(w, first).map(x => ({ x: r1(x), y: r1(-(h / 2 + SEAT_OFFSET)), rotation: 0 }));
      const bottom = spread(w, second).reverse().map(x => ({ x: r1(x), y: r1(h / 2 + SEAT_OFFSET), rotation: 180 }));
      return [...top, ...bottom];
    }
    const right = spread(h, first).map(y => ({ x: r1(w / 2 + SEAT_OFFSET), y: r1(y), rotation: 90 }));
    const left = spread(h, second).reverse().map(y => ({ x: r1(-(w / 2 + SEAT_OFFSET)), y: r1(y), rotation: 270 }));
    return [...right, ...left];
  }

  return [];
};

/**
 * A shape's seats from its `seat_mode` and `seat_count`: ids
 * `<element>.s<n>`, labels 1…n. A seat whose id survives keeps its section
 * and chair model; a new one takes the value every old seat shared, if
 * they shared one (the same courtesy `reseat` pays a table).
 */
export const shapeSeats = (element: PlanElement): PlanSeat[] => {
  const mode = shapeSeatMode(element);
  if (!shapeSeatModes(element.kind).includes(mode)) return [];
  const count = mode === 'single' ? 1 : Math.floor(Number(element.props?.seat_count ?? 0));
  const old = new Map((element.seats ?? []).map(seat => [seat.id, seat]));
  const shared = (key: 'section' | 'chair'): string | undefined => {
    const values = new Set((element.seats ?? []).map(seat => seat[key]));
    return values.size === 1 ? [...values][0] : undefined;
  };
  const sharedSection = shared('section');
  const sharedChair = shared('chair');

  return shapeSeatSpots(element.kind, mode, element.w, element.h, count).map((spot, i) => {
    const id = `${element.id}.s${i + 1}`;
    const before = old.get(id);
    const seat: PlanSeat = { id, x: spot.x, y: spot.y, rotation: spot.rotation, label: String(i + 1) };
    const section = before ? before.section : sharedSection;
    const chair = before ? before.chair : sharedChair;
    if (section) seat.section = section;
    if (chair) seat.chair = chair;
    return seat;
  });
};

/**
 * Sets a shape's seat choice and regenerates its seats. `none` clears both
 * props, so a shape without seats carries nothing about them.
 */
export const setShapeSeats = (element: PlanElement, mode: ShapeSeatMode, count?: number): void => {
  const props = { ...(element.props ?? {}) };
  delete props.seat_mode;
  delete props.seat_count;
  if (mode !== 'none' && shapeSeatModes(element.kind).includes(mode)) {
    props.seat_mode = mode;
    if (mode !== 'single') {
      const n = count ?? defaultShapeSeatCount(mode, element.w, element.h);
      props.seat_count = Math.max(mode === 'sides' ? 2 : 1, Math.min(SHAPE_MAX_SEATS, Math.floor(n)));
    }
  }
  element.props = Object.keys(props).length > 0 ? props : undefined;
  const seats = shapeSeats(element);
  if (seats.length > 0) element.seats = seats;
  else delete element.seats;
};

/**
 * An element's seats after its size changed: a shape from its seat choice,
 * a catalogue type from its rule, anything else as it was.
 */
export const reseatElement = (element: PlanElement, type: PlanElementType | null | undefined): PlanSeat[] | undefined => {
  if (type?.category === 'shape') {
    const seats = shapeSeats(element);
    return seats.length > 0 ? seats : undefined;
  }
  if (type?.seat_rule) return reseat(element, type.seat_rule);
  return element.seats;
};

/** "A", "B", … "Z", "AA", "AB", … for the n-th row (0-based). */
export const rowLetter = (n: number): string => {
  let s = '';
  let i = n;
  do {
    s = String.fromCharCode(65 + (i % 26)) + s;
    i = Math.floor(i / 26) - 1;
  } while (i >= 0);
  return s;
};
