import { EventService } from '~/services/EventService';
import { crmErrorMessage } from '~/utils/crm';
import type { EventDetail, EventDraft, EventFilters, EventRow } from '~/types/events';

/**
 * The events calendar (root docs/28 §14): every booking in a range, masked
 * where the reader may not see it — never hidden, since its date is taken
 * all the same — and the form that books a new one.
 *
 * Explicit `load()`: nothing is fetched at call time.
 */
export const useEvents = () => {
  const service = new EventService();

  const rows = ref<EventRow[]>([]);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);

  const load = async (filters: EventFilters): Promise<void> => {
    loading.value = true;
    error.value = null;
    try {
      rows.value = await service.list(filters);
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  /** Books a date; null when the server refused, with its reason in `error` (a taken date names its dates). */
  const create = async (draft: EventDraft): Promise<EventDetail | null> => {
    saving.value = true;
    error.value = null;
    try {
      return await service.create(draft);
    } catch (e) {
      error.value = crmErrorMessage(e);
      return null;
    } finally {
      saving.value = false;
    }
  };

  return { rows, loading, saving, error, load, create };
};
