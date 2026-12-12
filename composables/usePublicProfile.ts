import { PublicProfileService } from '~/services/PublicProfileService';
import type { PublicProfile, PublicProfileDraft } from '~/types/portal';
import { crmErrorMessage } from '~/utils/crm';

/** Settings > Public profile: load it, and save (which publishes) it. */
export const usePublicProfile = () => {
  const service = new PublicProfileService();

  const profile = ref<PublicProfile | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);

  const load = async (): Promise<void> => {
    loading.value = true;
    error.value = null;
    try {
      profile.value = await service.get();
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const save = async (draft: PublicProfileDraft): Promise<boolean> => {
    saving.value = true;
    error.value = null;
    try {
      profile.value = await service.save(draft);
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return false;
    } finally {
      saving.value = false;
    }
  };

  return { profile, loading, saving, error, load, save };
};
