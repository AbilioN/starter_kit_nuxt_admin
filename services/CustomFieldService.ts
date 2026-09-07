import { CustomFieldRepository } from '~/infrastructure/repositories/CustomFieldRepository';
import type {
  CreateCustomFieldRequest,
  CustomFieldCatalogue,
  CustomFieldDefinition,
  UpdateCustomFieldRequest,
} from '~/types/custom-fields';

/**
 * Orchestration layer, kept thin like its siblings — the panel's chain is
 * page → composable → service → repository → ApiClient, and skipping a link
 * is how the two upload methods lost their tenant handling.
 */
export class CustomFieldService {
  private repository = new CustomFieldRepository();

  async getCatalogue(): Promise<CustomFieldCatalogue> {
    return this.repository.getCatalogue();
  }

  async create(payload: CreateCustomFieldRequest): Promise<CustomFieldDefinition> {
    return this.repository.create(payload);
  }

  async update(id: string, payload: UpdateCustomFieldRequest): Promise<CustomFieldDefinition> {
    return this.repository.update(id, payload);
  }

  async retire(id: string): Promise<CustomFieldDefinition> {
    return this.repository.retire(id);
  }

  async reconcile(host: string): Promise<void> {
    return this.repository.reconcile(host);
  }
}
