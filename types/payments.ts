/**
 * Charges on an event and their simulated payments (root docs/31 §4).
 *
 * Nothing here moves money: a client's payment in the portal is a
 * simulation, and staff mark a bank transfer or cash by hand. Amounts are
 * strings with two decimals, as every price in the panel.
 */

import type { ReminderSent } from '~/types/reminders';

export type ChargeState = 'pending' | 'paid' | 'cancelled';

/** `portal`: the client paid in the portal (simulated); `manual`: marked by hand. */
export type ChargePaidVia = 'portal' | 'manual';

/** One try at paying a charge. Append-only: the trail. */
export interface ChargeAttempt {
  outcome: 'succeeded' | 'declined';
  reference: string | null;
  amount: string | null;
  by: 'client' | 'admin';
  actor_name: string | null;
  created_at: string;
  /** `simulated` (the client in the portal) or `manual` (marked paid by staff). */
  provider: string;
}

export interface Charge {
  id: string;
  description: string;
  amount: string;
  currency: string;
  /** YYYY-MM-DD, or null. */
  due_on: string | null;
  state: ChargeState;
  /** Pending and due before today, in the tenant's time zone; computed by the server. */
  overdue: boolean;
  paid_at: string | null;
  paid_via: ChargePaidVia | null;
  reference: string | null;
  cancelled_at: string | null;
  position?: number;
  /** Who created it, when the server says. */
  created_by: string | null;
  attempts: ChargeAttempt[];
  /** The reminders sent about it (root docs/33 §7), newest first; staff views only. */
  reminders?: ReminderSent[];
}

export interface ChargeTotals {
  total: string;
  paid: string;
  outstanding: string;
  overdue: string;
}

/** What the plan builder starts from: the menu's estimate plus the plan's extras. */
export interface SuggestedTotal {
  menu_estimate: string;
  extras_total: string;
  sum: string;
}

/**
 * What this admin may do here (docs/31 §9): `create` and `edit` need an open
 * event; `settle` (mark paid or unpaid, cancel, reorder) works on a released
 * one too.
 */
export interface ChargePermissions {
  create: boolean;
  edit: boolean;
  settle: boolean;
}

export interface EventCharges {
  simulated: boolean;
  currency: string;
  can: ChargePermissions | null;
  charges: Charge[];
  totals: ChargeTotals;
  suggested_total: SuggestedTotal;
}

export interface ChargeDraft {
  description: string;
  amount: string;
  due_on: string | null;
}

export interface MarkPaidDraft {
  reference?: string | null;
  /** YYYY-MM-DD; the server's now when left out. */
  paid_at?: string | null;
}

/** POST /events/{id}/charges/plan (docs/31 §4.5). */
export interface PaymentPlanDraft {
  total: string;
  /** 0–100; 0 makes no deposit. */
  deposit_percent: number;
  deposit_due_on: string;
  /** 0–12. */
  instalments: number;
  balance_due_on: string;
}

/** A line of the server's preview (`preview: true`), in the tenant's default language. */
export interface PreviewLine {
  description: string;
  amount: string;
  due_on: string;
}

/** A line the plan would create, as the builder previews it. */
export interface PlanLine {
  kind: 'deposit' | 'instalment' | 'balance';
  /** For an instalment: its number and how many there are. */
  index?: number;
  of?: number;
  amount: string;
  due_on: string;
}

export const CHARGE_LIMITS = { description: 160, reference: 120, instalments: 12 } as const;
