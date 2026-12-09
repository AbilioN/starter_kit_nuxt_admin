/**
 * Import and export (CRM roadmap Phase 3). Shapes mirror the backend's
 * DescribeImportUseCase and DataExportController::present().
 */

export type TransferHost = 'users' | 'appointments' | 'contacts';

export type ImportState =
  | 'analysing'
  | 'mapping'
  | 'validating'
  | 'validated'
  | 'importing'
  | 'completed'
  | 'undoing'
  | 'undone'
  | 'failed'
  | 'expired';

/** States in which a queued job is still working: the screen polls while in one. */
export const IMPORT_WORKING_STATES: readonly ImportState[] = ['analysing', 'validating', 'importing', 'undoing'];

export interface PersonRef {
  id: string;
  name: string;
}

export interface ImportSummary {
  id: string;
  host: TransferHost;
  state: ImportState;
  original_name: string;
  format: 'csv' | 'xlsx';
  total_rows: number;
  processed_rows: number;
  valid_count: number;
  error_count: number;
  created_count: number;
  /** Already in the reader's language, e.g. the file would go past the plan's limit. */
  warnings: string[];
  undo_summary: { removed: number; kept: number; gone: number } | null;
  error_message: string | null;
  created_by: PersonRef | null;
  undone_by: PersonRef | null;
  via_support_session: boolean;
  created_at: string | null;
  validated_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  undone_at: string | null;
}

export interface ImportTarget {
  key: string;
  label: string;
  type: string;
  required: boolean;
  /** A value can be chosen once for every row, instead of mapping a column. */
  defaultable: boolean;
  custom: boolean;
}

export interface ImportChoice {
  id: string;
  label: string;
}

export type DateOrder = 'dmy' | 'mdy' | 'ymd';
export type DecimalSeparator = 'comma' | 'dot';

export interface ImportOptions {
  date_order: DateOrder;
  decimal: DecimalSeparator;
  defaults: Record<string, string>;
}

/** Column index (as a string) -> target key. */
export type ImportMapping = Record<string, string>;

export interface ImportLineErrors {
  line: number;
  errors: string[];
}

export interface ImportDetail extends ImportSummary {
  columns: string[];
  sample: { line: number; cells: (string | number | boolean | null)[] }[];
  targets: ImportTarget[];
  default_choices: Record<string, ImportChoice[]>;
  mapping: ImportMapping;
  mapping_is_suggestion: boolean;
  options: ImportOptions;
  errors_preview: ImportLineErrors[];
}

export interface ImportLine {
  line: number;
  status: string;
  record_id: string | null;
  errors: string[] | null;
}

export interface Pagination {
  total: number;
  per_page: number;
  current_page: number;
  last_page: number;
  from: number | null;
  to: number | null;
}

export type ExportState = 'queued' | 'building' | 'ready' | 'failed' | 'expired';

export interface ExportColumn {
  key: string;
  label: string;
  custom: boolean;
  type: string | null;
}

export interface ExportRecord {
  id: string;
  host: TransferHost;
  state: ExportState;
  format: 'xlsx' | 'csv';
  columns: string[];
  filters: Record<string, unknown>;
  file_name: string | null;
  row_count: number;
  /** Rows the filters matched that the requester may not read, left out. */
  withheld_count: number;
  progress: { done: number; total: number } | null;
  size_bytes: number | null;
  sha256: string | null;
  error_message: string | null;
  expires_at: string | null;
  download_count: number;
  last_downloaded_at: string | null;
  created_at: string | null;
}

export interface ExportRequest {
  host: TransferHost;
  columns: string[];
  format: 'xlsx' | 'csv';
  filters: Record<string, unknown>;
  password: string;
  password_confirmation: string;
}
