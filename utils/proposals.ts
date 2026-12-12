import type { PaymentTerms, ProposalLine, ProposalLineKind } from '~/types/proposals';
import type { PlanLine } from '~/types/payments';
import { centsOrNull, centsToAmount, isoDay, planLines } from '~/utils/payments';

/**
 * The proposal's arithmetic as the editor shows it before saving (root
 * docs/32 §2): each line is quantity × unit price, half up to the cent, a
 * discount counting negative; `subtotal` = the other lines, `discount_total`
 * = the discounts as a positive number, `tax_total` = (subtotal − discount) ×
 * rate / 100, `total` = subtotal − discount + tax. The server computes the
 * same on every save and stays the authority.
 */

/** A line's quantity: the estimated guests for a per-guest line. */
export const lineQuantity = (line: Pick<ProposalLine, 'quantity' | 'per_guest'>, guests: number | null): string =>
  line.per_guest ? String(guests ?? 0) : String(line.quantity ?? '');

export const lineTotalCents = (line: Pick<ProposalLine, 'kind' | 'quantity' | 'per_guest' | 'unit_price'>, guests: number | null): number => {
  const quantity = centsOrNull(lineQuantity(line, guests)) ?? 0;
  const price = centsOrNull(line.unit_price) ?? 0;
  const cents = Math.round(Math.abs(quantity * price) / 100);
  const sign = line.kind === 'discount' || quantity * price < 0 ? -1 : 1;
  return sign * cents;
};

export interface ProposalTotals {
  subtotal: string;
  discount_total: string;
  tax_total: string;
  total: string;
}

export const proposalTotals = (lines: ProposalLine[], guests: number | null, taxRate: string | null): ProposalTotals => {
  let subtotal = 0;
  let discount = 0;
  for (const line of lines) {
    const cents = lineTotalCents(line, guests);
    if (line.kind === 'discount') discount += Math.abs(cents);
    else subtotal += cents;
  }
  const rate = Number(String(taxRate ?? '').replace(',', '.')) || 0;
  const base = ((subtotal - discount) * rate) / 100;
  // Half away from zero, as the server rounds, should the discount exceed the subtotal.
  const tax = Math.sign(base) * Math.round(Math.abs(base));
  return {
    subtotal: centsToAmount(subtotal),
    discount_total: centsToAmount(discount),
    tax_total: centsToAmount(tax),
    total: centsToAmount(subtotal - discount + tax),
  };
};

/** `days` after (or, negative, before) a YYYY-MM-DD date. */
const shift = (date: string, days: number): string => isoDay(days, new Date(`${date}T12:00:00`));

/**
 * The payment schedule the client would be shown if they accepted today
 * (docs/32 §2.2): the plan builder's rule on the total, the deposit due
 * `deposit_due_days` from today, the balance `balance_due_days_before` the
 * event's first day — or, without a date, that many days after the deposit.
 */
export const proposalSchedule = (total: string, terms: PaymentTerms, startsOn: string | null): PlanLine[] | null => {
  const depositDue = isoDay(Math.max(0, Number(terms.deposit_due_days) || 0));
  const before = Math.max(0, Number(terms.balance_due_days_before) || 0);
  let balanceDue = startsOn ? shift(startsOn, -before) : shift(depositDue, before);
  if (balanceDue < depositDue) balanceDue = depositDue;
  return planLines({
    total,
    deposit_percent: Number(terms.deposit_percent) || 0,
    deposit_due_on: depositDue,
    instalments: Math.max(0, Math.floor(Number(terms.instalments) || 0)),
    balance_due_on: balanceDue,
  });
};

/** A new line of each kind, with what the editor knows. */
export const newLine = (kind: ProposalLineKind, from: Partial<ProposalLine> = {}): ProposalLine => ({
  kind,
  ref: null,
  description: '',
  quantity: '1',
  per_guest: false,
  unit_price: '',
  total: '0.00',
  ...from,
});

/** Same lines, same header: whether the editor has something to save. */
export const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The chip colour of a proposal's state, everywhere it shows. */
export const proposalStateColor = (state: string): string | undefined =>
  ({ draft: undefined, sent: 'info', accepted: 'success', declined: 'error', withdrawn: undefined, expired: 'warning' } as Record<string, string | undefined>)[state];
