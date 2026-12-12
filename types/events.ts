import type { PlanAuthor, PlanDocument, PlanSummary } from '~/types/plans';
import type { EffectivePortalModules, PortalModuleSettings } from '~/types/menus';

/**
 * Events (root docs/28 §3, §9, §14, §15.6): a resource booked for a deal or
 * for the tenant's own event. A booking on a space carries its own copy of a
 * floor plan, its guests and seating, and — when seats are on sale — a price
 * list and the sales made against it.
 */

export type EventState = 'held' | 'confirmed' | 'released';

export const GUEST_TAGS = ['child', 'vegetarian', 'vegan', 'accessible_seat', 'high_chair'] as const;
export type GuestTag = typeof GUEST_TAGS[number];

export const GUEST_RSVP = ['pending', 'yes', 'no'] as const;
export type GuestRsvp = typeof GUEST_RSVP[number];

export type PaymentState = 'pending' | 'paid';

/** The plan's counters, as the calendar row carries them. */
export interface EventPlanRow {
  id: string;
  capacity_seated: number;
  capacity_standing: number;
  extras_total: string;
  sells_seats: boolean;
  currency: string;
  guest_count: number;
  seated_count: number;
  sold_count: number;
}

/**
 * One booking on the calendar. A row the reader may not see keeps its
 * resource, dates and state — the date is taken all the same — with
 * `masked` set and everything else null.
 */
export interface EventRow {
  id: string;
  resource: { id: string; name: string | null };
  starts_at: string;
  ends_at: string;
  state: EventState;
  hold_expires_at: string | null;
  title: string | null;
  deal: { id: string; title: string | null } | null;
  own_event: boolean | null;
  release_reason?: string | null;
  plan: EventPlanRow | null;
  created_at?: string | null;
  masked: boolean;
}

export interface EventPlanDetail extends EventPlanRow {
  current_version: number;
  structure_version: number;
  /** Drawn against an older room: the structure changed since. */
  stale: boolean;
  source_layout_id: string | null;
  source_layout_version: number | null;
  document: PlanDocument;
  summary: PlanSummary | null;
  updated_by: PlanAuthor | null;
}

/** Who sits on a seat, and the sale that bought it; either may be absent. */
export interface SeatOccupant {
  guest_id?: string;
  guest_name?: string;
  sale_id?: string;
}

export interface EventGuest {
  id: string;
  name: string;
  group_label: string | null;
  tags: GuestTag[];
  rsvp: GuestRsvp;
  contact_id: string | null;
  seat_id: string | null;
  /** Only for people who may edit the event: the key is absent otherwise. */
  allergy_note?: string | null;
}

export interface GuestDraft {
  name?: string;
  group_label?: string | null;
  tags?: GuestTag[];
  allergy_note?: string | null;
  rsvp?: GuestRsvp;
}

/** One line of the price list: `''` is the default section. */
export interface SeatPrice {
  section: string;
  price: string;
}

export interface SeatSaleLine {
  seat_id: string;
  seat_label: string;
  section: string;
  price: string;
}

export interface SeatSale {
  id: string;
  event_plan_id: string;
  /** Null when the reader may not read the buyer (`contact_masked`). */
  contact: { id: string; name: string | null } | null;
  contact_masked: boolean;
  seat_count: number;
  total: string;
  currency: string;
  /** A cancelled sale reads `cancelled` here too; `cancelled_at` says when. */
  payment_state: PaymentState | 'cancelled';
  paid_at: string | null;
  cancelled_at: string | null;
  note: string | null;
  created_at: string | null;
  lines: SeatSaleLine[];
  /** On a contact's purchases: the event, when the reader may see it. */
  event?: { id: string; title: string | null; starts_at: string; resource: string | null } | null;
}

/** The event screen: the row, plus what this person may do and the plan with everything on it. */
export interface EventDetail extends Omit<EventRow, 'plan'> {
  can: { edit: boolean; sell: boolean };
  plan: EventPlanDetail | null;
  structure?: { version: number; document: PlanDocument };
  seats?: Record<string, SeatOccupant>;
  guests?: EventGuest[];
  prices?: SeatPrice[];
  sales?: SeatSale[];
  /**
   * The client portal's modules (docs/30 §3.2): this event's own switches
   * (any subset; null = as the pipeline), the pipeline's, and the result.
   */
  portal_modules?: {
    override: PortalModuleSettings | null;
    pipeline: EffectivePortalModules;
    effective: EffectivePortalModules;
  } | null;
  /** Filled by the service from `portal_modules`: read this, never the raw field. */
  portal?: EventPortal;
}

export interface EventPortal {
  override: PortalModuleSettings | null;
  /** What the deal's pipeline gives; null when the server did not say. */
  pipeline: EffectivePortalModules | null;
  /** What the client gets; null when the server did not say. */
  effective: EffectivePortalModules | null;
}

export interface EventDraft {
  resource_id: string;
  deal_id?: string | null;
  title?: string | null;
  /** Y-m-d: the wall-clock date at the venue. */
  date: string;
  days?: number;
  state?: 'held' | 'confirmed';
  hold_days?: number;
  layout_id?: string | null;
  sells_seats?: boolean;
}

export interface EventFilters {
  from?: string;
  to?: string;
  resource_id?: string | null;
  deal_id?: string | null;
  include_released?: boolean;
}

export interface SaleDraft {
  contact_id: string;
  seat_ids: string[];
  payment_state?: PaymentState;
  note?: string | null;
}
