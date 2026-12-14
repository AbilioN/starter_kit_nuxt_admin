import { ReminderService } from '~/services/ReminderService';
import { ApiError } from '~/infrastructure/http/ApiClient';
import type { ReminderRules, ReminderSettings } from '~/types/reminders';
import { crmErrorMessage } from '~/utils/crm';

/** Settings > Reminders (root docs/33 §8). */
export const useReminderSettings = () => {
  const service = new ReminderService();
  const settings = ref<ReminderSettings | null>(null);
  const rules = ref<ReminderRules | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  const fieldErrors = ref<Record<string, string[]>>({});

  const load = async (): Promise<void> => {
    loading.value = true;
    error.value = null;
    try {
      const answer = await service.settings();
      settings.value = answer.settings;
      rules.value = answer.rules;
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const save = async (next: ReminderSettings): Promise<boolean> => {
    saving.value = true;
    error.value = null;
    fieldErrors.value = {};
    try {
      const answer = await service.saveSettings(next);
      settings.value = answer.settings;
      rules.value = answer.rules;
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      if (e instanceof ApiError) fieldErrors.value = (e.errors ?? {}) as Record<string, string[]>;
      return false;
    } finally {
      saving.value = false;
    }
  };

  return { settings, rules, loading, saving, error, fieldErrors, load, save };
};
