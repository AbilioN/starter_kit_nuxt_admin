import { EventRepository } from '~/infrastructure/repositories/EventRepository';
import { ApiError } from '~/infrastructure/http/ApiClient';
import { normaliseDocument } from '~/services/PlanService';
import type { PlanConflict, PlanDocument } from '~/types/plans';
import { PORTAL_MODULE_DEFAULTS, type EffectivePortalModules, type PortalModuleSettings } from '~/types/menus';
import type { EventPortal } from '~/types/events';
import type {
  EventDetail,
  EventDraft,
  EventFilters,
  EventGuest,
  EventRow,
  GuestDraft,
  PaymentState,
  SaleDraft,
  SeatPrice,
  SeatSale,
} from '~/types/events';

/** A guest an event plan save would unseat: the person must agree first. */
export interface UnseatedGuest {
  guest_id: string;
  name: string | null;
  seat_id: string;
}

/**
 * What an event plan save can come back with. Beyond the version check every
 * plan has, an event refuses a drawing that removes a sold seat, and asks
 * before one that takes guests off their seats.
 */
export type EventPlanSaveResult =
  | { ok: true; detail: EventDetail }
  | { ok: false; kind: 'version'; conflict: PlanConflict | null; message: string }
  | { ok: false; kind: 'unseat'; guests: UnseatedGuest[]; message: string }
  | { ok: false; kind: 'sold'; seats: string[]; message: string }
  | { ok: false; kind: 'invalid'; errors: Record<string, string[]>; message: string };

/**
 * The client portal's modules for this event (docs/30 §3.2), every part
 * filled in. An empty override (`{}`, or an object with no known key) is
 * the same as none.
 */
export const portalOf = (detail: EventDetail): EventPortal => {
  const raw = detail.portal_modules;
  const full = (value: unknown): EffectivePortalModules | null =>
    value && typeof value === 'object' && !Array.isArray(value) ? { ...PORTAL_MODULE_DEFAULTS, ...(value as PortalModuleSettings) } : null;

  const override = raw?.override && typeof raw.override === 'object' && !Array.isArray(raw.override)
    ? Object.fromEntries(Object.entries(raw.override).filter(([key, v]) => v !== null && (key in PORTAL_MODULE_DEFAULTS))) as PortalModuleSettings
    : null;

  return {
    override: override && Object.keys(override).length > 0 ? override : null,
    pipeline: full(raw?.pipeline),
    effective: full(raw?.effective),
  };
};

/** The event screen with its documents filled in, so a reader may rely on them. */
const normaliseDetail = (detail: EventDetail): EventDetail => ({
  ...detail,
  portal: portalOf(detail),
  plan: detail.plan
    ? {
        ...detail.plan,
        document: normaliseDocument(detail.plan.document),
        summary: detail.plan.summary
          ? { ...detail.plan.summary, sections: { ...(detail.plan.summary.sections ?? {}) }, extras: detail.plan.summary.extras ?? [] }
          : null,
      }
    : null,
  structure: detail.structure
    ? { version: Number(detail.structure.version ?? 0), document: normaliseDocument(detail.structure.document) }
    : undefined,
  seats: { ...(detail.seats ?? {}) },
  guests: detail.guests ?? [],
  prices: (detail.prices ?? []).map(p => ({ section: p.section ?? '', price: p.price })),
  sales: detail.sales ?? [],
});

export class EventService {
  private repository = new EventRepository();

  async list(filters: EventFilters): Promise<EventRow[]> {
    return (await this.repository.list(filters)).data;
  }

  async get(id: string): Promise<EventDetail> {
    return normaliseDetail((await this.repository.get(id)).data);
  }

  async create(draft: EventDraft): Promise<EventDetail> {
    return normaliseDetail((await this.repository.create(draft)).data);
  }

  async update(id: string, body: { title?: string | null; sells_seats?: boolean }): Promise<EventDetail> {
    return normaliseDetail((await this.repository.update(id, body)).data);
  }

  async confirm(id: string): Promise<EventDetail> {
    return normaliseDetail((await this.repository.confirm(id)).data);
  }

  async extendHold(id: string, days: number): Promise<EventDetail> {
    return normaliseDetail((await this.repository.extendHold(id, days)).data);
  }

  async release(id: string): Promise<EventDetail> {
    return normaliseDetail((await this.repository.release(id)).data);
  }

  async savePlan(id: string, baseVersion: number, document: PlanDocument, structureVersion: number, unseatConfirmed = false): Promise<EventPlanSaveResult> {
    try {
      const response = await this.repository.savePlan(id, {
        base_version: baseVersion,
        document,
        structure_version: structureVersion,
        ...(unseatConfirmed ? { unseat_confirmed: true } : {}),
      });
      return { ok: true, detail: normaliseDetail(response.data) };
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const data = (e.data ?? {}) as Record<string, unknown>;
        if (e.code === 'unseat_required') {
          return { ok: false, kind: 'unseat', guests: (data.guests as UnseatedGuest[] | undefined) ?? [], message: e.message };
        }
        if (e.code === 'sold_seat') {
          return { ok: false, kind: 'sold', seats: (data.seats as string[] | undefined) ?? [], message: e.message };
        }
        if (!e.code) {
          return { ok: false, kind: 'version', conflict: (e.data as PlanConflict | null) ?? null, message: e.message };
        }
      }
      if (e instanceof ApiError && e.status === 422) {
        return { ok: false, kind: 'invalid', errors: e.errors ?? {}, message: e.message };
      }
      throw e;
    }
  }

  // ── Guests and seating ────────────────────────────────────────────────────

  async addGuests(eventId: string, guests: GuestDraft[]): Promise<EventGuest[]> {
    return (await this.repository.addGuests(eventId, guests)).data;
  }

  async updateGuest(id: string, draft: GuestDraft): Promise<EventGuest> {
    return (await this.repository.updateGuest(id, draft)).data;
  }

  async removeGuest(id: string): Promise<void> {
    await this.repository.removeGuest(id);
  }

  async seat(eventId: string, seatId: string, guestId: string | null): Promise<EventDetail> {
    return normaliseDetail((await this.repository.seat(eventId, seatId, guestId)).data);
  }

  // ── Box office ────────────────────────────────────────────────────────────

  async setPrices(eventId: string, prices: SeatPrice[]): Promise<EventDetail> {
    return normaliseDetail((await this.repository.setPrices(eventId, prices)).data);
  }

  async setPortalModules(eventId: string, modules: PortalModuleSettings | null): Promise<EventDetail> {
    return normaliseDetail((await this.repository.setPortalModules(eventId, modules)).data);
  }

  async sell(eventId: string, draft: SaleDraft): Promise<SeatSale> {
    return (await this.repository.sell(eventId, draft)).data;
  }

  async setPayment(id: string, paymentState: PaymentState): Promise<SeatSale> {
    return (await this.repository.updateSale(id, { payment_state: paymentState })).data;
  }

  async cancelSale(id: string): Promise<SeatSale> {
    return (await this.repository.cancelSale(id)).data;
  }

  async salesOfContact(contactId: string): Promise<SeatSale[]> {
    return (await this.repository.salesOfContact(contactId)).data;
  }
}
