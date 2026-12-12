import { EventService } from '~/services/EventService';
import { ApiError } from '~/infrastructure/http/ApiClient';
import { crmErrorMessage } from '~/utils/crm';
import type { EventDetail, EventGuest, GuestDraft, PaymentState, SaleDraft, SeatPrice, SeatSale } from '~/types/events';
import type { PortalModuleSettings } from '~/types/menus';

/** A refusal the screen answers in its own way: `seats_taken` names the seats, `has_sales` counts them. */
export interface EventRefusal {
  status: number;
  code: string | null;
  message: string;
  data: Record<string, unknown>;
}

/**
 * One event's screen (root docs/28 §14): the booking, its plan, guests and
 * seating, its price list and sales. Every action answers with the fresh
 * event where the server sends one, and refetches it where it does not, so
 * the seat map and the counters never drift from what was saved.
 *
 * Explicit `load()`: nothing is fetched at call time.
 */
export const useEvent = () => {
  const service = new EventService();

  const detail = ref<EventDetail | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  const refusal = ref<EventRefusal | null>(null);
  const forbidden = ref(false);

  const load = async (id: string): Promise<void> => {
    loading.value = true;
    error.value = null;
    forbidden.value = false;
    try {
      detail.value = await service.get(id);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) forbidden.value = true;
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const reload = () => (detail.value ? load(detail.value.id) : Promise.resolve());

  /** Runs one change; null when the server refused, with its words in `error` and its reason in `refusal`. */
  const act = async <T>(action: () => Promise<T>): Promise<T | null> => {
    saving.value = true;
    error.value = null;
    refusal.value = null;
    try {
      return await action();
    } catch (e) {
      error.value = crmErrorMessage(e);
      if (e instanceof ApiError) {
        refusal.value = { status: e.status, code: e.code, message: error.value, data: (e.data ?? {}) as Record<string, unknown> };
      }
      return null;
    } finally {
      saving.value = false;
    }
  };

  /** For actions that answer with the whole event. */
  const replace = async (action: () => Promise<EventDetail>): Promise<boolean> => {
    const next = await act(action);
    if (next) detail.value = next;
    return next !== null;
  };

  const id = () => detail.value!.id;

  // ── The booking ───────────────────────────────────────────────────────────

  const confirm = () => replace(() => service.confirm(id()));
  const extendHold = (days: number) => replace(() => service.extendHold(id(), days));
  const release = () => replace(() => service.release(id()));
  const setSellsSeats = (on: boolean) => replace(() => service.update(id(), { sells_seats: on }));
  const rename = (title: string | null) => replace(() => service.update(id(), { title }));
  /** The client portal's switches for this event (docs/30 §3.2); null goes back to the pipeline's. */
  const setPortalModules = (modules: PortalModuleSettings | null) => replace(() => service.setPortalModules(id(), modules));

  // ── Guests and seating ────────────────────────────────────────────────────

  const addGuests = async (guests: GuestDraft[]): Promise<EventGuest[] | null> => {
    const created = await act(() => service.addGuests(id(), guests));
    if (created) await reload();
    return created;
  };

  const updateGuest = async (guestId: string, draft: GuestDraft): Promise<boolean> => {
    const updated = await act(() => service.updateGuest(guestId, draft));
    if (updated) await reload();
    return updated !== null;
  };

  const removeGuest = async (guestId: string): Promise<boolean> => {
    const done = await act(async () => { await service.removeGuest(guestId); return true; });
    if (done) await reload();
    return done !== null;
  };

  /** Seats a guest, or (null) empties the seat of its guest. */
  const seat = (seatId: string, guestId: string | null) => replace(() => service.seat(id(), seatId, guestId));

  // ── Box office ────────────────────────────────────────────────────────────

  const setPrices = (prices: SeatPrice[]) => replace(() => service.setPrices(id(), prices));

  /** Sells; on any answer the event is refetched, so a seat sold meanwhile shows as sold. */
  const sell = async (draft: SaleDraft): Promise<SeatSale | null> => {
    const sale = await act(() => service.sell(id(), draft));
    const keep = { error: error.value, refusal: refusal.value };
    await reload();
    error.value = keep.error;
    refusal.value = keep.refusal;
    return sale;
  };

  const setPayment = async (saleId: string, state: PaymentState): Promise<boolean> => {
    const sale = await act(() => service.setPayment(saleId, state));
    if (sale) await reload();
    return sale !== null;
  };

  const cancelSale = async (saleId: string): Promise<boolean> => {
    const sale = await act(() => service.cancelSale(saleId));
    if (sale) await reload();
    return sale !== null;
  };

  return {
    detail, loading, saving, error, refusal, forbidden,
    load, reload,
    confirm, extendHold, release, setSellsSeats, rename, setPortalModules,
    addGuests, updateGuest, removeGuest, seat,
    setPrices, sell, setPayment, cancelSale,
    service,
  };
};

export type EventStore = ReturnType<typeof useEvent>;
