import type { PlanCategory, PlanCount, PlanDocument, PlanElement, PlanElementType, PlanExtra } from '~/types/plans';
import { seatsAreChairs } from '~/utils/plans/seats';

/** A new room: 20 × 15 m, nothing in it — what version 0 of a structure is. */
export const emptyDocument = (): PlanDocument => ({
  schema: 1,
  unit: 'cm',
  bounds: { w: 2000, h: 1500 },
  icons: {},
  elements: [],
});

/** `e` + 8 random base36 characters: inside ^[A-Za-z0-9_-]{1,40}$. */
export const newElementId = (taken?: Set<string>): string => {
  for (;;) {
    let id = 'e';
    for (let i = 0; i < 8; i++) id += Math.floor(Math.random() * 36).toString(36);
    if (!taken?.has(id)) return id;
  }
};

export const toRadians = (deg: number): number => (deg * Math.PI) / 180;

/** A point relative to an element's centre, rotated clockwise by `deg`. */
export const rotatePoint = (x: number, y: number, deg: number): [number, number] => {
  const a = toRadians(deg);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return [x * cos - y * sin, x * sin + y * cos];
};

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** The axis-aligned box an element covers once rotated, in document coordinates. */
export const elementBounds = (el: PlanElement): Box => {
  const corners: [number, number][] = [
    [-el.w / 2, -el.h / 2], [el.w / 2, -el.h / 2], [el.w / 2, el.h / 2], [-el.w / 2, el.h / 2],
  ];
  const abs = corners.map(([x, y]) => {
    const [rx, ry] = rotatePoint(x, y, el.rotation || 0);
    return [rx + el.x, ry + el.y] as [number, number];
  });
  return {
    minX: Math.min(...abs.map(p => p[0])),
    minY: Math.min(...abs.map(p => p[1])),
    maxX: Math.max(...abs.map(p => p[0])),
    maxY: Math.max(...abs.map(p => p[1])),
  };
};

export const boxesIntersect = (a: Box, b: Box): boolean =>
  a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;

export const pointsBox = (points: [number, number][]): Box => ({
  minX: Math.min(...points.map(p => p[0])),
  minY: Math.min(...points.map(p => p[1])),
  maxX: Math.max(...points.map(p => p[0])),
  maxY: Math.max(...points.map(p => p[1])),
});

/**
 * Turns absolute points into an element's shape: its centre is the points'
 * bounding-box centre, the points become relative to it, and w/h are the box
 * (a straight wall's height is its thickness, never zero).
 */
export const shapeFromAbsolutePoints = (points: [number, number][], thickness = 1): Pick<PlanElement, 'x' | 'y' | 'w' | 'h' | 'points'> => {
  const box = pointsBox(points);
  const cx = round1((box.minX + box.maxX) / 2);
  const cy = round1((box.minY + box.maxY) / 2);
  return {
    x: cx,
    y: cy,
    w: Math.max(round1(box.maxX - box.minX), 1),
    h: Math.max(round1(box.maxY - box.minY), thickness, 1),
    points: points.map(([x, y]) => [round1(x - cx), round1(y - cy)]),
  };
};

/** Re-centres an element whose relative points no longer sit around (0, 0). */
export const recentre = (el: PlanElement): void => {
  // Only an unrotated shape is re-centred in place; a rotated one keeps its
  // centre, since moving it would also move the rotation pivot.
  if (!el.points || el.points.length === 0 || el.rotation) return;
  const abs = el.points.map(([px, py]) => [px + el.x, py + el.y] as [number, number]);
  Object.assign(el, shapeFromAbsolutePoints(abs, el.kind === 'polyline' ? el.thickness ?? 1 : 1));
};

export const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Shoelace area of a polygon, in cm². */
export const polygonArea = (points: [number, number][]): number => {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
};

/** The area an element covers, in cm²: what a standing zone multiplies. */
export const elementArea = (el: PlanElement): number => {
  if (el.kind === 'polygon' && el.points && el.points.length >= 3) return polygonArea(el.points);
  if (el.kind === 'circle' || el.kind === 'ellipse') return Math.PI * (el.w / 2) * (el.h / 2);
  return el.w * el.h;
};

export interface PreviewSummary {
  elementCount: number;
  seats: number;
  standing: number;
  areaM2: number;
  sections: Record<string, number>;
  counts: PlanCount[];
  extras: PlanExtra[];
  extrasTotal: number;
}

/**
 * The live counter: the same arithmetic the server stores on save (§7.1,
 * §15.3), so the number on screen while drawing is the number the list
 * will show.
 *
 * - Seats are every seat of a furniture element.
 * - Seats of a table or a row are chairs, counted by model (`chair` when
 *   unset); a seating element (chair, bench) counts as itself.
 * - Every furniture element counts by its type.
 * - Extras are the counts whose type has a unit price.
 */
export const previewSummary = (
  doc: PlanDocument,
  typesByKey: Map<string, PlanElementType>,
  structure?: PlanDocument | null,
): PreviewSummary => {
  const counts = new Map<string, number>();
  const sections: Record<string, number> = {};
  let seats = 0;
  let standing = 0;
  let elementCount = 0;

  const add = (type: string, n = 1) => counts.set(type, (counts.get(type) ?? 0) + n);

  for (const el of doc.elements) {
    elementCount++;
    if (el.zone && el.zone.standing_per_m2 > 0) {
      standing += (elementArea(el) / 10_000) * el.zone.standing_per_m2;
    }
    if (el.layer !== 'furniture') continue;

    const category: PlanCategory | undefined = el.type ? typesByKey.get(el.type)?.category : undefined;
    if (el.type) add(el.type);

    for (const seat of el.seats ?? []) {
      seats++;
      const section = seat.section ?? '';
      sections[section] = (sections[section] ?? 0) + 1;
      if (seatsAreChairs(category)) add(seat.chair || 'chair');
    }
  }

  const extras: PlanExtra[] = [];
  let extrasTotal = 0;
  for (const [type, count] of counts) {
    const def = typesByKey.get(type);
    if (!def || def.unit_price === null || def.unit_price === undefined || def.unit_price === '') continue;
    const price = Number(def.unit_price);
    if (Number.isNaN(price)) continue;
    const total = price * count;
    extrasTotal += total;
    extras.push({ type, label: def.label, count, unit_price: price.toFixed(2), total: total.toFixed(2) });
  }

  return {
    elementCount,
    seats,
    standing: Math.floor(standing),
    areaM2: roomArea(structure ?? doc),
    sections,
    counts: [...counts].map(([type, count]) => ({ type, count })),
    extras,
    extrasTotal,
  };
};

/** The room's outline area in m², or the bounds when no outline was drawn. */
export const roomArea = (structure: PlanDocument): number => {
  const outlines = structure.elements.filter(e => e.layer === 'structure' && e.type === 'room_outline' && e.kind === 'polygon');
  const cm2 = outlines.length > 0
    ? outlines.reduce((sum, e) => sum + elementArea(e), 0)
    : structure.bounds.w * structure.bounds.h;
  return Math.round((cm2 / 10_000) * 100) / 100;
};

/** Every element and seat id in a document. */
export const takenIds = (doc: PlanDocument): Set<string> => new Set(doc.elements.map(e => e.id));

/**
 * Gives elements fresh ids when they collide with the document's — a
 * duplicate, or a generator's output — and renumbers their seats to match.
 */
export const withFreshIds = (elements: PlanElement[], taken: Set<string>): PlanElement[] =>
  elements.map((el) => {
    const id = taken.has(el.id) || !/^[A-Za-z0-9_-]{1,40}$/.test(el.id) ? newElementId(taken) : el.id;
    taken.add(id);
    return {
      ...el,
      id,
      seats: el.seats?.map((seat, i) => ({ ...seat, id: `${id}.s${i + 1}` })),
    };
  });
