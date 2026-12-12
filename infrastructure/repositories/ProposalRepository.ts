import { ApiClient } from '../http/ApiClient';
import type { Proposal, ProposalDraft, ProposalListQuery, ProposalRow, ProposalSettings } from '~/types/proposals';
import type { CrmPagination } from '~/types/crm';

type Envelope<T> = { success: boolean; data: T };

/** Proposals and contracts (root docs/32 §5.3). */
export class ProposalRepository {
  private apiClient = new ApiClient();

  list(query: ProposalListQuery): Promise<Envelope<ProposalRow[]> & { pagination?: CrmPagination; meta?: CrmPagination }> {
    const params = new URLSearchParams();
    if (query.state) params.set('state', query.state);
    if (query.q?.trim()) params.set('q', query.q.trim());
    if (query.page) params.set('page', String(query.page));
    if (query.per_page) params.set('per_page', String(query.per_page));
    const qs = params.toString();
    return this.apiClient.get(`/proposals${qs ? `?${qs}` : ''}`);
  }

  ofDeal(dealId: string): Promise<Envelope<ProposalRow[]>> {
    return this.apiClient.get(`/deals/${dealId}/proposals`);
  }

  create(dealId: string, body: Partial<Pick<ProposalDraft, 'title' | 'valid_until' | 'resource_id' | 'starts_on' | 'ends_on' | 'guests_estimate'>>): Promise<Envelope<Proposal>> {
    return this.apiClient.post(`/deals/${dealId}/proposals`, body);
  }

  get(id: string): Promise<Envelope<Proposal>> {
    return this.apiClient.get(`/proposals/${id}`);
  }

  /** A draft only (409 `proposal_closed`); the whole list of lines. */
  update(id: string, draft: ProposalDraft): Promise<Envelope<Proposal>> {
    return this.apiClient.patch(`/proposals/${id}`, draft);
  }

  /** The PDF as it would be sent, not stored. */
  preview(id: string): Promise<{ blob: Blob; filename: string | null }> {
    return this.apiClient.getBlob(`/proposals/${id}/preview`, { timeout: 120_000 });
  }

  send(id: string): Promise<Envelope<Proposal>> {
    return this.apiClient.post(`/proposals/${id}/send`, {}, { timeout: 120_000 });
  }

  newVersion(id: string): Promise<Envelope<Proposal>> {
    return this.apiClient.post(`/proposals/${id}/new-version`, {});
  }

  withdraw(id: string): Promise<Envelope<Proposal>> {
    return this.apiClient.post(`/proposals/${id}/withdraw`, {});
  }

  recordAcceptance(id: string, body: { signer_name: string; note?: string | null }): Promise<Envelope<Proposal>> {
    return this.apiClient.post(`/proposals/${id}/record-acceptance`, body, { timeout: 120_000 });
  }

  pdf(id: string, signed: boolean): Promise<{ blob: Blob; filename: string | null }> {
    return this.apiClient.getBlob(`/proposals/${id}/${signed ? 'signed-pdf' : 'pdf'}`, { timeout: 120_000 });
  }

  settings(): Promise<Envelope<ProposalSettings>> {
    return this.apiClient.get('/proposal-settings');
  }

  saveSettings(settings: ProposalSettings): Promise<Envelope<ProposalSettings>> {
    return this.apiClient.put('/proposal-settings', settings);
  }
}
