import { DataTransferService } from '~/services/DataTransferService';
import type { ExportColumn, ExportRecord, ExportRequest, TransferHost } from '~/types/data-transfer';

const POLL_MS = 1500;

/**
 * The reader's own exports. Loading is explicit (`load()` from onMounted);
 * polling runs only while one of them is still being built, and `dispose()`
 * stops it on unmount.
 */
export const useDataExports = () => {
  const service = new DataTransferService();

  const exports = ref<ExportRecord[]>([]);
  const columns = ref<ExportColumn[]>([]);
  const loading = ref(false);
  const submitting = ref(false);
  const error = ref<string | null>(null);
  const fieldErrors = ref<Record<string, string[]>>({});

  let timer: ReturnType<typeof setTimeout> | null = null;

  const building = computed(() => exports.value.some(e => e.state === 'queued' || e.state === 'building'));

  const stopPolling = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  const pollWhileBuilding = () => {
    stopPolling();
    if (!building.value) return;
    timer = setTimeout(async () => {
      await load(true);
      pollWhileBuilding();
    }, POLL_MS);
  };

  const load = async (quiet = false): Promise<void> => {
    if (!quiet) loading.value = true;
    try {
      exports.value = await service.listExports();
    } catch (e: any) {
      error.value = e?.message ?? 'Could not load your exports.';
    } finally {
      loading.value = false;
    }
  };

  const loadColumns = async (host: TransferHost): Promise<void> => {
    columns.value = [];
    try {
      columns.value = await service.exportColumns(host);
    } catch (e: any) {
      error.value = e?.message ?? 'Could not load the columns.';
    }
  };

  const request = async (payload: ExportRequest): Promise<boolean> => {
    submitting.value = true;
    error.value = null;
    fieldErrors.value = {};
    try {
      await service.requestExport(payload);
      await load(true);
      pollWhileBuilding();
      return true;
    } catch (e: any) {
      error.value = e?.message ?? 'The export could not be started.';
      fieldErrors.value = e?.errors ?? {};
      return false;
    } finally {
      submitting.value = false;
    }
  };

  const download = async (record: ExportRecord): Promise<void> => {
    error.value = null;
    try {
      await service.download(record);
      await load(true);
    } catch (e: any) {
      error.value = e?.message ?? 'The download failed.';
    }
  };

  return {
    exports: readonly(exports),
    columns: readonly(columns),
    loading: readonly(loading),
    submitting: readonly(submitting),
    error,
    fieldErrors: readonly(fieldErrors),
    load: async () => { await load(); pollWhileBuilding(); },
    loadColumns,
    request,
    download,
    dispose: stopPolling,
  };
};
