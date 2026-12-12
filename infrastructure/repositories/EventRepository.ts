import { ApiClient } from '../http/ApiClient';
import type { PlanDocument } from '~/types/plans';
import type { PortalModuleSettings } from '~/types/menus';
import type {
  EventDetail,
  EventDraft,
  EventFilters,
  EventGuest,
  GuestDraft,
  PaymentState,
  SaleDraft,
  SeatPrice,
  SeatSale,
  EventRow,
} from '~/types/events';

type Envelope<T> = { success: boolean; data: T };

/** The body of an event plan save: like a layout's, plus the consent to unseat guests. */
export interface EventPlanSaveBody {
  base_version: number;
  document: PlanDocument;
  structure_version?: number;
  unseat_confirmed?: boolean;
}

const query = (filters: EventFilters): string => {
  const params = new URLSearchParams();
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (filters.resource_id) params.set('resource_id', filters.resource_id);
  if (filters.deal_id) params.set('deal_id', filters.deal_id);
  if (filters.include_released) params.set('include_released', '1');
  const text = params.toString();
  return text ? `?${text}` : '';
};

/** Events, their guests and seating, and the box office (root docs/28 §15.6). */
export class EventRepository {
  private apiClient = new ApiClient();

  // ── Events ─────────────────────────────────────────────────────────────────

  list(filters: EventFilters): Promise<Envelope<EventRow[]>> {
    return this.apiClient.get(`/events${query(filters)}`);
  }

  get(id: string): Promise<Envelope<EventDetail>> {
    return this.apiClient.get(`/events/${id}`);
  }

  create(draft: EventDraft): Promise<Envelope<EventDetail>> {
    return this.apiClient.post('/events', draft);
  }

  update(id: string, body: { title?: string | null; sells_seats?: boolean }): Promise<Envelope<EventDetail>> {
    return this.apiClient.patch(`/events/${id}`, body);
  }

  confirm(id: string): Promise<Envelope<EventDetail>> {
    return this.apiClient.post(`/events/${id}/confirm`);
  }

  extendHold(id: string, days: number): Promise<Envelope<EventDetail>> {
    return this.apiClient.post(`/events/${id}/extend-hold`, { days });
  }

  release(id: string): Promise<Envelope<EventDetail>> {
    return this.apiClient.post(`/events/${id}/release`);
  }

  savePlan(id: string, body: EventPlanSaveBody): Promise<Envelope<EventDetail>> {
    return this.apiClient.put(`/events/${id}/plan`, body);
  }

  // ── Guests and seating ────────────────────────────────────────────────────

  addGuests(eventId: string, guests: GuestDraft[]): Promise<Envelope<EventGuest[]>> {
    return this.apiClient.post(`/events/${eventId}/guests`, { guests });
  }

  updateGuest(id: string, draft: GuestDraft): Promise<Envelope<EventGuest>> {
    return this.apiClient.patch(`/event-guests/${id}`, draft);
  }

  removeGuest(id: string): Promise<{ success: boolean }> {
    return this.apiClient.delete(`/event-guests/${id}`);
  }

  /** Seat a guest, or (null) empty the seat of its guest. */
  seat(eventId: string, seatId: string, guestId: string | null): Promise<Envelope<EventDetail>> {
    return this.apiClient.put(`/events/${eventId}/seats/${encodeURIComponent(seatId)}`, { guest_id: guestId });
  }

  // ── Box office ────────────────────────────────────────────────────────────

  setPrices(eventId: string, prices: SeatPrice[]): Promise<Envelope<EventDetail>> {
    return this.apiClient.put(`/events/${eventId}/prices`, { prices });
  }

  /**
   * This event's switches for the client portal (docs/30 §3.2). Null goes
   * back to the pipeline's: it travels as `{}`, since the client sends no
   * body for null, and Laravel reads `null`, `{}` and no body alike as empty
   * input — an override with no key.
   */
  setPortalModules(eventId: string, modules: PortalModuleSettings | null): Promise<Envelope<EventDetail>> {
    return this.apiClient.patch(`/events/${eventId}/portal-modules`, modules ?? {});
  }

  sell(eventId: string, draft: SaleDraft): Promise<Envelope<SeatSale>> {
    return this.apiClient.post(`/events/${eventId}/sales`, draft);
  }

  updateSale(id: string, body: { payment_state?: PaymentState; note?: string | null }): Promise<Envelope<SeatSale>> {
    return this.apiClient.patch(`/seat-sales/${id}`, body);
  }

  cancelSale(id: string): Promise<Envelope<SeatSale>> {
    return this.apiClient.post(`/seat-sales/${id}/cancel`);
  }

  salesOfContact(contactId: string): Promise<Envelope<SeatSale[]>> {
    return this.apiClient.get(`/seat-sales?contact_id=${encodeURIComponent(contactId)}`);
  }
}
