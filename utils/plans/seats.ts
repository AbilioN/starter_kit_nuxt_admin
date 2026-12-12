import type { PlanCategory, PlanElement, PlanSeat, SeatRule } from '~/types/plans';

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

interface SeatSpot {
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

/** Whether an element's seats are chairs to count by model (tables and rows), per the summary rule. */
export const seatsAreChairs = (category: PlanCategory | null | undefined): boolean =>
  category === 'table' || category === 'row';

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
