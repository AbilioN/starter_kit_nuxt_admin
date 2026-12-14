import { ApiClient } from '../http/ApiClient';
import type { LeadForm, LeadFormDraft, LeadFormOptions } from '~/types/leadForms';

type Envelope<T> = { success: boolean; data: T };

/** Settings > Lead forms (root docs/35 §4). */
export class LeadFormRepository {
  private apiClient = new ApiClient();

  list(): Promise<Envelope<LeadForm[]>> {
    return this.apiClient.get('/lead-forms');
  }

  options(): Promise<Envelope<LeadFormOptions>> {
    return this.apiClient.get('/lead-forms/options');
  }

  find(id: string): Promise<Envelope<LeadForm>> {
    return this.apiClient.get(`/lead-forms/${encodeURIComponent(id)}`);
  }

  create(draft: LeadFormDraft): Promise<Envelope<LeadForm>> {
    return this.apiClient.post('/lead-forms', draft);
  }

  update(id: string, draft: Partial<LeadFormDraft>): Promise<Envelope<LeadForm>> {
    return this.apiClient.put(`/lead-forms/${encodeURIComponent(id)}`, draft);
  }

  regenerateKey(id: string): Promise<Envelope<LeadForm>> {
    return this.apiClient.post(`/lead-forms/${encodeURIComponent(id)}/regenerate-key`);
  }

  remove(id: string): Promise<{ success: boolean }> {
    return this.apiClient.delete(`/lead-forms/${encodeURIComponent(id)}`);
  }
}
