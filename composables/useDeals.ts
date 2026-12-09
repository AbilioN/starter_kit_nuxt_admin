import { CrmService } from '~/services/CrmService';
import { crmErrorMessage } from '~/utils/crm';
import type { CrmPagination, DealBoard, DealDraft, DealListQuery, DealRow } from '~/types/crm';
import type { CustomFieldDescriptor } from '~/types/custom-fields';

/**
 * Deals as a board (one pipeline, a column per stage) or as a list. The
 * board's counts include colleagues' deals; its totals only what this reader
 * may read — the server decides both.
 */
export const useDeals = () => {
  const service = new CrmService();

  const board = ref<DealBoard | null>(null);
  const boardFields = ref<CustomFieldDescriptor[]>([]);
  const rows = ref<DealRow[]>([]);
  const pagination = ref<CrmPagination | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);

  const query = ref<DealListQuery>({
    page: 1,
    per_page: 25,
    q: '',
    sort: 'created_at',
    direction: 'desc',
    assigned: '',
    pipeline_id: '',
    outcome: '',
  });

  const loadBoard = async (): Promise<void> => {
    loading.value = true;
    error.value = null;

    try {
      const result = await service.board({
        pipeline_id: query.value.pipeline_id || undefined,
        q: query.value.q || undefined,
        assigned: query.value.assigned || undefined,
      });
      board.value = result.board;
      boardFields.value = result.customFields;
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const loadList = async (): Promise<void> => {
    loading.value = true;
    error.value = null;

    try {
      const result = await service.listDeals(query.value);
      rows.value = result.rows;
      pagination.value = result.pagination;
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  /**
   * A drag on the board. Moved on screen first, so the card does not jump
   * back while the request is in flight; the board is reloaded either way,
   * which also puts it back if the server refused.
   */
  const move = async (deal: DealRow, stageId: string, lostReason?: string | null): Promise<boolean> => {
    if (board.value) {
      for (const column of board.value.columns) {
        const index = column.deals.findIndex(d => d.id === deal.id);
        if (index >= 0) {
          column.deals.splice(index, 1);
          column.count -= 1;
        }
        if (column.stage.id === stageId) {
          column.deals.unshift({ ...deal, stage_id: stageId });
          column.count += 1;
        }
      }
    }

    try {
      await service.moveDeal(deal.id, stageId, lostReason);
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return false;
    } finally {
      await loadBoard();
    }
  };

  const create = async (draft: DealDraft): Promise<DealRow | null> => {
    saving.value = true;
    error.value = null;

    try {
      return await service.createDeal(draft);
    } catch (e) {
      error.value = crmErrorMessage(e);
      return null;
    } finally {
      saving.value = false;
    }
  };

  return { board, boardFields, rows, pagination, loading, saving, error, query, loadBoard, loadList, move, create };
};
