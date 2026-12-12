import type { PaymentPlanDraft, PlanLine } from '~/types/payments';

/** A money string ("1234.5", "1234,50") in cents, or null when it is not one. */
export const centsOrNull = (value: string | number | null | undefined): number | null => {
  const raw = String(value ?? '').trim().replace(',', '.');
  if (raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};

export const centsToAmount = (cents: number): string => (cents / 100).toFixed(2);

const DAY = 86_400_000;

/** A YYYY-MM-DD date as a day count, so date arithmetic never meets a time zone. */
const dayOf = (date: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY : null;
};

const dateOf = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10);

/** Today, or `days` from it, as YYYY-MM-DD in the browser's calendar. */
export const isoDay = (days = 0, from: Date = new Date()): string => {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * The lines a payment plan would create (docs/31 §4.5), for the builder's
 * preview: the deposit (when its percentage is above 0), then the
 * instalments, then the balance. After the deposit the rest is split evenly
 * into `instalments + 1` parts, the last absorbing the rounding; instalment
 * dates are spread evenly between the deposit's and the balance's.
 *
 * The server builds the real lines and stays the authority: null here when
 * the plan cannot be computed yet (a missing total or date).
 */
export const planLines = (plan: PaymentPlanDraft): PlanLine[] | null => {
  const total = centsOrNull(plan.total);
  const depositDay = dayOf(plan.deposit_due_on);
  const balanceDay = dayOf(plan.balance_due_on);
  const percent = Number(plan.deposit_percent);
  const instalments = Math.floor(Number(plan.instalments));
  if (total === null || total <= 0 || depositDay === null || balanceDay === null) return null;
  if (!(percent >= 0 && percent <= 100) || !(instalments >= 0 && instalments <= 12)) return null;

  const lines: PlanLine[] = [];
  const deposit = percent > 0 ? Math.round((total * percent) / 100) : 0;
  if (percent > 0) lines.push({ kind: 'deposit', amount: centsToAmount(deposit), due_on: dateOf(depositDay) });

  const rest = total - deposit;
  const parts = instalments + 1;
  const part = Math.round(rest / parts);
  for (let k = 1; k <= instalments; k++) {
    const day = depositDay + Math.round(((balanceDay - depositDay) * k) / parts);
    lines.push({ kind: 'instalment', index: k, of: instalments, amount: centsToAmount(part), due_on: dateOf(day) });
  }
  lines.push({ kind: 'balance', amount: centsToAmount(rest - part * instalments), due_on: dateOf(balanceDay) });
  return lines;
};
