import type { PlanDocument, SeatState } from '~/types/plans';
import type { EventState, SeatOccupant, SeatPrice } from '~/types/events';

/* ── days ─────────────────────────────────────────────────────────────── */

const pad = (n: number) => String(n).padStart(2, '0');

/** A local date as `Y-m-d`. */
export const toYmd = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** `Y-m-d` as a local midnight, so formatting it never shifts it by a day. */
const fromYmd = (ymd: string): Date => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
};

export const addDays = (ymd: string, n: number): string => {
  const d = fromYmd(ymd);
  d.setDate(d.getDate() + n);
  return toYmd(d);
};

/**
 * The days of a booking as the venue reads them. A day is the wall-clock
 * date at the venue, midnight to midnight, and the server writes moments in
 * the venue's zone: the date part of the ISO string IS the day. Converting to
 * the browser's zone would move a Saturday to Friday for anyone west of it.
 * `ends_at` is the midnight after the last day.
 */
export const eventDays = (startsAt: string, endsAt: string): { first: string; last: string } => {
  const first = startsAt.slice(0, 10);
  const end = endsAt.slice(0, 10);
  const atMidnight = endsAt.slice(11, 19) === '00:00:00';
  const last = atMidnight && end > first ? addDays(end, -1) : end;
  return { first, last };
};

export const formatDay = (ymd: string, locale: string): string =>
  fromYmd(ymd).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export const formatEventDates = (startsAt: string, endsAt: string, locale: string): string => {
  const { first, last } = eventDays(startsAt, endsAt);
  return first === last ? formatDay(first, locale) : `${formatDay(first, locale)} – ${formatDay(last, locale)}`;
};

/** The first and last day of a month (`Y-m`), for the calendar's range. */
export const monthRange = (month: string): { from: string; to: string } => {
  const [y, m] = month.split('-').map(Number);
  return { from: toYmd(new Date(y, m - 1, 1)), to: toYmd(new Date(y, m, 0)) };
};

export const shiftMonth = (month: string, by: number): string => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

export const stateColor = (state: EventState): string =>
  ({ held: 'warning', confirmed: 'success', released: 'grey' } as const)[state] ?? 'grey';

/* ── seats ────────────────────────────────────────────────────────────── */

export interface EventSeat {
  id: string;
  /** What the panel prints: "C12" in a row, "7 · 4" at table 7. */
  label: string;
  section: string;
  elementId: string;
}

export interface SeatIndex {
  seats: Map<string, EventSeat>;
  /** Normalised label → seat id; null when two seats answer to it. */
  byLabel: Map<string, string | null>;
}

/** Case, spacing and the separator do not matter when a person types a label. */
export const normaliseSeatLabel = (text: string): string =>
  text.trim().toUpperCase().replace(/\s*[·•]\s*/g, ' · ').replace(/\s+/g, ' ');

/**
 * Every seat of an event's plan, by id and by the label a person types —
 * named exactly as the server's EventSeats names it, which is what a sale's
 * lines print:
 *
 * - a row (an element with a `row_label`): the seat's own label, "C12";
 * - any other element with a label: "<element> · <seat>", so table 1's
 *   seat 10 is "1 · 10" and never "10", which is table 10's name;
 * - otherwise the seat's own label.
 *
 * Decided by what the element is, never by comparing strings. A label two
 * seats share (two unlabelled chairs both "1") is refused, not guessed.
 */
export const seatIndex = (doc: PlanDocument | null | undefined): SeatIndex => {
  const seats = new Map<string, EventSeat>();
  const byLabel = new Map<string, string | null>();

  for (const element of doc?.elements ?? []) {
    const elementLabel = element.label ? String(element.label) : '';
    const isRow = typeof element.props?.row_label === 'string' && element.props.row_label !== '';

    for (const seat of element.seats ?? []) {
      const own = String(seat.label ?? '');
      const label = (!isRow && elementLabel !== '' ? `${elementLabel} · ${own}` : own).slice(0, 60);

      seats.set(seat.id, { id: seat.id, label: label || seat.id, section: String(seat.section ?? ''), elementId: element.id });

      const key = normaliseSeatLabel(label);
      if (!key) continue;
      const existing = byLabel.get(key);
      if (existing === undefined) byLabel.set(key, seat.id);
      else if (existing !== seat.id) byLabel.set(key, null);
    }
  }

  return { seats, byLabel };
};

export interface ParsedSeats {
  ids: string[];
  /** Tokens no seat answers to. */
  unknown: string[];
  /** Tokens two seats answer to. */
  ambiguous: string[];
}

/**
 * Seats from what a person typed: labels and ranges, separated by commas —
 * "A1-A4, B7", "C1-12", "7 · 1-7 · 4".
 */
export const parseSeatInput = (text: string, index: SeatIndex): ParsedSeats => {
  const ids: string[] = [];
  const unknown: string[] = [];
  const ambiguous: string[] = [];
  const push = (id: string) => { if (!ids.includes(id)) ids.push(id); };

  for (const token of text.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean)) {
    const key = normaliseSeatLabel(token);
    const hit = index.byLabel.get(key);
    if (hit) { push(hit); continue; }
    if (hit === null) { ambiguous.push(token); continue; }

    const range = /^(.*?)(\d+)\s*-\s*(.*?)(\d+)$/.exec(key);
    const prefix = range?.[1] ?? '';
    if (!range || (range[3] !== '' && range[3] !== prefix)) { unknown.push(token); continue; }

    let from = Number(range[2]);
    let to = Number(range[4]);
    if (from > to) [from, to] = [to, from];
    if (to - from > 500) { unknown.push(token); continue; }

    for (let n = from; n <= to; n++) {
      const id = index.byLabel.get(normaliseSeatLabel(`${prefix}${n}`));
      if (id) push(id);
      else if (id === null) ambiguous.push(`${prefix}${n}`);
      else unknown.push(`${prefix}${n}`);
    }
  }

  return { ids, unknown, ambiguous };
};

/** Seat colours on the seating tab: a guest's seat, a sold one, and the ones to point at. */
export const seatingStates = (occupants: Record<string, SeatOccupant>, highlighted: string[] = []): Record<string, SeatState> => {
  const states: Record<string, SeatState> = {};
  for (const [id, who] of Object.entries(occupants)) {
    if (who.guest_id) states[id] = 'assigned';
    else if (who.sale_id) states[id] = 'sold';
  }
  for (const id of highlighted) states[id] = 'selected';
  return states;
};

/** Seat colours at the box office: sold, taken by a guest, or in the basket. */
export const boxOfficeStates = (occupants: Record<string, SeatOccupant>, selected: string[]): Record<string, SeatState> => {
  const states: Record<string, SeatState> = {};
  for (const [id, who] of Object.entries(occupants)) {
    states[id] = who.sale_id ? 'sold' : 'assigned';
  }
  for (const id of selected) if (!occupants[id]) states[id] = 'selected';
  return states;
};

/** Money in cents, so a basket of 37 seats at 12.10 adds up exactly. */
export const toCents = (value: string | number | null | undefined): number => Math.round(Number(value ?? 0) * 100);

export interface Basket {
  total: number;
  /** Sections in the basket with no price: the server refuses the sale. */
  unpriced: string[];
}

export const priceBasket = (seatIds: string[], index: SeatIndex, prices: SeatPrice[]): Basket => {
  const bySection = new Map(prices.map(p => [p.section ?? '', toCents(p.price)]));
  let cents = 0;
  const unpriced = new Set<string>();
  for (const id of seatIds) {
    const section = index.seats.get(id)?.section ?? '';
    const price = bySection.get(section);
    if (price === undefined) unpriced.add(section);
    else cents += price;
  }
  return { total: cents / 100, unpriced: [...unpriced] };
};
