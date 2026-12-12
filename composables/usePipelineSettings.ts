import { CrmService } from '~/services/CrmService';
import { crmErrorMessage } from '~/utils/crm';
import type { PipelineStage } from '~/types/crm';
import type { PortalModuleSettings } from '~/types/menus';

/**
 * Editing pipelines and stages. Every action reloads the shared lookups, so
 * the board and the forms see the change without their own refresh.
 */
export const usePipelineSettings = () => {
  const service = new CrmService();
  const lookups = useCrmLookups();

  const saving = ref(false);
  const error = ref<string | null>(null);

  /** Runs one change; false when the server refused it (the error says why). */
  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    saving.value = true;
    error.value = null;

    try {
      await action();
      await lookups.load(true);
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return false;
    } finally {
      saving.value = false;
    }
  };

  return {
    saving,
    error,
    createPipeline: (name: string, stages: Partial<PipelineStage>[]) => run(() => service.createPipeline(name, stages)),
    renamePipeline: (id: string, name: string) => run(() => service.updatePipeline(id, { name })),
    makeDefault: (id: string) => run(() => service.updatePipeline(id, { is_default: true })),
    retirePipeline: (id: string) => run(() => service.retirePipeline(id)),
    reactivatePipeline: (id: string) => run(() => service.updatePipeline(id, { is_active: true })),
    /** What a client of this pipeline gets in the portal (docs/30 §3.2). */
    setPortalModules: (id: string, modules: PortalModuleSettings) => run(() => service.updatePipeline(id, { portal_modules: modules })),
    /** Where a deal moves when a proposal of it is accepted (docs/32 §4.4); null = it stays. */
    setProposalAcceptedStage: (id: string, stageId: string | null) => run(() => service.updatePipeline(id, { proposal_accepted_stage_id: stageId })),
    createStage: (pipelineId: string, stage: Partial<PipelineStage>) => run(() => service.createStage(pipelineId, stage)),
    updateStage: (id: string, stage: Partial<PipelineStage>) => run(() => service.updateStage(id, stage)),
    retireStage: (id: string, moveTo: string | null) => run(() => service.retireStage(id, moveTo)),
    reactivateStage: (id: string) => run(() => service.updateStage(id, { is_active: true })),
    reorder: (pipelineId: string, ids: string[]) => run(() => service.reorderStages(pipelineId, ids)),
  };
};
