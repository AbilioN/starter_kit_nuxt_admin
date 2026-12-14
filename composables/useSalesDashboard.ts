import { SalesDashboardService } from '~/services/SalesDashboardService';
import { ApiError } from '~/infrastructure/http/ApiClient';
import type { SalesDashboard, SalesQuery } from '~/types/sales';
import { crmErrorMessage } from '~/utils/crm';

/** The sales dashboard (root docs/34): one request per change of filters. */
export const useSalesDashboard = () => {
  const service = new SalesDashboardService();
  const data = ref<SalesDashboard | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  let latest = 0;

  const load = async (query: SalesQuery): Promise<void> => {
    const ticket = ++latest;
    loading.value = true;
    error.value = null;
    try {
      const answer = await service.load(query);
      // A slower answer to an older question must not overwrite a newer one.
      if (ticket === latest) data.value = answer;
    } catch (e) {
      if (ticket !== latest) return;
      error.value = e instanceof ApiError && e.errors
        ? Object.values(e.errors as Record<string, string[]>).flat()[0] ?? crmErrorMessage(e)
        : crmErrorMessage(e);
    } finally {
      if (ticket === latest) loading.value = false;
    }
  };

  return { data, loading, error, load };
};
