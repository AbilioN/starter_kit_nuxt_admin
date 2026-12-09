import { ApiClient } from '../http/ApiClient';
import type {
  ExportColumn,
  ExportRecord,
  ExportRequest,
  ImportDetail,
  ImportLine,
  ImportMapping,
  ImportOptions,
  ImportSummary,
  Pagination,
  TransferHost,
} from '~/types/data-transfer';

type Envelope<T> = { success: boolean; data: T };
type Paged<T> = { success: boolean; data: T[]; pagination: Pagination };

/** Import wizard and exports (CRM roadmap Phase 3). */
export class DataTransferRepository {
  private apiClient = new ApiClient();

  // ── Imports ────────────────────────────────────────────────────────────────

  async listImports(page = 1, perPage = 20): Promise<Paged<ImportSummary>> {
    return this.apiClient.get<Paged<ImportSummary>>(`/imports?page=${page}&per_page=${perPage}`);
  }

  async upload(host: TransferHost, file: File): Promise<ImportSummary> {
    const form = new FormData();
    form.append('host', host);
    form.append('file', file);
    // A 20 MB spreadsheet on a slow line takes longer than the default 10s.
    return (await this.apiClient.postForm<Envelope<ImportSummary>>('/imports', form, { timeout: 120_000 })).data;
  }

  async getImport(id: string): Promise<ImportDetail> {
    return (await this.apiClient.get<Envelope<ImportDetail>>(`/imports/${id}`)).data;
  }

  async lines(id: string, status: string, page = 1): Promise<Paged<ImportLine>> {
    return this.apiClient.get<Paged<ImportLine>>(`/imports/${id}/lines?status=${status}&page=${page}`);
  }

  async dryRun(id: string, mapping: ImportMapping, options: ImportOptions): Promise<ImportSummary> {
    return (await this.apiClient.post<Envelope<ImportSummary>>(`/imports/${id}/dry-run`, { mapping, options })).data;
  }

  async run(id: string): Promise<ImportSummary> {
    return (await this.apiClient.post<Envelope<ImportSummary>>(`/imports/${id}/run`)).data;
  }

  async undo(id: string): Promise<ImportSummary> {
    return (await this.apiClient.post<Envelope<ImportSummary>>(`/imports/${id}/undo`)).data;
  }

  // ── Exports ────────────────────────────────────────────────────────────────

  async exportColumns(host: TransferHost): Promise<ExportColumn[]> {
    return (await this.apiClient.get<Envelope<{ host: string; columns: ExportColumn[] }>>(`/exports/columns?host=${host}`)).data.columns;
  }

  async listExports(): Promise<ExportRecord[]> {
    return (await this.apiClient.get<Envelope<ExportRecord[]>>('/exports')).data;
  }

  async getExport(id: string): Promise<ExportRecord> {
    return (await this.apiClient.get<Envelope<ExportRecord>>(`/exports/${id}`)).data;
  }

  async requestExport(payload: ExportRequest): Promise<ExportRecord> {
    return (await this.apiClient.post<Envelope<ExportRecord>>('/exports', payload)).data;
  }

  async download(id: string): Promise<{ blob: Blob; filename: string | null }> {
    return this.apiClient.getBlob(`/exports/${id}/download`, { timeout: 120_000 });
  }
}
