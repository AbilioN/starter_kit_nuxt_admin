import { ApiClient } from '../http/ApiClient';
import type {
  CreateCustomFieldRequest,
  CustomFieldCatalogue,
  CustomFieldDefinition,
  UpdateCustomFieldRequest,
} from '~/types/custom-fields';

interface CatalogueResponse {
  success: boolean;
  data: CustomFieldCatalogue;
}

interface DefinitionResponse {
  success: boolean;
  data: CustomFieldDefinition;
}

/**
 * The CONFIGURATION endpoints only.
 *
 * Reading a field's values never comes through here: an entity's own response
 * already carries its custom fields as context, so a screen that shows records
 * makes no second request. This repository serves the separate, larger,
 * differently-permissioned job of inventing fields.
 */
export class CustomFieldRepository {
  private apiClient = new ApiClient();

  /**
   * Definitions, hosts, types, roles and locales — one request.
   *
   * The whole screen in one payload, matching how the agenda and the template
   * editor already work here.
   */
  async getCatalogue(): Promise<CustomFieldCatalogue> {
    const response = await this.apiClient.get<CatalogueResponse>('/custom-fields');
    return response.data;
  }

  /**
   * Answers 202, and the definition comes back `pending`.
   *
   * Not a failure and not a spinner to hide: the column is created by a queued
   * job because MySQL commits implicitly on DDL, so the row and the ALTER
   * cannot be one atomic act. The screen shows the state and refreshes.
   */
  async create(payload: CreateCustomFieldRequest): Promise<CustomFieldDefinition> {
    const response = await this.apiClient.post<DefinitionResponse>('/custom-fields', payload);
    return response.data;
  }

  /**
   * Corrects a field that already exists — presentation only.
   *
   * Answers 200, not 202: nothing here touches the column, so there is no
   * queued job to wait for and no `pending` state to report. A typo fixed is
   * fixed by the time the response lands.
   */
  async update(id: string, payload: UpdateCustomFieldRequest): Promise<CustomFieldDefinition> {
    const response = await this.apiClient.patch<DefinitionResponse>(`/custom-fields/${id}`, payload);
    return response.data;
  }

  /**
   * Retires a field. Not a delete, whatever the verb says.
   *
   * The column is RENAMED by the queued reconcile and the data stays where it
   * is — a value removed by accident has to be recoverable with an UPDATE
   * rather than a restore. Hence 202 again: the state changes now, the rename
   * happens on the `schema` queue.
   */
  async retire(id: string): Promise<CustomFieldDefinition> {
    const response = await this.apiClient.delete<DefinitionResponse>(`/custom-fields/${id}`);
    return response.data;
  }

  /** Re-queues the reconcile for a host whose definitions are stuck. */
  async reconcile(host: string): Promise<void> {
    await this.apiClient.post(`/custom-fields/${host}/reconcile`, {});
  }
}
