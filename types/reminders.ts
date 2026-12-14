/**
 * Reminders and notices (root docs/33). The settings are one object; a
 * "before" reminder has a lead time (0 = off), an "after" one is a switch.
 */
export interface ReminderSettings {
  customer: {
    proposal_expiring_days: number;
    menu_closing_days: number;
    charge_due_days: number;
    charge_overdue: boolean;
  };
  staff: {
    hold_expiring_hours: number;
    hold_lapsed: boolean;
    proposal_expired: boolean;
    charge_overdue: boolean;
    email: boolean;
  };
}

/** The product's rules, read-only: the hours, how late is too late, each lead time's ceiling. */
export interface ReminderRules {
  window: { from: number; to: number };
  stale_after_days: number;
  limits: Record<string, number>;
}

export type ReminderKind =
  | 'customer.proposal_expiring'
  | 'customer.menu_closing'
  | 'customer.charge_due'
  | 'customer.charge_overdue'
  | 'staff.hold_expiring'
  | 'staff.hold_lapsed'
  | 'staff.proposal_expired'
  | 'staff.charge_overdue';

/** One reminder that went out about a record, as the charge and proposal views carry them, newest first. */
export interface ReminderSent {
  kind: ReminderKind;
  sent_at: string;
}

export const REMINDER_DEFAULTS: ReminderSettings = {
  customer: { proposal_expiring_days: 3, menu_closing_days: 7, charge_due_days: 7, charge_overdue: true },
  staff: { hold_expiring_hours: 48, hold_lapsed: true, proposal_expired: true, charge_overdue: true, email: true },
};
