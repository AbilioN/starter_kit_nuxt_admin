import type { DealLead, PossibleDuplicate } from '~/types/leadForms';
import type { CustomFieldDescriptor, CustomFieldValue } from '~/types/custom-fields';
import type { PortalModuleSettings } from '~/types/menus';

/**
 * Contacts, deals, pipelines and the activity timeline
 * (root docs/27-contacts-deals-and-the-platform.md, Step 1).
 *
 * Every row may come back MASKED: a record assigned to someone else keeps
 * only the keys its host allows (id, stage, whose it is, dates) and every
 * other value is null — or [] for what was an array. Check `masked` before
 * drawing a name.
 */

export interface CrmPagination {
  total: number;
  per_page: number;
  current_page: number;
  last_page: number;
  from: number | null;
  to: number | null;
}

export type ContactSource = 'manual' | 'import' | 'platform' | 'api' | 'form';

export interface ContactRow {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  organization: string | null;
  locale: string | null;
  source: ContactSource;
  assigned_admin_id: string | null;
  assigned_to: string | null;
  is_client: boolean | null;
  platform_linked: boolean | null;
  open_deals: number | null;
  last_activity_at: string | null;
  created_at: string | null;
  custom: CustomFieldValue[];
  masked: boolean;
  consent_given_at?: string | null;
  consent_source?: string | null;
  /** On the contact's own page only (root docs/29 §5.4). */
  portal?: ContactPortal;
  /** On the contact's own page only: same e-mail or phone, readable ones (root docs/35 §1.3). */
  possible_duplicates?: PossibleDuplicate[];
}

/**
 * Where a contact stands with the customer portal. `status` takes the first
 * that applies: ended, client, linked (a platform account, no access yet),
 * invited, none.
 */
export type PortalStatus = 'none' | 'invited' | 'linked' | 'client' | 'ended';

export interface ContactPortal {
  status: PortalStatus;
  invited_at: string | null;
  linked: boolean;
  client: boolean;
  ended_at: string | null;
  /** A deal stands at a stage that opens the portal, and the contact has no access yet. Meaningful for none, invited and linked. */
  pending_match: boolean;
}

export type DealOutcome = 'open' | 'won' | 'lost';

export interface DealRow {
  id: string;
  title: string | null;
  value: string | null;
  currency: string | null;
  pipeline_id: string;
  stage_id: string;
  stage: { id: string; name: string; color: string | null } | null;
  outcome: DealOutcome;
  /** `[]` when masked. */
  contact: { id: string; name: string } | [] | null;
  assigned_admin_id: string | null;
  assigned_to: string | null;
  won_at: string | null;
  lost_at: string | null;
  lost_reason: string | null;
  stage_changed_at: string | null;
  created_at: string | null;
  custom: CustomFieldValue[];
  masked: boolean;
  pipeline?: { id: string; name: string };
  /** On the deal's own page only: the website form it came through (root docs/35 §4). */
  lead?: DealLead | null;
}

export interface PipelineStage {
  id: string;
  pipeline_id: string;
  name: string;
  color: string | null;
  position: number;
  outcome: DealOutcome;
  grants_portal: boolean;
  is_active: boolean;
  /** Present on the pipeline list only. */
  deal_count?: number;
}

export interface Pipeline {
  id: string;
  name: string;
  position: number;
  is_default: boolean;
  is_active: boolean;
  stages: PipelineStage[];
  /** What a client of this pipeline gets in the portal (docs/30 §3.2); null = the defaults. */
  portal_modules?: PortalModuleSettings | null;
  /** Where a deal moves when a proposal of it is accepted (docs/32 §4.4); null = it stays. */
  proposal_accepted_stage_id?: string | null;
  proposal_accepted_stage?: { id: string; name: string } | null;
}

export interface CrmLookups {
  pipelines: Pipeline[];
  assignees: { id: string; name: string }[];
  /** ISO 4217 — what a deal without its own currency is in. */
  currency: string;
}

export interface BoardColumn {
  stage: Pick<PipelineStage, 'id' | 'name' | 'color' | 'outcome' | 'grants_portal' | 'position'>;
  /** Every deal in the column, masked ones included. */
  count: number;
  /** Summed over the deals this reader may read, per currency (null = the tenant's). */
  totals: { currency: string | null; value: string }[];
  deals: DealRow[];
}

export interface DealBoard {
  pipeline: { id: string; name: string; is_active: boolean };
  columns: BoardColumn[];
  per_stage: number;
}

export type ActivityKind = 'call' | 'email' | 'meeting' | 'note' | 'message';
export const LOGGABLE_KINDS: readonly ActivityKind[] = ['call', 'email', 'meeting', 'note'];

export interface ActivityRow {
  id: string;
  contact_id: string;
  deal_id: string | null;
  deal_title: string | null;
  kind: ActivityKind;
  direction: 'in' | 'out' | null;
  occurred_at: string | null;
  duration_seconds: number | null;
  subject: string | null;
  body: string | null;
  outcome: string | null;
  admin_id: string | null;
  admin_name: string | null;
  via: string;
  can_edit: boolean;
  created_at: string | null;
}

/** One message of the customer conversation, as staff see it (root docs/36 §6). */
export interface ConversationMessage {
  id: string;
  body: string;
  /** `in` from the person, `out` from staff. */
  direction: 'in' | 'out';
  /** The staff member's name on their messages; null on the person's. */
  author_name: string | null;
  admin_id: string | null;
  deal_id: string | null;
  /** Null when the reader may not read that deal. */
  deal_title: string | null;
  via: string;
  sent_at: string | null;
  /** When the other side read it. */
  read_at: string | null;
}

export type ReplyBlocked = 'no_account' | 'ended' | 'forbidden';

export interface ConversationPage {
  messages: ConversationMessage[];
  has_more: boolean;
  /** Messages from the person nobody on the staff has read. */
  unread: number;
  can_reply: boolean;
  reply_blocked: ReplyBlocked | null;
  /** `deal` when the reader came through a deal and may not read the contact. */
  scope: 'contact' | 'deal';
  contact: { id: string; name: string | null };
}

/** Where a conversation is opened from: a contact's page or a deal's. */
export type ConversationOn = { contact_id: string } | { deal_id: string };

export interface ActivityDraft {
  kind: ActivityKind;
  direction?: 'in' | 'out' | null;
  occurred_at?: string | null;
  duration_seconds?: number | null;
  subject?: string | null;
  body?: string | null;
  outcome?: string | null;
}

export interface ContactAppointment {
  id: string;
  title: string | null;
  starts_at: string | null;
  ends_at: string | null;
  all_day: boolean | null;
  type: string | null;
  status: string | null;
  masked: boolean;
}

export interface ContactDetail {
  contact: ContactRow;
  deals: DealRow[];
  appointments: ContactAppointment[];
  customFields: CustomFieldDescriptor[];
  custom: CustomFieldValue[];
}

export interface DealDetail {
  deal: DealRow;
  history: { from_label: string | null; to_label: string; changed_by_admin_id: string | null; created_at: string }[];
  customFields: CustomFieldDescriptor[];
  custom: CustomFieldValue[];
}

export interface ContactDraft {
  name?: string;
  email?: string | null;
  phone?: string | null;
  organization?: string | null;
  locale?: string | null;
  assigned_admin_id?: string | null;
  consent_given_at?: string | null;
  consent_source?: string | null;
  custom?: Record<string, unknown>;
}

export interface DealDraft {
  contact_id?: string;
  title?: string;
  pipeline_id?: string | null;
  stage_id?: string | null;
  value?: string | number | null;
  currency?: string | null;
  assigned_admin_id?: string | null;
  lost_reason?: string | null;
  custom?: Record<string, unknown>;
}

/** `me` is whoever asks; `none` is the unassigned. */
export type AssignedFilter = '' | 'me' | 'none' | string;

export interface ContactListQuery {
  page: number;
  per_page: number;
  q: string;
  sort: 'name' | 'created_at' | 'updated_at';
  direction: 'asc' | 'desc';
  assigned: AssignedFilter;
  source: ContactSource | '';
  is_client: '' | '1' | '0';
}

export interface DealListQuery {
  page: number;
  per_page: number;
  q: string;
  sort: 'created_at' | 'updated_at' | 'title' | 'value' | 'stage_changed_at';
  direction: 'asc' | 'desc';
  assigned: AssignedFilter;
  pipeline_id: string;
  outcome: DealOutcome | '';
}
