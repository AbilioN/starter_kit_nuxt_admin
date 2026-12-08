import type { CustomFieldDescriptor, CustomFieldValue } from '~/types/custom-fields';

// The agenda's JSON contract.
//
// Mirrors what the backend builds in BuildAgendaUseCase. The server computes
// the whole screen — window, grid, counts, cards and their menus — and this
// panel renders it; nothing here recomputes a total or decides whether an
// action applies.

export interface AgendaTotals {
  count: number;
  confirmed: number;
}

export interface AppointmentTypeRef {
  slug: string;
  label: string;
  color: string;
  icon: string | null;
}

export interface AppointmentStatusRef {
  slug: string;
  label: string;
  color: string;
  confirmed: boolean;
}

export interface AppointmentLocation {
  address: string | null;
  postcode: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  /** False means this stop cannot take part in a route yet. */
  geocoded: boolean;
}

/**
 * One entry of a card's menu.
 *
 * Two shapes: a `link` the panel opens, or an `endpoint` it calls. Both are
 * assembled server-side, so the panel never builds a provider URL or learns a
 * route it should not know.
 */
export interface AppointmentAction {
  key: string;
  label: string;
  icon: string | null;
  kind: 'link' | 'endpoint';
  href?: string;
  target?: string;
  endpoint?: string;
  method?: string;
  field?: string;
  options?: Array<{ id: string; label: string; color: string }>;
  payload?: Record<string, unknown>;
}

/** Keyed by sub-menu: `general`, `contact`, `export`, `planning`. */
export type AppointmentActions = Record<string, AppointmentAction[]>;

export interface AppointmentCard {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  /** True when the appointment continues on another day. */
  spans_days: boolean;
  type: AppointmentTypeRef | null;
  status: AppointmentStatusRef | null;
  assigned_admin_id: string | null;
  location: AppointmentLocation;
  subject: { type: string; id: string } | null;
  actions: AppointmentActions;
  /**
   * True when this appointment sits in a colleague's agenda and the reader
   * may not read it (CRM roadmap 2.1). The server has already replaced its
   * contents — title, description, location, subject, custom values, menu —
   * with null or an empty list; what survives is the time, the type, the
   * status and the assignee. Draw the dots because this says so, never by
   * guessing from a missing title.
   */
  masked: boolean;
  /**
   * Whether the card may offer its inline controls — title, type, assignee.
   * Null on a masked card.
   */
  editable: boolean | null;
  /**
   * The tenant's own values for this appointment — compact on purpose.
   *
   * What each field LOOKS like travels once, in `Agenda.custom_fields`, and is
   * joined to these by `field`. A week is around a hundred cards; carrying a
   * label, an icon and two colours on each of them would make the tenant's
   * presentation config most of the payload.
   */
  custom: CustomFieldValue[];
}

export interface AgendaDay extends AgendaTotals {
  date: string;
  is_today: boolean;
  /** Null in the month view, which carries counts only — by design. */
  appointments: AppointmentCard[] | null;
}

export interface AgendaHour extends AgendaTotals {
  hour: number;
  label: string;
  appointments: AppointmentCard[];
}

export interface AgendaGroup {
  key: string | null;
  label: string | null;
  totals: AgendaTotals;
  days?: AgendaDay[];
  hours?: AgendaHour[];
}

export type AgendaView = 'day' | 'week' | 'month';
export type AgendaGroupBy = 'assigned_admin' | 'type' | 'status' | 'city';

/** A tenant field's filter: a scalar, or a range for dates and numbers. */
export type CustomFieldFilter = string | number | boolean | null | { from?: string | number | null; to?: string | number | null };

export interface AgendaFilters {
  type_id?: string | null;
  status_id?: string | null;
  assigned_admin_id?: string | null;
  /**
   * Several assignees — "my team". `me` stands for whoever is asking, which
   * is what lets one shared "Mine" filter mean something different to each
   * person who opens it.
   */
  assigned_admin_ids?: string[];
  /**
   * Free text over title, description and address. Matches only rows this
   * reader may read: a search that kept a colleague's hidden row on screen
   * would say what it contains.
   */
  q?: string | null;
  /**
   * The tenant's own fields, keyed by storage column (`cf_3`).
   *
   * Kept in its own namespace rather than flattened alongside the core keys,
   * so a tenant who invents a field called `status_id` cannot shadow one. The
   * server decides WHICH keys are allowed, per reader — a key this admin may
   * not see is refused exactly as an invented one is, because a filter that
   * narrows results reads a hidden value without ever returning it.
   */
  custom?: Record<string, CustomFieldFilter>;
}

/** The tenant's vocabulary and people, sent once per screen. */
export interface AgendaLookups {
  types: Array<{ id: string; label: string; color: string; icon: string | null }>;
  statuses: Array<{ id: string; label: string; color: string }>;
  assignees: Array<{ id: string; name: string }>;
}

export interface Agenda {
  view: AgendaView;
  date: string;
  from: string;
  to: string;
  iso_week: number;
  group_by: AgendaGroupBy | null;
  filters: AgendaFilters;
  totals: AgendaTotals;
  groups: AgendaGroup[];
  /**
   * The tenant's custom fields for this screen, described ONCE.
   *
   * Sent with the agenda rather than fetched separately, so the panel makes no
   * second request to find out what the chips on the cards mean — and so the
   * two can never disagree about which fields exist. Already filtered to what
   * this reader may see: a field hidden from their role is not described here
   * either.
   */
  custom_fields: CustomFieldDescriptor[];
  /**
   * What the filter bar and the cards' inline controls offer — sent once, not
   * on every card: the same twenty names on a hundred cards would be most of
   * the payload.
   */
  lookups: AgendaLookups;
}

export interface AgendaResponse {
  success: boolean;
  data: Agenda;
}

// --- Routing --------------------------------------------------------------

export interface RouteStop {
  order: number;
  id: string;
  label: string;
  address: string | null;
  lat: number;
  lng: number;
}

export interface RouteLeg {
  from: string;
  to: string;
  distance_meters: number;
  duration_seconds: number;
}

export interface OptimizedRoute {
  provider: string;
  /**
   * True when the figures are straight-line estimates rather than driving
   * data. Must be surfaced: a guess presented as a duration is how a driver
   * ends up late.
   */
  estimated: boolean;
  stops: RouteStop[];
  legs: RouteLeg[];
  total_distance_meters: number;
  total_duration_seconds: number;
}

export interface OptimizeRouteRequest {
  appointment_ids: string[];
  origin_appointment_id?: string | null;
  destination_appointment_id?: string | null;
  round_trip?: boolean;
}

export interface OptimizedRouteResponse {
  success: boolean;
  data: OptimizedRoute;
}

// --- Saved filters --------------------------------------------------------

/** What a saved agenda filter holds: the filters, plus how to look at them. */
export interface AgendaPresetFilters extends AgendaFilters {
  view?: AgendaView;
  group_by?: AgendaGroupBy;
}

/**
 * A screen's filter under a name (CRM roadmap 2.2) — kept for one admin, or
 * published as a button for everyone.
 */
export interface FilterPreset {
  id: string;
  screen: 'agenda';
  name: string;
  filters: AgendaPresetFilters;
  is_shared: boolean;
  /** Saved by the person reading this. */
  mine: boolean;
  /** Decided by the server: a published preset is the team's. */
  can_edit: boolean;
}

export interface FilterPresetListResponse {
  success: boolean;
  data: FilterPreset[];
  /** Whether this admin may publish a filter for everyone. */
  can_manage_shared: boolean;
}
