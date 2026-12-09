import { CrmService } from '~/services/CrmService';
import { crmErrorMessage } from '~/utils/crm';
import type { ContactDetail, ContactDraft, DealDetail, DealDraft } from '~/types/crm';

/**
 * One contact's page or one deal's page: the record, what hangs off it, and
 * the edits made from it. Explicit `load()`; nothing fetched at call time.
 */
export const useContactRecord = () => {
  const service = new CrmService();

  const detail = ref<ContactDetail | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  /** 403 from the server: someone else's contact. Shown as such, not as an error. */
  const forbidden = ref(false);

  const load = async (id: string): Promise<void> => {
    loading.value = true;
    error.value = null;
    forbidden.value = false;

    try {
      detail.value = await service.getContact(id);
    } catch (e) {
      if ((e as { status?: number }).status === 403) forbidden.value = true;
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  /** @returns the ignored custom keys, or null when the save was refused. */
  const update = async (id: string, draft: ContactDraft): Promise<string[] | null> => {
    saving.value = true;
    error.value = null;

    try {
      const ignored = await service.updateContact(id, draft);
      await load(id);
      return ignored;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return null;
    } finally {
      saving.value = false;
    }
  };

  const remove = async (id: string): Promise<boolean> => {
    saving.value = true;
    error.value = null;

    try {
      await service.deleteContact(id);
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return false;
    } finally {
      saving.value = false;
    }
  };

  const createDeal = async (draft: DealDraft): Promise<boolean> => {
    saving.value = true;
    error.value = null;

    try {
      await service.createDeal(draft);
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return false;
    } finally {
      saving.value = false;
    }
  };

  return { detail, loading, saving, error, forbidden, load, update, remove, createDeal };
};

export const useDealRecord = () => {
  const service = new CrmService();

  const detail = ref<DealDetail | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  const forbidden = ref(false);

  const load = async (id: string): Promise<void> => {
    loading.value = true;
    error.value = null;
    forbidden.value = false;

    try {
      detail.value = await service.getDeal(id);
    } catch (e) {
      if ((e as { status?: number }).status === 403) forbidden.value = true;
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const update = async (id: string, draft: DealDraft): Promise<string[] | null> => {
    saving.value = true;
    error.value = null;

    try {
      const ignored = await service.updateDeal(id, draft);
      await load(id);
      return ignored;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return null;
    } finally {
      saving.value = false;
    }
  };

  const move = async (id: string, stageId: string, lostReason?: string | null): Promise<boolean> => {
    saving.value = true;
    error.value = null;

    try {
      await service.moveDeal(id, stageId, lostReason);
      await load(id);
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return false;
    } finally {
      saving.value = false;
    }
  };

  const remove = async (id: string): Promise<boolean> => {
    saving.value = true;
    error.value = null;

    try {
      await service.deleteDeal(id);
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return false;
    } finally {
      saving.value = false;
    }
  };

  return { detail, loading, saving, error, forbidden, load, update, move, remove };
};
