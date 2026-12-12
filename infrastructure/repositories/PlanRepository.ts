import { ApiClient } from '../http/ApiClient';
import type {
  PlanDocument,
  PlanElement,
  PlanElementType,
  PlanElementTypeDraft,
  PlanGenerator,
  PlanVersion,
  Resource,
  ResourceDetail,
  ResourceDraft,
  SpaceLayout,
  SpaceLayoutDetail,
} from '~/types/plans';

type Envelope<T> = { success: boolean; data: T };

/** The body of a plan save: the version it started from, and the room it was drawn against. */
export interface PlanSaveBody {
  base_version: number;
  document: PlanDocument;
  structure_version?: number;
}

/** Spaces, their structure and layouts, the element catalogue and the generators (root docs/28 §15). */
export class PlanRepository {
  private apiClient = new ApiClient();

  // ── Resources ──────────────────────────────────────────────────────────────

  listResources(includeRetired: boolean): Promise<Envelope<Resource[]>> {
    return this.apiClient.get(`/resources${includeRetired ? '?include_retired=1' : ''}`);
  }

  getResource(id: string): Promise<Envelope<ResourceDetail | { resource: Resource; layouts: SpaceLayout[] }>> {
    return this.apiClient.get(`/resources/${id}`);
  }

  createResource(draft: ResourceDraft): Promise<Envelope<Resource>> {
    return this.apiClient.post('/resources', draft);
  }

  updateResource(id: string, draft: ResourceDraft): Promise<Envelope<Resource>> {
    return this.apiClient.patch(`/resources/${id}`, draft);
  }

  retireResource(id: string): Promise<Envelope<Resource>> {
    return this.apiClient.delete(`/resources/${id}`);
  }

  // ── Structure ──────────────────────────────────────────────────────────────

  getStructure(resourceId: string): Promise<Envelope<PlanVersion>> {
    return this.apiClient.get(`/resources/${resourceId}/structure`);
  }

  saveStructure(resourceId: string, body: PlanSaveBody): Promise<Envelope<PlanVersion>> {
    return this.apiClient.put(`/resources/${resourceId}/structure`, body);
  }

  // ── Layouts ────────────────────────────────────────────────────────────────

  createLayout(resourceId: string, name: string, copyFrom: string | null): Promise<Envelope<SpaceLayout>> {
    return this.apiClient.post(`/resources/${resourceId}/layouts`, copyFrom ? { name, copy_from: copyFrom } : { name });
  }

  getLayout(id: string): Promise<Envelope<SpaceLayoutDetail>> {
    return this.apiClient.get(`/space-layouts/${id}`);
  }

  saveLayout(id: string, body: PlanSaveBody): Promise<Envelope<PlanVersion>> {
    return this.apiClient.put(`/space-layouts/${id}/document`, body);
  }

  updateLayout(id: string, patch: { name?: string; position?: number; is_active?: boolean }): Promise<Envelope<SpaceLayout>> {
    return this.apiClient.patch(`/space-layouts/${id}`, patch);
  }

  retireLayout(id: string): Promise<Envelope<SpaceLayout>> {
    return this.apiClient.delete(`/space-layouts/${id}`);
  }

  duplicateLayout(id: string, name?: string): Promise<Envelope<SpaceLayout>> {
    return this.apiClient.post(`/space-layouts/${id}/duplicate`, name ? { name } : {});
  }

  // ── Catalogue ──────────────────────────────────────────────────────────────

  listElementTypes(includeRetired: boolean): Promise<Envelope<PlanElementType[]>> {
    return this.apiClient.get(`/plan-element-types${includeRetired ? '?include_retired=1' : ''}`);
  }

  createElementType(draft: PlanElementTypeDraft): Promise<Envelope<PlanElementType>> {
    return this.apiClient.post('/plan-element-types', draft);
  }

  updateElementType(id: string, draft: PlanElementTypeDraft): Promise<Envelope<PlanElementType>> {
    return this.apiClient.patch(`/plan-element-types/${id}`, draft);
  }

  retireElementType(id: string): Promise<Envelope<PlanElementType>> {
    return this.apiClient.delete(`/plan-element-types/${id}`);
  }

  // ── Generators ─────────────────────────────────────────────────────────────

  generate(generator: PlanGenerator, params: object): Promise<Envelope<{ elements: PlanElement[] }>> {
    return this.apiClient.post(`/plan-generators/${generator}`, params);
  }
}
