import { FilterPresetRepository } from '~/infrastructure/repositories/FilterPresetRepository';
import type { AgendaPresetFilters, FilterPreset, FilterPresetListResponse } from '~/types/agenda';

export class FilterPresetService {
  private repository = new FilterPresetRepository();

  list(screen: 'agenda'): Promise<FilterPresetListResponse> {
    return this.repository.list(screen);
  }

  create(screen: 'agenda', name: string, filters: AgendaPresetFilters, shared: boolean): Promise<FilterPreset> {
    return this.repository.create({ screen, name, filters, is_shared: shared });
  }

  update(id: string, payload: { name?: string; filters?: AgendaPresetFilters; is_shared?: boolean }): Promise<FilterPreset> {
    return this.repository.update(id, payload);
  }

  remove(id: string): Promise<void> {
    return this.repository.remove(id);
  }
}
