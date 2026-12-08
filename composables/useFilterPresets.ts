import { FilterPresetService } from '~/services/FilterPresetService';
import type { AgendaPresetFilters, FilterPreset } from '~/types/agenda';

/**
 * Saved filters for one screen (CRM roadmap 2.2): the team's published ones
 * first, then the reader's own.
 *
 * Loading is explicit — `load()` is called from the page's onMounted, never as
 * a side effect of calling this composable. A composable that fetched on call
 * is the shape that froze this panel once with "Maximum recursive updates".
 */
export const useFilterPresets = (screen: 'agenda') => {
  const service = new FilterPresetService();

  const presets = ref<FilterPreset[]>([]);
  const canManageShared = ref(false);
  const loading = ref(false);
  const error = ref<string | null>(null);

  const load = async (): Promise<void> => {
    loading.value = true;
    error.value = null;

    try {
      const result = await service.list(screen);
      presets.value = result.data;
      canManageShared.value = result.can_manage_shared;
    } catch (e: any) {
      error.value = e?.message ?? 'Could not load saved filters.';
    } finally {
      loading.value = false;
    }
  };

  /** Throws on failure, so the dialog can keep itself open and say why. */
  const create = async (name: string, filters: AgendaPresetFilters, shared: boolean): Promise<FilterPreset> => {
    const preset = await service.create(screen, name, filters, shared);
    await load();
    return preset;
  };

  const update = async (id: string, payload: { name?: string; filters?: AgendaPresetFilters; is_shared?: boolean }): Promise<void> => {
    await service.update(id, payload);
    await load();
  };

  const remove = async (id: string): Promise<void> => {
    await service.remove(id);
    await load();
  };

  return {
    presets: readonly(presets),
    canManageShared: readonly(canManageShared),
    loading: readonly(loading),
    error: readonly(error),
    load,
    create,
    update,
    remove,
  };
};
