import { LeadFormService } from '~/services/LeadFormService';
import { ApiError } from '~/infrastructure/http/ApiClient';
import type { LeadForm, LeadFormDraft, LeadFormOptions } from '~/types/leadForms';
import { crmErrorMessage } from '~/utils/crm';

/** Settings > Lead forms: the list (root docs/35 §5). */
export const useLeadForms = () => {
  const service = new LeadFormService();
  const forms = ref<LeadForm[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);

  const load = async (): Promise<void> => {
    loading.value = true;
    error.value = null;
    try {
      forms.value = await service.list();
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const setActive = async (form: LeadForm, isActive: boolean): Promise<boolean> => {
    try {
      const saved = await service.setActive(form.id, isActive);
      forms.value = forms.value.map(f => (f.id === saved.id ? saved : f));
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return false;
    }
  };

  return { forms, loading, error, load, setActive };
};

/** One lead form: load, save, share, retire (root docs/35 §5). */
export const useLeadFormEditor = () => {
  const service = new LeadFormService();
  const form = ref<LeadForm | null>(null);
  const options = ref<LeadFormOptions | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const notFound = ref(false);
  const error = ref<string | null>(null);
  const fieldErrors = ref<Record<string, string[]>>({});

  const load = async (id: string | null): Promise<void> => {
    loading.value = true;
    error.value = null;
    notFound.value = false;
    try {
      const [opts, found] = await Promise.all([service.options(), id === null ? Promise.resolve(null) : service.find(id)]);
      options.value = opts;
      form.value = found;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) notFound.value = true;
      else error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const run = async (action: () => Promise<LeadForm | void>): Promise<boolean> => {
    saving.value = true;
    error.value = null;
    fieldErrors.value = {};
    try {
      const saved = await action();
      if (saved) form.value = saved;
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      if (e instanceof ApiError) fieldErrors.value = (e.errors ?? {}) as Record<string, string[]>;
      return false;
    } finally {
      saving.value = false;
    }
  };

  const save = (draft: LeadFormDraft) => run(() => service.save(form.value?.id ?? null, draft));
  const regenerateKey = () => run(() => service.regenerateKey(form.value!.id));
  const remove = () => run(() => service.remove(form.value!.id));

  return { form, options, loading, saving, notFound, error, fieldErrors, load, save, regenerateKey, remove };
};
