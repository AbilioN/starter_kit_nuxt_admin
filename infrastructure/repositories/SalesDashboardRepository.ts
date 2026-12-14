import { ApiClient } from '../http/ApiClient';
import type { SalesDashboard } from '~/types/sales';

type Envelope<T> = { success: boolean; data: T };

/** GET /sales-dashboard (root docs/34 §3). */
export class SalesDashboardRepository {
  private apiClient = new ApiClient();

  get(params: Record<string, string>): Promise<Envelope<SalesDashboard>> {
    const query = new URLSearchParams(params).toString();
    return this.apiClient.get(`/sales-dashboard${query ? `?${query}` : ''}`);
  }
}
