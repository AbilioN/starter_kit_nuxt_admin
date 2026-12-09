import { DataTransferService } from '~/services/DataTransferService';
import { IMPORT_WORKING_STATES } from '~/types/data-transfer';
import type { ImportDetail, ImportMapping, ImportOptions, ImportSummary, Pagination, TransferHost } from '~/types/data-transfer';

const POLL_MS = 1500;

/**
 * The import wizard's state: one import being worked on, and the shared
 * history.
 *
 * Nothing happens on call. The page calls `loadHistory()` from onMounted, and
 * polling starts only after an action that queued work, stopping by itself
 * when the import leaves a working state (and in `dispose()`, which the page
 * calls on unmount).
 */
export const useDataImports = () => {
  const service = new DataTransferService();

  const current = ref<ImportDetail | null>(null);
  const history = ref<ImportSummary[]>([]);
  const pagination = ref<Pagination | null>(null);
  const loadingHistory = ref(false);
  const busy = ref(false);
  const error = ref<string | null>(null);
  /** Laravel's 422 map from the last mapping check, keyed like `mapping.3`. */
  const fieldErrors = ref<Record<string, string[]>>({});

  let timer: ReturnType<typeof setTimeout> | null = null;

  const isWorking = computed(() => !!current.value && IMPORT_WORKING_STATES.includes(current.value.state));

  const stopPolling = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  const poll = () => {
    stopPolling();
    timer = setTimeout(async () => {
      if (!current.value) return;
      try {
        current.value = await service.getImport(current.value.id);
      } catch (e: any) {
        error.value = e?.message ?? 'Could not refresh the import.';
        return;
      }
      if (isWorking.value) {
        poll();
      } else {
        // The history row changed state too.
        await loadHistory(pagination.value?.current_page ?? 1);
      }
    }, POLL_MS);
  };

  const loadHistory = async (page = 1): Promise<void> => {
    loadingHistory.value = true;
    try {
      const result = await service.listImports(page);
      history.value = result.data;
      pagination.value = result.pagination;
    } catch (e: any) {
      error.value = e?.message ?? 'Could not load the import history.';
    } finally {
      loadingHistory.value = false;
    }
  };

  /** Runs one action; on success re-reads the import and polls if it queued work. */
  const act = async (action: () => Promise<unknown>, id?: string): Promise<boolean> => {
    busy.value = true;
    error.value = null;
    fieldErrors.value = {};
    try {
      const result: any = await action();
      current.value = await service.getImport(id ?? result?.id ?? current.value!.id);
      if (isWorking.value) poll();
      await loadHistory(pagination.value?.current_page ?? 1);
      return true;
    } catch (e: any) {
      error.value = e?.message ?? 'The request failed.';
      fieldErrors.value = e?.errors ?? {};
      return false;
    } finally {
      busy.value = false;
    }
  };

  const upload = (host: TransferHost, file: File) => act(() => service.upload(host, file));

  const open = async (id: string): Promise<void> => {
    stopPolling();
    await act(async () => ({ id }), id);
  };

  const dryRun = (mapping: ImportMapping, options: ImportOptions) =>
    act(() => service.dryRun(current.value!.id, mapping, options));

  const run = () => act(() => service.run(current.value!.id));

  /** From the wizard, or from a history row that is not the one open. */
  const undo = async (id: string): Promise<boolean> => {
    if (current.value?.id === id) return act(() => service.undo(id));

    busy.value = true;
    error.value = null;
    try {
      await service.undo(id);
      // Follow it in the wizard: the undo runs in the background.
      current.value = await service.getImport(id).catch(() => null);
      if (isWorking.value) poll();
      await loadHistory(pagination.value?.current_page ?? 1);
      return true;
    } catch (e: any) {
      error.value = e?.message ?? 'The request failed.';
      return false;
    } finally {
      busy.value = false;
    }
  };

  const reset = () => {
    stopPolling();
    current.value = null;
    error.value = null;
    fieldErrors.value = {};
  };

  return {
    current: readonly(current),
    history: readonly(history),
    pagination: readonly(pagination),
    loadingHistory: readonly(loadingHistory),
    busy: readonly(busy),
    error,
    fieldErrors: readonly(fieldErrors),
    isWorking,
    loadHistory,
    upload,
    open,
    dryRun,
    run,
    undo,
    reset,
    errorLines: (page = 1) => service.errorLines(current.value!.id, page),
    dispose: stopPolling,
  };
};
