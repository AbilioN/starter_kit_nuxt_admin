import type { Pagination } from '~/types/api';
import { ApiClient } from '~/infrastructure/http/ApiClient';

export interface DbNotification {
  id: string;
  type: string;
  data: { title: string; message: string; action_url?: string | null };
  read_at: string | null;
  created_at: string;
}

export const useAdminNotifications = () => {
  const { locale } = useI18n();
  const notifications = ref<DbNotification[]>([]);
  const unreadCount = ref(0);
  const loading = ref(false);
  const error = ref('');

  const apiClient = new ApiClient();

  const loadUnreadCount = async () => {
    try {
      const res = await apiClient.get<{ success: boolean; count: number }>('/notifications/unread-count');
      if (res.success) unreadCount.value = res.count;
    } catch {
      // fail silently — bell count is non-critical
    }
  };

  const loadNotifications = async (unreadOnly = false, perPage = 20) => {
    loading.value = true;
    error.value = '';
    try {
      const params = `?per_page=${perPage}${unreadOnly ? '&unread_only=1' : ''}`;
      const res = await apiClient.get<{ success: boolean; data: DbNotification[]; pagination: Pagination }>(
        `/notifications${params}`
      );
      if (res.success) {
        notifications.value = res.data;
        // The page holds only the first few: the count comes from the server.
        await loadUnreadCount();
      }
    } catch (err: any) {
      error.value = err.message ?? 'Failed to load notifications.';
    } finally {
      loading.value = false;
    }
  };

  const markRead = async (id: string) => {
    try {
      await apiClient.post(`/notifications/${id}/read`);
      const n = notifications.value.find(n => n.id === id);
      if (n && !n.read_at) {
        n.read_at = new Date().toISOString();
        unreadCount.value = Math.max(0, unreadCount.value - 1);
      }
    } catch {
      // fail silently
    }
  };

  const markAllRead = async () => {
    try {
      await apiClient.post('/notifications/read-all');
      notifications.value.forEach(n => { n.read_at = n.read_at ?? new Date().toISOString(); });
      unreadCount.value = 0;
    } catch {
      // fail silently
    }
  };

  /**
   * Marks it read and opens what it is about (root docs/33 §8). Only a
   * panel path is followed: a notification never sends anyone off the
   * panel.
   */
  const open = async (n: DbNotification) => {
    await markRead(n.id);
    const target = n.data.action_url;
    if (typeof target === 'string' && target.startsWith('/') && !target.startsWith('//')) {
      await navigateTo(target);
    }
  };

  /** "5 minutes ago", in the panel's language. */
  const formatTimeAgo = (dateStr: string) => {
    const seconds = Math.round((new Date(dateStr).getTime() - Date.now()) / 1000);
    const format = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' });
    const abs = Math.abs(seconds);
    if (abs < 60) return format.format(0, 'second');
    if (abs < 3600) return format.format(Math.round(seconds / 60), 'minute');
    if (abs < 86400) return format.format(Math.round(seconds / 3600), 'hour');
    return format.format(Math.round(seconds / 86400), 'day');
  };

  return {
    notifications,
    unreadCount,
    loading,
    error,
    loadUnreadCount,
    loadNotifications,
    markRead,
    markAllRead,
    open,
    formatTimeAgo,
  };
};
