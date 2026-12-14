import { PaymentRepository } from '~/infrastructure/repositories/PaymentRepository';
import type {
  Charge,
  ChargeAttempt,
  ChargeDraft,
  EventCharges,
  MarkPaidDraft,
  PaymentPlanDraft,
  PreviewLine,
} from '~/types/payments';
import { priceOrNull } from '~/services/MenuService';

const amount = (value: unknown): string => priceOrNull(value as string | number | null) ?? '0.00';

/** Who created a charge, whether the server sends a name or an admin object. */
const personOf = (value: unknown): string | null => {
  if (typeof value === 'string') return value || null;
  if (value && typeof value === 'object' && 'name' in value) return String((value as { name: unknown }).name ?? '') || null;
  return null;
};

const normaliseAttempt = (attempt: ChargeAttempt): ChargeAttempt => ({
  outcome: attempt.outcome === 'succeeded' ? 'succeeded' : 'declined',
  reference: attempt.reference ?? null,
  amount: attempt.amount == null ? null : amount(attempt.amount),
  by: attempt.by === 'client' ? 'client' : 'admin',
  actor_name: attempt.actor_name ?? null,
  created_at: attempt.created_at,
  provider: attempt.provider ?? 'simulated',
});

export const normaliseCharge = (charge: Charge): Charge => ({
  ...charge,
  description: charge.description ?? '',
  amount: amount(charge.amount),
  due_on: charge.due_on ? String(charge.due_on).slice(0, 10) : null,
  overdue: !!charge.overdue,
  paid_at: charge.paid_at ?? null,
  paid_via: charge.paid_via ?? null,
  reference: charge.reference ?? null,
  cancelled_at: charge.cancelled_at ?? null,
  created_by: personOf(charge.created_by),
  attempts: (charge.attempts ?? []).map(normaliseAttempt),
  reminders: charge.reminders ?? [],
});

const normalise = (view: EventCharges): EventCharges => ({
  simulated: view.simulated !== false,
  currency: view.currency ?? 'EUR',
  can: view.can ? { create: !!view.can.create, edit: !!view.can.edit, settle: !!view.can.settle } : null,
  charges: (view.charges ?? []).map(normaliseCharge),
  totals: {
    total: amount(view.totals?.total),
    paid: amount(view.totals?.paid),
    outstanding: amount(view.totals?.outstanding),
    overdue: amount(view.totals?.overdue),
  },
  suggested_total: {
    menu_estimate: amount(view.suggested_total?.menu_estimate),
    extras_total: amount(view.suggested_total?.extras_total),
    sum: amount(view.suggested_total?.sum),
  },
});

const blankToNull = (value: string | null | undefined): string | null => {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? null : trimmed;
};

/** An event's charges (root docs/31 §4.5). */
export class PaymentService {
  private repository = new PaymentRepository();

  async list(eventId: string): Promise<EventCharges> {
    return normalise((await this.repository.list(eventId)).data);
  }

  static clean(draft: ChargeDraft): ChargeDraft {
    return {
      description: draft.description.trim(),
      amount: priceOrNull(draft.amount) ?? '',
      due_on: blankToNull(draft.due_on),
    };
  }

  async create(eventId: string, draft: ChargeDraft): Promise<Charge> {
    return normaliseCharge((await this.repository.create(eventId, PaymentService.clean(draft))).data);
  }

  async update(chargeId: string, draft: ChargeDraft): Promise<Charge> {
    return normaliseCharge((await this.repository.update(chargeId, PaymentService.clean(draft))).data);
  }

  async markPaid(chargeId: string, draft: MarkPaidDraft): Promise<Charge> {
    const body: MarkPaidDraft = {};
    const reference = blankToNull(draft.reference);
    const paidAt = blankToNull(draft.paid_at);
    if (reference) body.reference = reference;
    if (paidAt) body.paid_at = paidAt;
    return normaliseCharge((await this.repository.markPaid(chargeId, body)).data);
  }

  async markUnpaid(chargeId: string): Promise<Charge> {
    return normaliseCharge((await this.repository.markUnpaid(chargeId)).data);
  }

  async cancel(chargeId: string): Promise<Charge> {
    return normaliseCharge((await this.repository.cancel(chargeId)).data);
  }

  private static planBody(draft: PaymentPlanDraft): PaymentPlanDraft {
    return {
      total: priceOrNull(draft.total) ?? '',
      deposit_percent: Number(draft.deposit_percent),
      deposit_due_on: draft.deposit_due_on,
      instalments: Math.floor(Number(draft.instalments)),
      balance_due_on: draft.balance_due_on,
    };
  }

  async plan(eventId: string, draft: PaymentPlanDraft): Promise<void> {
    await this.repository.plan(eventId, PaymentService.planBody(draft));
  }

  /** The lines the server would create, in the tenant's default language; writes nothing. */
  async previewPlan(eventId: string, draft: PaymentPlanDraft): Promise<PreviewLine[]> {
    const data = (await this.repository.previewPlan(eventId, PaymentService.planBody(draft))).data;
    return (data?.lines ?? []).map(line => ({
      description: line.description ?? '',
      amount: amount(line.amount),
      due_on: String(line.due_on ?? '').slice(0, 10),
    }));
  }

  async reorder(eventId: string, ids: string[]): Promise<void> {
    await this.repository.reorder(eventId, ids);
  }
}
