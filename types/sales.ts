/**
 * The sales dashboard (root docs/34). Every number comes from the server;
 * the panel adds nothing up. Money is a list of per-currency totals, the
 * tenant's own currency first, and a rate with nothing to divide is null.
 */
export interface MoneyTotal {
  currency: string;
  value: string;
}

export type SalesScope = 'all' | 'own' | 'person';

export interface SalesSourceRow {
  /** The source or option key; null is "Not set". */
  key: string | null;
  /** An option's label for a field; null for a built-in source, which the panel translates. */
  label: string | null;
  inquiries: number;
  won: number;
  lost: number;
  win_rate: number | null;
  won_totals: MoneyTotal[];
}

export interface SalesFunnelStage {
  id: string;
  name: string;
  outcome: 'open' | 'won';
  reached: number;
  from_previous: number | null;
  from_first: number | null;
  /** Open deals in the stage now; null for a won stage. */
  now: number | null;
  now_totals: MoneyTotal[] | null;
}

export interface SalesFunnel {
  stages: SalesFunnelStage[];
  lost: {
    count: number;
    by_stage: { stage_id: string | null; name: string | null; count: number }[];
    reasons: { reason: string; count: number }[];
  };
}

export interface SalesMonth {
  /** YYYY-MM, in the tenant's zone. */
  month: string;
  inquiries: number;
  won: number;
  won_totals: MoneyTotal[];
}

export interface SalesOccupancy {
  months: string[];
  spaces: { id: string; name: string; cells: { confirmed: number; held: number }[] }[];
}

export interface SalesDashboard {
  period: { from: string; to: string; zone: string };
  currency: string;
  scope: SalesScope;
  pipeline: { id: string; name: string } | null;
  headline: {
    inquiries: number;
    won: { count: number; totals: MoneyTotal[] };
    lost: number;
    win_rate: number | null;
    open: { count: number; totals: MoneyTotal[] };
    median_days_to_win: number | null;
  };
  sources: {
    group_by: string;
    options: { key: string; label: string | null }[];
    rows: SalesSourceRow[];
  };
  funnel: SalesFunnel | null;
  months: SalesMonth[];
  occupancy: SalesOccupancy | null;
  /** The people a `deal-read-all` reader may narrow to; null for anyone else. */
  people: { id: string; name: string }[] | null;
}

export type SalesPeriodPreset = 'last12' | 'year' | 'last90' | 'custom';

/** What the screen asks for; it lives in the URL. */
export interface SalesQuery {
  period: SalesPeriodPreset;
  from: string | null;
  to: string | null;
  /** A pipeline id, `all`, or null for the default pipeline. */
  pipeline: string | null;
  person: string | null;
  group: string;
}
