/**
 * Proposals and contracts (root docs/32). A proposal is also the contract:
 * it carries its terms, and accepting it is signing it.
 *
 * Amounts are strings with two decimals, as every price in the panel; dates
 * without a time are YYYY-MM-DD.
 */
import type { Translations } from '~/types/menus';
import type { ReminderSent } from '~/types/reminders';

/** `expired` is never stored: a sent proposal past `valid_until` reads so. */
export type ProposalState = 'draft' | 'sent' | 'accepted' | 'declined' | 'withdrawn' | 'expired';

export const PROPOSAL_STATES: ProposalState[] = ['draft', 'sent', 'accepted', 'declined', 'withdrawn', 'expired'];

export type ProposalLineKind = 'space' | 'menu' | 'extra' | 'custom' | 'discount';

export interface ProposalLine {
  id?: string;
  position?: number;
  kind: ProposalLineKind;
  /** The space's id, the menu's id, or the catalogue type's key. */
  ref: string | null;
  description: string;
  quantity: string;
  /** The quantity is the estimated guests, and follows them. */
  per_guest: boolean;
  unit_price: string;
  /** Negative for a discount. */
  total: string;
}

/** docs/32 §2.2. */
export interface PaymentTerms {
  /** 0–100. */
  deposit_percent: number;
  /** Days after acceptance, 0–60. */
  deposit_due_days: number;
  /** 0–12. */
  instalments: number;
  /** Days before the event's first day, 0–365. */
  balance_due_days_before: number;
}

export const PAYMENT_TERMS_DEFAULTS: PaymentTerms = { deposit_percent: 30, deposit_due_days: 7, instalments: 0, balance_due_days_before: 30 };

export interface ScheduleLine {
  description: string;
  amount: string;
  due_on: string;
}

/** The evidence of an acceptance (docs/32 §1.2): append-only. */
export interface ProposalAcceptance {
  signer_name: string;
  via: 'portal' | 'staff';
  accepted_at: string | null;
  note: string | null;
  ip: string | null;
  user_agent: string | null;
  document_sha256: string | null;
  platform_account_id: string | null;
  /** The contact's e-mail, for an acceptance in the portal (the token carries none). */
  account_email: string | null;
  /** Who recorded it, for an acceptance recorded by staff. */
  recorded_by: { id: string; name: string | null } | null;
}

/** A stored PDF of the proposal. */
export interface ProposalFile {
  name: string;
  size: number | null;
  sha256: string | null;
}

/** The detail's contact: who a send reaches, and how (docs/32 §4.1). */
export interface ProposalContact {
  id: string;
  name: string | null;
  email: string | null;
  /** A platform account: the e-mail carries the portal link; without one, an invitation. */
  has_account: boolean;
  is_client: boolean;
}

export interface ProposalCan {
  edit: boolean;
  send: boolean;
  withdraw: boolean;
  record_acceptance: boolean;
  new_version: boolean;
}

/** A row of the lists (Management > Proposals, a deal's card). */
export interface ProposalRow {
  id: string;
  deal_id: string | null;
  number: string;
  version: number;
  title: string | null;
  state: ProposalState;
  total: string;
  currency: string;
  valid_until: string | null;
  sent_at: string | null;
  accepted_at: string | null;
  deal: { id: string; title: string | null } | null;
  contact: { id: string; name: string | null } | null;
}

export interface Proposal extends Omit<ProposalRow, 'contact'> {
  contact: ProposalContact | null;
  locale: string | null;
  resource_id: string | null;
  resource: { id: string; name: string | null } | null;
  starts_on: string | null;
  ends_on: string | null;
  /** The hold or booking the send placed or reused; `state` is the effective one. */
  booking: { id: string; state: string; hold_expires_at: string | null } | null;
  guests_estimate: number | null;
  subtotal: string;
  discount_total: string;
  tax_rate: string | null;
  tax_total: string;
  payment_terms: PaymentTerms;
  terms: string;
  pdf_sha256: string | null;
  declined_at: string | null;
  decline_reason: string | null;
  withdrawn_at: string | null;
  lines: ProposalLine[];
  /** The server's schedule, when it sends one. */
  schedule: ScheduleLine[] | null;
  acceptance: ProposalAcceptance | null;
  files: { pdf: ProposalFile | null; signed_pdf: ProposalFile | null };
  created_by: { id: string; name: string | null } | null;
  /** The reminders sent about it (root docs/33 §7), newest first. */
  reminders?: ReminderSent[];
  can: ProposalCan;
}

/** What PATCH takes: the header, the money and the whole list of lines. */
export interface ProposalDraft {
  title: string;
  valid_until: string | null;
  resource_id: string | null;
  starts_on: string | null;
  ends_on: string | null;
  guests_estimate: number | null;
  tax_rate: string | null;
  payment_terms: PaymentTerms;
  terms: string;
  lines: ProposalLine[];
}

export interface ProposalListQuery {
  state?: ProposalState | null;
  q?: string;
  page?: number;
  per_page?: number;
}

/** Settings > Proposals (GET / PUT /proposal-settings). */
export interface ProposalSettings {
  number_prefix: string;
  default_validity_days: number;
  default_payment_terms: PaymentTerms;
  default_terms: Translations;
}

export const PROPOSAL_LIMITS = { title: 160, description: 300, signer: 160, note: 500, prefix: 10 } as const;
