import { AgendaVocabularyRepository } from '~/infrastructure/repositories/AgendaVocabularyRepository';
import type { AgendaStatusRow, AgendaTypeRow, AgendaVocabulary } from '~/types/agenda-vocabulary';

/** Thin, like its siblings: page → composable → service → repository → ApiClient. */
export class AgendaVocabularyService {
  private repository = new AgendaVocabularyRepository();

  async get(): Promise<AgendaVocabulary> {
    return this.repository.get();
  }

  async saveType(payload: Partial<AgendaTypeRow>, id?: string): Promise<AgendaTypeRow> {
    return this.repository.saveType(payload, id);
  }

  async saveStatus(payload: Partial<AgendaStatusRow>, id?: string): Promise<AgendaStatusRow> {
    return this.repository.saveStatus(payload, id);
  }

  async retire(kind: 'type' | 'status', id: string): Promise<number> {
    return kind === 'type' ? this.repository.retireType(id) : this.repository.retireStatus(id);
  }
}
