import { PlanRepository } from '~/infrastructure/repositories/PlanRepository';
import { ApiError } from '~/infrastructure/http/ApiClient';
import { emptyDocument } from '~/utils/plans/geometry';
import type {
  BanquetGeneratorParams,
  PlanConflict,
  PlanDocument,
  PlanElement,
  PlanElementType,
  PlanElementTypeDraft,
  PlanGenerator,
  PlanVersion,
  Resource,
  ResourceDetail,
  ResourceDraft,
  RowsGeneratorParams,
  SpaceLayout,
  SpaceLayoutDetail,
} from '~/types/plans';

/**
 * What a save can come back with. A 409 and a 422 are answers, not crashes:
 * the editor shows who saved in between, or which part of the drawing the
 * server refused, and keeps the person's work on screen.
 */
export type PlanSaveResult =
  | { ok: true; version: PlanVersion }
  | { ok: false; conflict: PlanConflict | null; message: string }
  | { ok: false; errors: Record<string, string[]>; message: string };

/** A document from the server, with the fields a reader may rely on filled in. */
export const normaliseDocument = (doc: Partial<PlanDocument> | null | undefined): PlanDocument => ({
  ...emptyDocument(),
  ...(doc ?? {}),
  schema: 1,
  unit: 'cm',
  icons: { ...(doc?.icons ?? {}) },
  elements: Array.isArray(doc?.elements) ? doc!.elements : [],
  bounds: doc?.bounds ?? emptyDocument().bounds,
});

/**
 * One saved version. A layout's save answers with the whole layout, whose
 * version is `current_version`; a structure's answers `{ version, … }`.
 */
const normaliseVersion = (v: PlanVersion & { current_version?: number }): PlanVersion => ({
  ...v,
  version: Number(v.version ?? v.current_version ?? 0),
  document: normaliseDocument(v.document),
});

export class PlanService {
  private repository = new PlanRepository();

  // ── Resources ──────────────────────────────────────────────────────────────

  async listResources(includeRetired = true): Promise<Resource[]> {
    return (await this.repository.listResources(includeRetired)).data;
  }

  /** `data` is the resource with its `layouts`; an envelope of `{ resource, layouts }` is accepted too. */
  async getResource(id: string): Promise<ResourceDetail> {
    const data = (await this.repository.getResource(id)).data as ResourceDetail | { resource: Resource; layouts: SpaceLayout[] };
    if ('resource' in data && data.resource) {
      return { ...data.resource, layouts: data.layouts ?? [] };
    }
    return { ...(data as ResourceDetail), layouts: (data as ResourceDetail).layouts ?? [] };
  }

  async createResource(draft: ResourceDraft): Promise<Resource> {
    return (await this.repository.createResource(draft)).data;
  }

  async updateResource(id: string, draft: ResourceDraft): Promise<Resource> {
    return (await this.repository.updateResource(id, draft)).data;
  }

  async retireResource(id: string): Promise<Resource> {
    return (await this.repository.retireResource(id)).data;
  }

  // ── Structure and layouts ─────────────────────────────────────────────────

  async getStructure(resourceId: string): Promise<PlanVersion> {
    return normaliseVersion((await this.repository.getStructure(resourceId)).data);
  }

  async getLayout(id: string): Promise<SpaceLayoutDetail> {
    const data = (await this.repository.getLayout(id)).data;
    return {
      ...data,
      document: normaliseDocument(data.document),
      structure: {
        version: Number(data.structure?.version ?? 0),
        document: normaliseDocument(data.structure?.document),
      },
    };
  }

  saveStructure(resourceId: string, baseVersion: number, document: PlanDocument): Promise<PlanSaveResult> {
    return this.save(() => this.repository.saveStructure(resourceId, { base_version: baseVersion, document }));
  }

  saveLayout(id: string, baseVersion: number, document: PlanDocument, structureVersion: number): Promise<PlanSaveResult> {
    return this.save(() => this.repository.saveLayout(id, {
      base_version: baseVersion,
      document,
      structure_version: structureVersion,
    }));
  }

  private async save(call: () => Promise<{ data: PlanVersion }>): Promise<PlanSaveResult> {
    try {
      return { ok: true, version: normaliseVersion((await call()).data) };
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        return { ok: false, conflict: (e.data as PlanConflict | null) ?? null, message: e.message };
      }
      if (e instanceof ApiError && e.status === 422) {
        return { ok: false, errors: e.errors ?? {}, message: e.message };
      }
      throw e;
    }
  }

  async createLayout(resourceId: string, name: string, copyFrom: string | null = null): Promise<SpaceLayout> {
    return (await this.repository.createLayout(resourceId, name, copyFrom)).data;
  }

  async renameLayout(id: string, name: string): Promise<SpaceLayout> {
    return (await this.repository.updateLayout(id, { name })).data;
  }

  async reactivateLayout(id: string): Promise<SpaceLayout> {
    return (await this.repository.updateLayout(id, { is_active: true })).data;
  }

  async retireLayout(id: string): Promise<SpaceLayout> {
    return (await this.repository.retireLayout(id)).data;
  }

  async duplicateLayout(id: string, name?: string): Promise<SpaceLayout> {
    return (await this.repository.duplicateLayout(id, name)).data;
  }

  // ── Catalogue ──────────────────────────────────────────────────────────────

  async listElementTypes(includeRetired = false): Promise<PlanElementType[]> {
    return (await this.repository.listElementTypes(includeRetired)).data;
  }

  async createElementType(draft: PlanElementTypeDraft): Promise<PlanElementType> {
    return (await this.repository.createElementType(draft)).data;
  }

  async updateElementType(id: string, draft: PlanElementTypeDraft): Promise<PlanElementType> {
    return (await this.repository.updateElementType(id, draft)).data;
  }

  async retireElementType(id: string): Promise<PlanElementType> {
    return (await this.repository.retireElementType(id)).data;
  }

  // ── Generators ─────────────────────────────────────────────────────────────

  async generate(generator: 'rows', params: RowsGeneratorParams): Promise<PlanElement[]>;
  async generate(generator: 'banquet', params: BanquetGeneratorParams): Promise<PlanElement[]>;
  async generate(generator: PlanGenerator, params: RowsGeneratorParams | BanquetGeneratorParams): Promise<PlanElement[]> {
    return (await this.repository.generate(generator, params)).data.elements ?? [];
  }
}
