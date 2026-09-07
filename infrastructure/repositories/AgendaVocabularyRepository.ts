import { ApiClient } from '../http/ApiClient';
import type { AgendaStatusRow, AgendaTypeRow, AgendaVocabulary } from '~/types/agenda-vocabulary';

interface VocabularyResponse { success: boolean; data: AgendaVocabulary }
interface TypeResponse { success: boolean; data: AgendaTypeRow }
interface StatusResponse { success: boolean; data: AgendaStatusRow }
interface RetireResponse { success: boolean; data: { appointments_keeping_it: number } }

/**
 * DELETE retires rather than deletes, and the response says how many
 * appointments keep the row — so a screen can be honest about what just
 * happened instead of implying the word is gone from the product.
 */
export class AgendaVocabularyRepository {
  private apiClient = new ApiClient();

  async get(): Promise<AgendaVocabulary> {
    return (await this.apiClient.get<VocabularyResponse>('/agenda/vocabulary')).data;
  }

  async saveType(payload: Partial<AgendaTypeRow>, id?: string): Promise<AgendaTypeRow> {
    const res = id
      ? await this.apiClient.patch<TypeResponse>(`/agenda/types/${id}`, payload)
      : await this.apiClient.post<TypeResponse>('/agenda/types', payload);
    return res.data;
  }

  async saveStatus(payload: Partial<AgendaStatusRow>, id?: string): Promise<AgendaStatusRow> {
    const res = id
      ? await this.apiClient.patch<StatusResponse>(`/agenda/statuses/${id}`, payload)
      : await this.apiClient.post<StatusResponse>('/agenda/statuses', payload);
    return res.data;
  }

  async retireType(id: string): Promise<number> {
    return (await this.apiClient.delete<RetireResponse>(`/agenda/types/${id}`)).data.appointments_keeping_it;
  }

  async retireStatus(id: string): Promise<number> {
    return (await this.apiClient.delete<RetireResponse>(`/agenda/statuses/${id}`)).data.appointments_keeping_it;
  }
}
