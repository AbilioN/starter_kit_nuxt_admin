import { ProposalRepository } from '~/infrastructure/repositories/ProposalRepository';
import { priceOrNull } from '~/services/MenuService';
import {
  PAYMENT_TERMS_DEFAULTS,
  PROPOSAL_STATES,
  type PaymentTerms,
  type Proposal,
  type ProposalAcceptance,
  type ProposalContact,
  type ProposalFile,
  type ProposalDraft,
  type ProposalLine,
  type ProposalListQuery,
  type ProposalRow,
  type ProposalSettings,
  type ProposalState,
  type ScheduleLine,
} from '~/types/proposals';
import type { CrmPagination } from '~/types/crm';
import type { Translations } from '~/types/menus';

const amount = (value: unknown): string => priceOrNull(value as string | number | null) ?? '0.00';
const day = (value: unknown): string | null => (value ? String(value).slice(0, 10) : null);
const nameOf = (value: unknown): string | null => {
  if (typeof value === 'string') return value || null;
  if (value && typeof value === 'object' && 'name' in value) return String((value as { name: unknown }).name ?? '') || null;
  return null;
};
const idName = (value: unknown): { id: string; name: string | null } | null =>
  value && typeof value === 'object' && !Array.isArray(value) && 'id' in value
    ? { id: String((value as { id: unknown }).id), name: nameOf(value) ?? ((value as { title?: string }).title ?? null) }
    : null;

const stateOf = (value: unknown): ProposalState =>
  (PROPOSAL_STATES as string[]).includes(String(value)) ? (value as ProposalState) : 'draft';

const termsOf = (value: unknown): PaymentTerms => {
  const raw = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Partial<Record<keyof PaymentTerms, unknown>>;
  const num = (key: keyof PaymentTerms) => (raw[key] === undefined || raw[key] === null ? PAYMENT_TERMS_DEFAULTS[key] : Number(raw[key]));
  return {
    deposit_percent: num('deposit_percent'),
    deposit_due_days: num('deposit_due_days'),
    instalments: num('instalments'),
    balance_due_days_before: num('balance_due_days_before'),
  };
};

const translations = (map: unknown): Translations =>
  map && typeof map === 'object' && !Array.isArray(map)
    ? Object.fromEntries(Object.entries(map as Record<string, unknown>).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, v as string]))
    : {};

const normaliseLine = (line: ProposalLine): ProposalLine => ({
  ...(line.id ? { id: String(line.id) } : {}),
  position: line.position,
  kind: line.kind,
  ref: line.ref ?? null,
  description: line.description ?? '',
  quantity: line.quantity === null || line.quantity === undefined ? '1' : String(Number(line.quantity)),
  per_guest: !!line.per_guest,
  unit_price: amount(line.unit_price),
  total: amount(line.total),
});

const normaliseAcceptance = (value: unknown): ProposalAcceptance | null => {
  if (!value || typeof value !== 'object') return null;
  const a = value as Record<string, unknown>;
  return {
    signer_name: String(a.signer_name ?? ''),
    via: a.via === 'portal' ? 'portal' : 'staff',
    accepted_at: (a.accepted_at ?? a.created_at ?? null) as string | null,
    note: (a.note ?? null) as string | null,
    ip: (a.ip ?? null) as string | null,
    user_agent: (a.user_agent ?? null) as string | null,
    document_sha256: (a.document_sha256 ?? null) as string | null,
    platform_account_id: (a.platform_account_id ?? null) as string | null,
    account_email: (a.account_email ?? null) as string | null,
    recorded_by: idName(a.recorded_by),
  };
};

const fileOf = (value: unknown): ProposalFile | null => {
  if (!value || typeof value !== 'object') return null;
  const f = value as Record<string, unknown>;
  return { name: String(f.name ?? ''), size: f.size === null || f.size === undefined ? null : Number(f.size), sha256: (f.sha256 ?? null) as string | null };
};

const contactOf = (value: unknown): ProposalContact | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const c = value as Record<string, unknown>;
  return {
    id: String(c.id),
    name: (c.name ?? null) as string | null,
    email: (c.email ?? null) as string | null,
    has_account: !!c.has_account,
    is_client: !!c.is_client,
  };
};

export const normaliseRow = (row: ProposalRow): ProposalRow => ({
  ...row,
  id: String(row.id),
  deal_id: row.deal_id ?? (row.deal as { id?: string } | null)?.id ?? null,
  number: row.number ?? '',
  version: Number(row.version ?? 1),
  title: row.title ?? null,
  state: stateOf(row.state),
  total: amount(row.total),
  currency: row.currency ?? 'EUR',
  valid_until: day(row.valid_until),
  sent_at: row.sent_at ?? null,
  accepted_at: row.accepted_at ?? null,
  deal: row.deal ? { id: String(row.deal.id), title: row.deal.title ?? null } : null,
  contact: idName(row.contact),
});

const normalise = (p: Proposal): Proposal => {
  const files = (p.files ?? {}) as unknown as Record<string, unknown>;
  const can = (p.can ?? {}) as unknown as Partial<Record<string, unknown>>;
  const booking = p.booking as Record<string, unknown> | null | undefined;
  return {
    ...p,
    ...normaliseRow(p as unknown as ProposalRow),
    contact: contactOf(p.contact),
    locale: p.locale ?? null,
    resource_id: p.resource_id ?? (p.resource as { id?: string } | null)?.id ?? null,
    resource: idName(p.resource),
    starts_on: day(p.starts_on),
    ends_on: day(p.ends_on),
    booking: booking && booking.id
      ? { id: String(booking.id), state: String(booking.state ?? 'held'), hold_expires_at: (booking.hold_expires_at ?? null) as string | null }
      : null,
    guests_estimate: p.guests_estimate === null || p.guests_estimate === undefined ? null : Number(p.guests_estimate),
    subtotal: amount(p.subtotal),
    discount_total: amount(p.discount_total),
    tax_rate: p.tax_rate === null || p.tax_rate === undefined ? null : String(Number(p.tax_rate)),
    tax_total: amount(p.tax_total),
    payment_terms: termsOf(p.payment_terms),
    terms: p.terms ?? '',
    pdf_sha256: p.pdf_sha256 ?? null,
    declined_at: p.declined_at ?? null,
    decline_reason: p.decline_reason ?? null,
    withdrawn_at: p.withdrawn_at ?? null,
    lines: (p.lines ?? []).map(normaliseLine).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    schedule: Array.isArray(p.schedule)
      ? (p.schedule as ScheduleLine[]).map(s => ({ description: s.description ?? '', amount: amount(s.amount), due_on: day(s.due_on) ?? '' }))
      : null,
    acceptance: normaliseAcceptance(p.acceptance),
    files: { pdf: fileOf(files.pdf), signed_pdf: fileOf(files.signed_pdf) },
    created_by: idName(p.created_by),
    reminders: p.reminders ?? [],
    can: {
      edit: !!can.edit,
      send: !!can.send,
      withdraw: !!can.withdraw,
      record_acceptance: !!can.record_acceptance,
      new_version: !!can.new_version,
    },
  };
};

const blankToNull = (value: string | null | undefined): string | null => {
  const trimmed = String(value ?? '').trim();
  return trimmed === '' ? null : trimmed;
};

/** Proposals and contracts (root docs/32 §5.3). */
export class ProposalService {
  private repository = new ProposalRepository();

  async list(query: ProposalListQuery): Promise<{ rows: ProposalRow[]; pagination: CrmPagination | null }> {
    const response = await this.repository.list(query);
    return { rows: (response.data ?? []).map(normaliseRow), pagination: response.pagination ?? response.meta ?? null };
  }

  async ofDeal(dealId: string): Promise<ProposalRow[]> {
    return ((await this.repository.ofDeal(dealId)).data ?? []).map(normaliseRow);
  }

  async create(dealId: string, body: Parameters<ProposalRepository['create']>[1] = {}): Promise<Proposal> {
    return normalise((await this.repository.create(dealId, body)).data);
  }

  async get(id: string): Promise<Proposal> {
    return normalise((await this.repository.get(id)).data);
  }

  /** What the editor holds, as the server stores it. */
  static draftOf(p: Proposal): ProposalDraft {
    return {
      title: p.title ?? '',
      valid_until: p.valid_until,
      resource_id: p.resource_id,
      starts_on: p.starts_on,
      ends_on: p.ends_on,
      guests_estimate: p.guests_estimate,
      tax_rate: p.tax_rate,
      payment_terms: { ...p.payment_terms },
      terms: p.terms,
      lines: p.lines.map(line => ({ ...line })),
    };
  }

  static clean(draft: ProposalDraft): ProposalDraft {
    const guests = draft.guests_estimate === null || String(draft.guests_estimate).trim() === '' ? null : Math.max(0, Math.round(Number(draft.guests_estimate)));
    return {
      title: draft.title.trim(),
      valid_until: blankToNull(draft.valid_until),
      resource_id: draft.resource_id || null,
      starts_on: blankToNull(draft.starts_on),
      ends_on: blankToNull(draft.ends_on) ?? blankToNull(draft.starts_on),
      guests_estimate: guests,
      tax_rate: draft.tax_rate === null || String(draft.tax_rate).trim() === '' ? null : String(Number(String(draft.tax_rate).replace(',', '.'))),
      payment_terms: {
        deposit_percent: Number(draft.payment_terms.deposit_percent) || 0,
        deposit_due_days: Math.round(Number(draft.payment_terms.deposit_due_days) || 0),
        instalments: Math.round(Number(draft.payment_terms.instalments) || 0),
        balance_due_days_before: Math.round(Number(draft.payment_terms.balance_due_days_before) || 0),
      },
      terms: draft.terms,
      lines: draft.lines.map((line, i) => ({
        ...(line.id ? { id: line.id } : {}),
        position: i,
        kind: line.kind,
        ref: line.ref ?? null,
        description: line.description.trim(),
        quantity: line.per_guest ? String(guests ?? 0) : String(Number(String(line.quantity).replace(',', '.')) || 0),
        per_guest: line.per_guest,
        unit_price: priceOrNull(line.unit_price) ?? '0.00',
        total: line.total,
      })),
    };
  }

  async update(id: string, draft: ProposalDraft): Promise<Proposal> {
    return normalise((await this.repository.update(id, ProposalService.clean(draft))).data);
  }

  async preview(id: string): Promise<Blob> {
    return (await this.repository.preview(id)).blob;
  }

  async send(id: string): Promise<Proposal> {
    return normalise((await this.repository.send(id)).data);
  }

  async newVersion(id: string): Promise<Proposal> {
    return normalise((await this.repository.newVersion(id)).data);
  }

  async withdraw(id: string): Promise<Proposal> {
    return normalise((await this.repository.withdraw(id)).data);
  }

  async recordAcceptance(id: string, signerName: string, note: string | null): Promise<Proposal> {
    const body: { signer_name: string; note?: string } = { signer_name: signerName.trim() };
    if (note?.trim()) body.note = note.trim();
    return normalise((await this.repository.recordAcceptance(id, body)).data);
  }

  async pdf(id: string, signed: boolean): Promise<Blob> {
    return (await this.repository.pdf(id, signed)).blob;
  }

  async settings(): Promise<ProposalSettings> {
    const s = (await this.repository.settings()).data;
    return {
      number_prefix: s?.number_prefix ?? 'P',
      default_validity_days: Number(s?.default_validity_days ?? 15),
      default_payment_terms: termsOf(s?.default_payment_terms),
      default_terms: translations(s?.default_terms),
    };
  }

  async saveSettings(settings: ProposalSettings): Promise<ProposalSettings> {
    await this.repository.saveSettings({
      number_prefix: settings.number_prefix.trim(),
      default_validity_days: Math.round(Number(settings.default_validity_days) || 0),
      default_payment_terms: {
        deposit_percent: Number(settings.default_payment_terms.deposit_percent) || 0,
        deposit_due_days: Math.round(Number(settings.default_payment_terms.deposit_due_days) || 0),
        instalments: Math.round(Number(settings.default_payment_terms.instalments) || 0),
        balance_due_days_before: Math.round(Number(settings.default_payment_terms.balance_due_days_before) || 0),
      },
      // Every language goes back, a switched-off one included; an empty text is left out.
      default_terms: Object.fromEntries(Object.entries(settings.default_terms).filter(([, text]) => (text ?? '').trim() !== '')),
    });
    return this.settings();
  }
}
