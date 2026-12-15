import { CrmRepository } from '~/infrastructure/repositories/CrmRepository';
import type { PortalModuleSettings } from '~/types/menus';
import type {
  ActivityDraft,
  ActivityRow,
  ContactDetail,
  ContactPortal,
  ContactDraft,
  ContactListQuery,
  ContactRow,
  ConversationMessage,
  ConversationOn,
  ConversationPage,
  CrmLookups,
  CrmPagination,
  DealBoard,
  DealDetail,
  DealDraft,
  DealListQuery,
  DealRow,
  Pipeline,
  PipelineStage,
} from '~/types/crm';
import type { CustomFieldDescriptor } from '~/types/custom-fields';

/**
 * Builds the query string a CRM list understands. Empty values are left out
 * rather than sent blank: `assigned=` would be read as a filter on nobody.
 */
const toQuery = (params: Record<string, unknown>, custom?: Record<string, unknown>): string => {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }

  for (const [key, value] of Object.entries(custom ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    search.set(`custom[${key}]`, String(value));
  }

  return search.toString();
};

/** A masked deal's contact arrives as `[]`; the screens want null. */
const normaliseDeal = (deal: DealRow): DealRow => ({
  ...deal,
  contact: Array.isArray(deal.contact) ? null : deal.contact,
});

/** Drops keys the form left empty, so a PATCH never blanks what it did not touch. */
const cleanDraft = (draft: object): Record<string, unknown> => {
  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(draft)) {
    if (value === undefined) continue;
    out[key] = typeof value === 'string' && value.trim() === '' ? null : value;
  }

  return out;
};

export class CrmService {
  private repository = new CrmRepository();

  // ── Contacts ───────────────────────────────────────────────────────────────

  async listContacts(query: ContactListQuery): Promise<{ rows: ContactRow[]; pagination: CrmPagination; customFields: CustomFieldDescriptor[] }> {
    const response = await this.repository.listContacts(toQuery({ ...query }));
    return { rows: response.data, pagination: response.pagination, customFields: response.custom_fields ?? [] };
  }

  /** Name search for a picker, e.g. "which contact is this deal with?". */
  async searchContacts(term: string): Promise<ContactRow[]> {
    const response = await this.repository.listContacts(toQuery({ q: term, per_page: 20, sort: 'name', direction: 'asc' }));
    return response.data.filter(row => !row.masked);
  }

  async getContact(id: string): Promise<ContactDetail> {
    const response = await this.repository.getContact(id);
    return {
      contact: response.data,
      deals: response.deals.map(normaliseDeal),
      appointments: response.appointments,
      customFields: response.custom_fields ?? [],
      custom: response.custom ?? [],
    };
  }

  async createContact(draft: ContactDraft): Promise<ContactRow> {
    return (await this.repository.createContact(cleanDraft(draft))).data;
  }

  /** @returns the custom field keys the server ignored (not writable for this reader) */
  async updateContact(id: string, draft: ContactDraft): Promise<string[]> {
    return (await this.repository.updateContact(id, cleanDraft(draft))).ignored_fields ?? [];
  }

  async deleteContact(id: string): Promise<void> {
    await this.repository.deleteContact(id);
  }

  // ── The customer portal (root docs/29 §5.4) ───────────────────────────────

  async inviteToPortal(id: string): Promise<ContactPortal> {
    return (await this.repository.inviteToPortal(id)).data.portal;
  }

  async endPortalAccess(id: string): Promise<ContactPortal> {
    return (await this.repository.endPortalAccess(id)).data.portal;
  }

  // ── Deals ──────────────────────────────────────────────────────────────────

  async listDeals(query: DealListQuery): Promise<{ rows: DealRow[]; pagination: CrmPagination }> {
    const response = await this.repository.listDeals(toQuery({ ...query }));
    return { rows: response.data.map(normaliseDeal), pagination: response.pagination };
  }

  async board(params: { pipeline_id?: string; q?: string; assigned?: string }): Promise<{ board: DealBoard; customFields: CustomFieldDescriptor[] }> {
    const response = await this.repository.board(toQuery(params));
    return {
      board: {
        ...response.data,
        columns: response.data.columns.map(column => ({ ...column, deals: column.deals.map(normaliseDeal) })),
      },
      customFields: response.custom_fields ?? [],
    };
  }

  async getDeal(id: string): Promise<DealDetail> {
    const response = await this.repository.getDeal(id);
    return {
      deal: normaliseDeal(response.data),
      history: response.stage_history ?? [],
      customFields: response.custom_fields ?? [],
      custom: response.custom ?? [],
    };
  }

  async createDeal(draft: DealDraft): Promise<DealRow> {
    return normaliseDeal((await this.repository.createDeal(cleanDraft(draft))).data);
  }

  async updateDeal(id: string, draft: DealDraft): Promise<string[]> {
    return (await this.repository.updateDeal(id, cleanDraft(draft))).ignored_fields ?? [];
  }

  async moveDeal(id: string, stageId: string, lostReason?: string | null): Promise<DealRow> {
    return normaliseDeal((await this.repository.moveDeal(id, stageId, lostReason)).data);
  }

  async deleteDeal(id: string): Promise<void> {
    await this.repository.deleteDeal(id);
  }

  // ── Activities ─────────────────────────────────────────────────────────────

  async listActivities(on: { contact_id?: string; deal_id?: string }): Promise<ActivityRow[]> {
    return (await this.repository.listActivities(on)).data;
  }

  logActivity(on: { contact_id?: string; deal_id?: string }, draft: ActivityDraft): Promise<ActivityRow> {
    return this.repository.logActivity(on, cleanDraft(draft as unknown as Record<string, unknown>) as unknown as ActivityDraft);
  }

  updateActivity(id: string, draft: Partial<ActivityDraft>): Promise<ActivityRow> {
    return this.repository.updateActivity(id, cleanDraft(draft as Record<string, unknown>) as Partial<ActivityDraft>);
  }

  // ── Customer conversation ──────────────────────────────────────────────────

  listMessages(on: ConversationOn, before?: string | null): Promise<ConversationPage> {
    return this.repository.listMessages(on, before);
  }

  sendMessage(on: ConversationOn, body: string): Promise<ConversationMessage> {
    return this.repository.sendMessage(on, body);
  }

  markMessagesRead(on: ConversationOn): Promise<void> {
    return this.repository.markMessagesRead(on);
  }

  async deleteActivity(id: string): Promise<void> {
    await this.repository.deleteActivity(id);
  }

  // ── Pipelines ──────────────────────────────────────────────────────────────

  lookups(): Promise<CrmLookups> {
    return this.repository.lookups();
  }

  createPipeline(name: string, stages: Partial<PipelineStage>[], isDefault = false): Promise<Pipeline> {
    return this.repository.createPipeline({ name, stages, is_default: isDefault });
  }

  updatePipeline(id: string, payload: { name?: string; is_default?: boolean; is_active?: boolean; portal_modules?: PortalModuleSettings | null; proposal_accepted_stage_id?: string | null }): Promise<Pipeline> {
    return this.repository.updatePipeline(id, payload);
  }

  retirePipeline(id: string): Promise<Pipeline> {
    return this.repository.retirePipeline(id);
  }

  createStage(pipelineId: string, payload: Partial<PipelineStage>): Promise<PipelineStage> {
    return this.repository.createStage(pipelineId, payload);
  }

  updateStage(id: string, payload: Partial<PipelineStage>): Promise<PipelineStage> {
    return this.repository.updateStage(id, payload);
  }

  retireStage(id: string, moveTo: string | null): Promise<PipelineStage & { moved_deals: number }> {
    return this.repository.retireStage(id, moveTo);
  }

  reorderStages(pipelineId: string, stageIds: string[]): Promise<Pipeline> {
    return this.repository.reorderStages(pipelineId, stageIds);
  }
}
