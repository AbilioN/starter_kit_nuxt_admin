import { ApiClient } from '../http/ApiClient';
import type { AgendaPresetFilters, FilterPreset, FilterPresetListResponse } from '~/types/agenda';

/** Saved filters (CRM roadmap 2.2). */
export class FilterPresetRepository {
  private apiClient = new ApiClient();

  async list(screen: 'agenda'): Promise<FilterPresetListResponse> {
    return this.apiClient.get<FilterPresetListResponse>(`/filter-presets?screen=${screen}`);
  }

  async create(payload: { screen: 'agenda'; name: string; filters: AgendaPresetFilters; is_shared: boolean }): Promise<FilterPreset> {
    const response = await this.apiClient.post<{ success: boolean; data: FilterPreset }>('/filter-presets', payload);
    return response.data;
  }

  async update(id: string, payload: { name?: string; filters?: AgendaPresetFilters; is_shared?: boolean }): Promise<FilterPreset> {
    const response = await this.apiClient.patch<{ success: boolean; data: FilterPreset }>(`/filter-presets/${id}`, payload);
    return response.data;
  }

  async remove(id: string): Promise<void> {
    await this.apiClient.delete(`/filter-presets/${id}`);
  }
}
