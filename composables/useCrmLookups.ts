import { CrmService } from '~/services/CrmService';
import { crmErrorMessage } from '~/utils/crm';
import type { CrmLookups, Pipeline, PipelineStage } from '~/types/crm';

/**
 * Pipelines, their stages, the people a record can be handed to, and the
 * tenant's currency — what every CRM screen draws its controls from.
 *
 * Shared state, explicit `load()`: never fetched at call time (the rule
 * written into useAuth after a composable mutating on the render path froze
 * the panel).
 */
export const useCrmLookups = () => {
  const service = new CrmService();

  const lookups = useState<CrmLookups | null>('crm-lookups', () => null);
  const loading = useState<boolean>('crm-lookups-loading', () => false);
  const error = useState<string | null>('crm-lookups-error', () => null);

  const load = async (force = false): Promise<void> => {
    if (lookups.value && !force) return;

    loading.value = true;
    error.value = null;

    try {
      lookups.value = await service.lookups();
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const pipelines = computed<Pipeline[]>(() => lookups.value?.pipelines ?? []);
  const activePipelines = computed(() => pipelines.value.filter(p => p.is_active));
  const defaultPipeline = computed(() => pipelines.value.find(p => p.is_default) ?? activePipelines.value[0] ?? null);
  const assignees = computed(() => lookups.value?.assignees ?? []);
  const currency = computed(() => lookups.value?.currency ?? 'EUR');

  const activeStagesOf = (pipelineId: string | null | undefined): PipelineStage[] =>
    pipelines.value.find(p => p.id === pipelineId)?.stages.filter(s => s.is_active) ?? [];

  /** Every active stage of every active pipeline, labelled with its pipeline when there are several. */
  const stageOptions = computed(() => activePipelines.value.flatMap(pipeline =>
    pipeline.stages.filter(s => s.is_active).map(stage => ({
      value: stage.id,
      title: activePipelines.value.length > 1 ? `${pipeline.name} · ${stage.name}` : stage.name,
      outcome: stage.outcome,
      pipelineId: pipeline.id,
    }))));

  return {
    lookups, loading, error, load,
    pipelines, activePipelines, defaultPipeline, assignees, currency,
    activeStagesOf, stageOptions,
  };
};
