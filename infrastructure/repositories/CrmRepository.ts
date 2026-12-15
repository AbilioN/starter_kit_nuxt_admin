import { ApiClient } from '../http/ApiClient';
import type { PortalModuleSettings } from '~/types/menus';
import type { CustomFieldDescriptor, CustomFieldValue } from '~/types/custom-fields';
import type {
  ActivityDraft,
  ActivityRow,
  ContactAppointment,
  ContactPortal,
  ContactDraft,
  ContactRow,
  ConversationMessage,
  ConversationOn,
  ConversationPage,
  CrmLookups,
  CrmPagination,
  DealBoard,
  DealDraft,
  DealRow,
  Pipeline,
  PipelineStage,
} from '~/types/crm';

type Envelope<T> = { success: boolean; data: T };
type Paged<T> = { success: boolean; data: T[]; pagination: CrmPagination };
type WithFields<T> = Envelope<T> & { custom_fields?: CustomFieldDescriptor[]; custom?: CustomFieldValue[]; ignored_fields?: string[] };

/** Contacts, deals, the timeline and pipelines (root docs/27, Step 1). */
export class CrmRepository {
  private apiClient = new ApiClient();

  // ── Contacts ───────────────────────────────────────────────────────────────

  listContacts(query: string): Promise<Paged<ContactRow> & { custom_fields: CustomFieldDescriptor[] }> {
    return this.apiClient.get(`/contacts?${query}`);
  }

  getContact(id: string): Promise<WithFields<ContactRow> & { deals: DealRow[]; appointments: ContactAppointment[] }> {
    return this.apiClient.get(`/contacts/${id}`);
  }

  createContact(draft: ContactDraft): Promise<WithFields<ContactRow>> {
    return this.apiClient.post('/contacts', draft);
  }

  updateContact(id: string, draft: ContactDraft): Promise<WithFields<ContactRow>> {
    return this.apiClient.patch(`/contacts/${id}`, draft);
  }

  deleteContact(id: string): Promise<unknown> {
    return this.apiClient.delete(`/contacts/${id}`);
  }

  /** Asks the platform to e-mail the contact an invitation; a new one on every call. */
  inviteToPortal(id: string): Promise<{ success: boolean; data: { portal: ContactPortal } }> {
    return this.apiClient.post(`/contacts/${id}/portal-invite`, {});
  }

  endPortalAccess(id: string): Promise<{ success: boolean; data: { portal: ContactPortal } }> {
    return this.apiClient.post(`/contacts/${id}/portal-end`, {});
  }

  // ── Deals ──────────────────────────────────────────────────────────────────

  listDeals(query: string): Promise<Paged<DealRow>> {
    return this.apiClient.get(`/deals?${query}`);
  }

  board(query: string): Promise<Envelope<DealBoard> & { custom_fields: CustomFieldDescriptor[] }> {
    return this.apiClient.get(`/deals/board?${query}`);
  }

  getDeal(id: string): Promise<WithFields<DealRow> & { stage_history: { from_label: string | null; to_label: string; changed_by_admin_id: string | null; created_at: string }[] }> {
    return this.apiClient.get(`/deals/${id}`);
  }

  createDeal(draft: DealDraft): Promise<WithFields<DealRow>> {
    return this.apiClient.post('/deals', draft);
  }

  updateDeal(id: string, draft: DealDraft): Promise<WithFields<DealRow>> {
    return this.apiClient.patch(`/deals/${id}`, draft);
  }

  moveDeal(id: string, stageId: string, lostReason?: string | null): Promise<WithFields<DealRow>> {
    return this.apiClient.patch(`/deals/${id}/stage`, { stage_id: stageId, lost_reason: lostReason ?? null });
  }

  deleteDeal(id: string): Promise<unknown> {
    return this.apiClient.delete(`/deals/${id}`);
  }

  // ── Activities ─────────────────────────────────────────────────────────────

  listActivities(on: { contact_id?: string; deal_id?: string }, page = 1): Promise<Paged<ActivityRow>> {
    const params = new URLSearchParams({ page: String(page), per_page: '50' });
    if (on.deal_id) params.set('deal_id', on.deal_id);
    else if (on.contact_id) params.set('contact_id', on.contact_id);
    return this.apiClient.get(`/activities?${params.toString()}`);
  }

  async logActivity(on: { contact_id?: string; deal_id?: string }, draft: ActivityDraft): Promise<ActivityRow> {
    return (await this.apiClient.post<Envelope<ActivityRow>>('/activities', { ...on, ...draft })).data;
  }

  async updateActivity(id: string, draft: Partial<ActivityDraft>): Promise<ActivityRow> {
    return (await this.apiClient.patch<Envelope<ActivityRow>>(`/activities/${id}`, draft)).data;
  }

  deleteActivity(id: string): Promise<unknown> {
    return this.apiClient.delete(`/activities/${id}`);
  }

  // ── Customer conversation (root docs/36 §6) ───────────────────────────────

  private conversationPath(on: ConversationOn): string {
    return 'deal_id' in on ? `/deals/${on.deal_id}/messages` : `/contacts/${on.contact_id}/messages`;
  }

  async listMessages(on: ConversationOn, before?: string | null): Promise<ConversationPage> {
    const query = before ? `?before=${encodeURIComponent(before)}` : '';
    return (await this.apiClient.get<Envelope<ConversationPage>>(`${this.conversationPath(on)}${query}`)).data;
  }

  async sendMessage(on: ConversationOn, body: string): Promise<ConversationMessage> {
    return (await this.apiClient.post<Envelope<ConversationMessage>>(this.conversationPath(on), { body })).data;
  }

  async markMessagesRead(on: ConversationOn): Promise<void> {
    await this.apiClient.post(`${this.conversationPath(on)}/read`, {});
  }

  // ── Pipelines ──────────────────────────────────────────────────────────────

  async lookups(): Promise<CrmLookups> {
    return (await this.apiClient.get<Envelope<CrmLookups>>('/pipelines')).data;
  }

  async createPipeline(payload: { name: string; is_default?: boolean; stages: Partial<PipelineStage>[] }): Promise<Pipeline> {
    return (await this.apiClient.post<Envelope<Pipeline>>('/pipelines', payload)).data;
  }

  async updatePipeline(id: string, payload: { name?: string; is_default?: boolean; is_active?: boolean; portal_modules?: PortalModuleSettings | null; proposal_accepted_stage_id?: string | null }): Promise<Pipeline> {
    return (await this.apiClient.patch<Envelope<Pipeline>>(`/pipelines/${id}`, payload)).data;
  }

  async retirePipeline(id: string): Promise<Pipeline> {
    return (await this.apiClient.delete<Envelope<Pipeline>>(`/pipelines/${id}`)).data;
  }

  async createStage(pipelineId: string, payload: Partial<PipelineStage>): Promise<PipelineStage> {
    return (await this.apiClient.post<Envelope<PipelineStage>>(`/pipelines/${pipelineId}/stages`, payload)).data;
  }

  async updateStage(id: string, payload: Partial<PipelineStage>): Promise<PipelineStage> {
    return (await this.apiClient.patch<Envelope<PipelineStage>>(`/pipeline-stages/${id}`, payload)).data;
  }

  async retireStage(id: string, moveTo: string | null): Promise<PipelineStage & { moved_deals: number }> {
    return (await this.apiClient.deleteWithBody<Envelope<PipelineStage & { moved_deals: number }>>(`/pipeline-stages/${id}`, { move_to: moveTo })).data;
  }

  async reorderStages(pipelineId: string, stageIds: string[]): Promise<Pipeline> {
    return (await this.apiClient.put<Envelope<Pipeline>>(`/pipelines/${pipelineId}/stage-order`, { stage_ids: stageIds })).data;
  }
}
