import { ApiClient } from '../http/ApiClient';
import type { Charge, ChargeDraft, EventCharges, MarkPaidDraft, PaymentPlanDraft, PreviewLine } from '~/types/payments';

type Envelope<T> = { success: boolean; data: T };

/** Charges on an event and their simulated payments (root docs/31 §4.5). */
export class PaymentRepository {
  private apiClient = new ApiClient();

  list(eventId: string): Promise<Envelope<EventCharges>> {
    return this.apiClient.get(`/events/${eventId}/charges`);
  }

  create(eventId: string, draft: ChargeDraft): Promise<Envelope<Charge>> {
    return this.apiClient.post(`/events/${eventId}/charges`, draft);
  }

  /** A pending charge only; otherwise 409 `charge_closed`. */
  update(chargeId: string, changes: Partial<ChargeDraft>): Promise<Envelope<Charge>> {
    return this.apiClient.patch(`/charges/${chargeId}`, changes);
  }

  markPaid(chargeId: string, draft: MarkPaidDraft): Promise<Envelope<Charge>> {
    return this.apiClient.post(`/charges/${chargeId}/mark-paid`, draft);
  }

  markUnpaid(chargeId: string): Promise<Envelope<Charge>> {
    return this.apiClient.post(`/charges/${chargeId}/mark-unpaid`, {});
  }

  cancel(chargeId: string): Promise<Envelope<Charge>> {
    return this.apiClient.post(`/charges/${chargeId}/cancel`, {});
  }

  /** 409 `plan_exists` when the event has a charge that is not cancelled. */
  plan(eventId: string, draft: PaymentPlanDraft): Promise<Envelope<unknown>> {
    return this.apiClient.post(`/events/${eventId}/charges/plan`, draft);
  }

  /** `preview: true`: 200 `{ lines }`, nothing written; refused as a real build would be. */
  previewPlan(eventId: string, draft: PaymentPlanDraft): Promise<Envelope<{ lines: PreviewLine[] }>> {
    return this.apiClient.post(`/events/${eventId}/charges/plan`, { ...draft, preview: true });
  }

  reorder(eventId: string, ids: string[]): Promise<Envelope<unknown>> {
    return this.apiClient.patch(`/events/${eventId}/charges/order`, { ids });
  }
}
