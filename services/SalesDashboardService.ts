import { SalesDashboardRepository } from '~/infrastructure/repositories/SalesDashboardRepository';
import type { MoneyTotal, SalesDashboard, SalesPeriodPreset, SalesQuery } from '~/types/sales';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * The dates a preset stands for, on this browser's calendar. The server
 * reads them in the tenant's zone; a day's difference at midnight across
 * zones is the price of presets a person recognises.
 */
export const presetRange = (preset: SalesPeriodPreset, today = new Date()): { from: string; to: string } | null => {
  switch (preset) {
    case 'year':
      return { from: `${today.getFullYear()}-01-01`, to: iso(today) };
    case 'last90':
      return { from: iso(new Date(today.getTime() - 89 * 86_400_000)), to: iso(today) };
    case 'last12':
      // The server's own default: the month eleven months back, to today.
      return null;
    default:
      return null;
  }
};

const money = (list: unknown): MoneyTotal[] =>
  Array.isArray(list) ? list.map(m => ({ currency: String(m.currency ?? ''), value: String(m.value ?? '0') })) : [];

const rate = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

const normalise = (d: SalesDashboard): SalesDashboard => ({
  ...d,
  headline: {
    ...d.headline,
    won: { count: Number(d.headline?.won?.count ?? 0), totals: money(d.headline?.won?.totals) },
    open: { count: Number(d.headline?.open?.count ?? 0), totals: money(d.headline?.open?.totals) },
    win_rate: rate(d.headline?.win_rate),
    median_days_to_win: d.headline?.median_days_to_win ?? null,
  },
  sources: {
    group_by: d.sources?.group_by ?? 'source',
    options: d.sources?.options ?? [{ key: 'source', label: null }],
    rows: (d.sources?.rows ?? []).map(r => ({ ...r, win_rate: rate(r.win_rate), won_totals: money(r.won_totals) })),
  },
  funnel: d.funnel
    ? {
        stages: d.funnel.stages.map(s => ({
          ...s,
          from_previous: rate(s.from_previous),
          from_first: rate(s.from_first),
          now_totals: s.now_totals === null ? null : money(s.now_totals),
        })),
        lost: d.funnel.lost,
      }
    : null,
  months: (d.months ?? []).map(m => ({ ...m, won_totals: money(m.won_totals) })),
  occupancy: d.occupancy ?? null,
  people: d.people ?? null,
});

export class SalesDashboardService {
  private repository = new SalesDashboardRepository();

  async load(query: SalesQuery): Promise<SalesDashboard> {
    const params: Record<string, string> = {};
    const range = query.period === 'custom' ? (query.from && query.to ? { from: query.from, to: query.to } : null) : presetRange(query.period);
    if (range) {
      params.from = range.from;
      params.to = range.to;
    }
    if (query.pipeline) params.pipeline_id = query.pipeline;
    if (query.person) params.assigned_admin_id = query.person;
    if (query.group && query.group !== 'source') params.group_by = query.group;

    return normalise((await this.repository.get(params)).data);
  }
}
