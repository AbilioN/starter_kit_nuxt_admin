import { ApiError } from '~/infrastructure/http/ApiClient';

/**
 * The server's own words when it has them — a 409 from the CRM says what to
 * do next ("make another one the default first"), which is the whole reason
 * the refusal exists.
 */
export const crmErrorMessage = (e: unknown): string => {
  if (e instanceof ApiError) {
    const first = e.errors ? Object.values(e.errors)[0] : undefined;
    return (Array.isArray(first) ? first[0] : undefined) ?? e.message;
  }

  return e instanceof Error ? e.message : 'Something went wrong.';
};

/** A deal's value in its currency, or the tenant's when it names none. */
export const formatMoney = (value: string | number | null | undefined, currency: string | null | undefined, locale: string): string => {
  if (value === null || value === undefined || value === '') return '';

  const amount = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(amount)) return String(value);

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency || 'EUR',
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    // An unknown ISO code throws; the number is still worth showing.
    return `${amount.toLocaleString(locale)} ${currency ?? ''}`.trim();
  }
};

/** Whole days since a moment — "days in this stage". */
export const daysSince = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  return Math.max(0, Math.floor((Date.now() - then) / 86_400_000));
};

export const formatDateTime = (iso: string | null | undefined, locale: string): string => {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
};

export const formatDate = (iso: string | null | undefined, locale: string): string => {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(locale, { dateStyle: 'medium' });
};

/** `<input type="datetime-local">` speaks local time without a zone. */
export const toLocalInput = (date: Date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
