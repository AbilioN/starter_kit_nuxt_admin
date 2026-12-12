import { PaymentService } from '~/services/PaymentService';
import type { ChargeDraft, EventCharges, MarkPaidDraft, PaymentPlanDraft } from '~/types/payments';
import { crmErrorMessage } from '~/utils/crm';
import { ApiError } from '~/infrastructure/http/ApiClient';

/**
 * An event's charges (root docs/31 §4): the list with its totals, and the
 * staff's changes. Every change reloads the list, since the totals and
 * "Overdue" are the server's to compute. Nothing loads on call: `load()`.
 */
export const useEventCharges = () => {
  const service = new PaymentService();

  const eventId = ref<string | null>(null);
  const view = ref<EventCharges | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  /** Field messages of the last refused change, Laravel's `{ key: [message] }`. */
  const fieldErrors = ref<Record<string, string[]>>({});

  const load = async (id: string): Promise<void> => {
    eventId.value = id;
    loading.value = true;
    error.value = null;
    try {
      view.value = await service.list(id);
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const reload = () => (eventId.value ? load(eventId.value) : Promise.resolve());

  /** Runs one change, then reloads; false when refused (and why, in `error`). */
  const change = async (action: (id: string) => Promise<unknown>): Promise<boolean> => {
    if (!eventId.value) return false;
    saving.value = true;
    error.value = null;
    fieldErrors.value = {};
    try {
      await action(eventId.value);
      await reload();
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      if (e instanceof ApiError && e.errors) fieldErrors.value = e.errors as Record<string, string[]>;
      // A charge closed or changed meanwhile: show what is true now.
      if (e instanceof ApiError && e.status === 409) await reload().catch(() => undefined);
      return false;
    } finally {
      saving.value = false;
    }
  };

  /** Shown in the new order at once; the server's order again if it refuses. */
  const reorder = async (ids: string[]): Promise<boolean> => {
    if (!eventId.value || !view.value) return false;
    const byId = new Map(view.value.charges.map(c => [c.id, c]));
    view.value = { ...view.value, charges: ids.map(id => byId.get(id)!).filter(Boolean) };
    return change(id => service.reorder(id, ids));
  };

  return {
    view,
    loading,
    saving,
    error,
    fieldErrors,
    load,
    reload,
    add: (draft: ChargeDraft) => change(id => service.create(id, draft)),
    update: (chargeId: string, draft: ChargeDraft) => change(() => service.update(chargeId, draft)),
    markPaid: (chargeId: string, draft: MarkPaidDraft) => change(() => service.markPaid(chargeId, draft)),
    markUnpaid: (chargeId: string) => change(() => service.markUnpaid(chargeId)),
    cancel: (chargeId: string) => change(() => service.cancel(chargeId)),
    buildPlan: (draft: PaymentPlanDraft) => change(id => service.plan(id, draft)),
    /** The server's lines for a plan, writing nothing; throws as the request does (the caller shows why). */
    previewPlan: (draft: PaymentPlanDraft) => (eventId.value ? service.previewPlan(eventId.value, draft) : Promise.resolve([])),
    reorder,
  };
};

export type EventChargesStore = ReturnType<typeof useEventCharges>;
