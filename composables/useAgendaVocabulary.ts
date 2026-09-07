import { ApiError } from '~/infrastructure/http/ApiClient';
import { AgendaVocabularyService } from '~/services/AgendaVocabularyService';
import type { AgendaStatusRow, AgendaTypeRow } from '~/types/agenda-vocabulary';

/**
 * The agenda's own words.
 *
 * Never fetches at call time — an explicit `load()` from `onMounted`, the rule
 * written into useAuth and usePermissions after a composable mutating state on
 * the render path froze the panel with "Maximum recursive updates exceeded".
 */
export const useAgendaVocabulary = () => {
  const service = new AgendaVocabularyService();

  const types = useState<AgendaTypeRow[]>('agenda-vocab-types', () => []);
  const statuses = useState<AgendaStatusRow[]>('agenda-vocab-statuses', () => []);
  const loading = useState<boolean>('agenda-vocab-loading', () => false);
  const saving = useState<boolean>('agenda-vocab-saving', () => false);
  const error = useState<string | null>('agenda-vocab-error', () => null);
  const loaded = useState<boolean>('agenda-vocab-loaded', () => false);

  const load = async (force = false): Promise<void> => {
    if (loaded.value && !force) return;

    loading.value = true;
    error.value = null;

    try {
      const data = await service.get();
      types.value = data.types;
      statuses.value = data.statuses;
      loaded.value = true;
    } catch (e) {
      error.value = messageFor(e);
    } finally {
      loading.value = false;
    }
  };

  /** Returns false when the save failed, so a dialog can stay open with what was typed. */
  const save = async (
    kind: 'type' | 'status',
    payload: Partial<AgendaTypeRow & AgendaStatusRow>,
    id?: string,
  ): Promise<boolean> => {
    saving.value = true;
    error.value = null;

    try {
      if (kind === 'type') await service.saveType(payload, id);
      else await service.saveStatus(payload, id);

      await load(true);
      return true;
    } catch (e) {
      error.value = messageFor(e);
      return false;
    } finally {
      saving.value = false;
    }
  };

  /**
   * Returns how many appointments keep the retired row, or null on failure.
   *
   * The number matters: "hidden, and 42 appointments keep it" is a different
   * sentence from "deleted", and the screen should be able to say the true one.
   */
  const retire = async (kind: 'type' | 'status', id: string): Promise<number | null> => {
    error.value = null;

    try {
      const keeping = await service.retire(kind, id);
      await load(true);
      return keeping;
    } catch (e) {
      error.value = messageFor(e);
      return null;
    }
  };

  /**
   * The server's own words when it has them — a 409 here says "this is the
   * last active one", which is the whole reason the refusal exists.
   */
  const messageFor = (e: unknown): string => {
    if (e instanceof ApiError) {
      const first = e.errors ? Object.values(e.errors)[0] : undefined;
      return (Array.isArray(first) ? first[0] : undefined) ?? e.message;
    }

    return e instanceof Error ? e.message : 'Something went wrong.';
  };

  return { types, statuses, loading, saving, error, load, save, retire };
};
