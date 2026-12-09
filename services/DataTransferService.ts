import { DataTransferRepository } from '~/infrastructure/repositories/DataTransferRepository';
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

/**
 * The entities that can be imported and exported, and the permission each one
 * needs on top of `data-import` / `data-export`. The server checks the same
 * pairs; this only decides what the screen offers.
 */
export const TRANSFER_HOSTS: readonly { key: TransferHost; create: string; remove: string; read: string }[] = [
  { key: 'users', create: 'user-create', remove: 'user-delete', read: 'user-read' },
  { key: 'appointments', create: 'appointment-create', remove: 'appointment-delete', read: 'appointment-read' },
  { key: 'contacts', create: 'contact-create', remove: 'contact-delete', read: 'contact-read' },
];

export class DataTransferService {
  private repository = new DataTransferRepository();

  listImports(page = 1): Promise<{ data: ImportSummary[]; pagination: Pagination }> {
    return this.repository.listImports(page);
  }

  upload(host: TransferHost, file: File): Promise<ImportSummary> {
    return this.repository.upload(host, file);
  }

  getImport(id: string): Promise<ImportDetail> {
    return this.repository.getImport(id);
  }

  errorLines(id: string, page = 1): Promise<{ data: ImportLine[]; pagination: Pagination }> {
    return this.repository.lines(id, 'error', page);
  }

  /** Blank selections are left out: "not mapped" is the absence of a key. */
  dryRun(id: string, mapping: ImportMapping, options: ImportOptions): Promise<ImportSummary> {
    const cleanMapping = Object.fromEntries(Object.entries(mapping).filter(([, target]) => !!target));
    const defaults = Object.fromEntries(Object.entries(options.defaults ?? {}).filter(([, value]) => !!value));
    return this.repository.dryRun(id, cleanMapping, { ...options, defaults });
  }

  run(id: string): Promise<ImportSummary> {
    return this.repository.run(id);
  }

  undo(id: string): Promise<ImportSummary> {
    return this.repository.undo(id);
  }

  exportColumns(host: TransferHost): Promise<ExportColumn[]> {
    return this.repository.exportColumns(host);
  }

  listExports(): Promise<ExportRecord[]> {
    return this.repository.listExports();
  }

  getExport(id: string): Promise<ExportRecord> {
    return this.repository.getExport(id);
  }

  /** Empty filters are dropped, so "any" never reaches the server as "". */
  requestExport(payload: ExportRequest): Promise<ExportRecord> {
    const filters = Object.fromEntries(
      Object.entries(payload.filters).filter(([, v]) => v !== null && v !== '' && v !== undefined && !(Array.isArray(v) && v.length === 0)),
    );
    return this.repository.requestExport({ ...payload, filters });
  }

  /** Hands the browser the archive, named as the server named it. */
  async download(record: ExportRecord): Promise<void> {
    const { blob, filename } = await this.repository.download(record.id);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    // CORS hides Content-Disposition from the panel's origin unless exposed;
    // the record carries the same name.
    a.download = filename ?? record.file_name ?? 'export.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
