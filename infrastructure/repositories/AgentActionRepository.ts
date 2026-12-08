import { getApiConfig } from '~/config/api';
import { appendTenantQueryParam } from '~/utils/tenant';
import { ApiClient } from '../http/ApiClient';
import type { AgentAction } from '~/types/agent-actions';

/** The AI helper's proposal cards: read, confirm, cancel, preview. */
export class AgentActionRepository {
  private apiClient = new ApiClient();
  private baseURL = getApiConfig().baseURL;
  private tenantQueryParam = getApiConfig().tenantQueryParam;

  async get(id: string): Promise<AgentAction> {
    const response = await this.apiClient.get<{ success: boolean; data: AgentAction }>(`/agent-actions/${id}`);
    return response.data;
  }

  /** `acknowledged`: the person ticked "this cannot be undone". The server refuses an update or a delete without it. */
  async confirm(id: string, secrets: Record<string, string>, acknowledged = false): Promise<AgentAction> {
    const response = await this.apiClient.post<{ success: boolean; data: AgentAction }>(`/agent-actions/${id}/confirm`, {
      secrets,
      acknowledge_irreversible: acknowledged,
    });
    return response.data;
  }

  async cancel(id: string): Promise<AgentAction> {
    const response = await this.apiClient.post<{ success: boolean; data: AgentAction }>(`/agent-actions/${id}/cancel`);
    return response.data;
  }

  /** The PDF as a Blob: an <iframe src> cannot send the bearer token. */
  async preview(id: string): Promise<Blob> {
    const token = process.client ? localStorage.getItem('auth_token') : null;
    const url = appendTenantQueryParam(`${this.baseURL}/agent-actions/${id}/preview`, this.tenantQueryParam);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token ?? ''}`, Accept: 'application/pdf' } });
    if (!res.ok) throw new Error(`Preview failed: ${res.status}`);
    return res.blob();
  }
}
