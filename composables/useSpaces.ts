import { PlanService } from '~/services/PlanService';
import { crmErrorMessage } from '~/utils/crm';
import type { Resource, ResourceDetail, ResourceDraft, SpaceLayout } from '~/types/plans';

/**
 * Spaces (resources) and their layouts, for the settings screens
 * (root docs/28 §3.3, §15.4). Retired rows are listed, so they can come back:
 * resources and layouts are retired, never deleted.
 */
export const useSpaces = () => {
  const service = new PlanService();

  const resources = ref<Resource[]>([]);
  const resource = ref<ResourceDetail | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);

  const loadResources = async (): Promise<void> => {
    loading.value = true;
    error.value = null;
    try {
      resources.value = await service.listResources(true);
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const loadResource = async (id: string): Promise<void> => {
    loading.value = true;
    error.value = null;
    try {
      resource.value = await service.getResource(id);
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  /** Runs one change and reloads what is on screen; null when the server refused (the error says why). */
  const run = async <T>(action: () => Promise<T>, reload: () => Promise<void>): Promise<T | null> => {
    saving.value = true;
    error.value = null;
    try {
      const result = await action();
      await reload();
      return result;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return null;
    } finally {
      saving.value = false;
    }
  };

  const reloadList = () => loadResources();
  const reloadOne = () => (resource.value ? loadResource(resource.value.id) : Promise.resolve());

  return {
    resources, resource, loading, saving, error,
    loadResources, loadResource,
    createResource: (draft: ResourceDraft) => run(() => service.createResource(draft), reloadList),
    updateResource: (id: string, draft: ResourceDraft, fromDetail = false) =>
      run(() => service.updateResource(id, draft), fromDetail ? reloadOne : reloadList),
    retireResource: (id: string, fromDetail = false) =>
      run(() => service.retireResource(id), fromDetail ? reloadOne : reloadList),
    reactivateResource: (id: string, fromDetail = false) =>
      run(() => service.updateResource(id, { is_active: true }), fromDetail ? reloadOne : reloadList),
    createLayout: (resourceId: string, name: string, copyFrom: string | null): Promise<SpaceLayout | null> =>
      run(() => service.createLayout(resourceId, name, copyFrom), reloadOne),
    renameLayout: (id: string, name: string) => run(() => service.renameLayout(id, name), reloadOne),
    duplicateLayout: (id: string, name?: string) => run(() => service.duplicateLayout(id, name), reloadOne),
    retireLayout: (id: string) => run(() => service.retireLayout(id), reloadOne),
    reactivateLayout: (id: string) => run(() => service.reactivateLayout(id), reloadOne),
  };
};
