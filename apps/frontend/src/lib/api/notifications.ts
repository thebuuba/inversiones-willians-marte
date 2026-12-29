import type { ApiResponse, NotificationItem } from '@inversiones/shared';
import { api } from '../api';

export async function getNotifications(): Promise<NotificationItem[]> {
  const { data } = await api.get<ApiResponse<NotificationItem[]>>('/notifications');
  return data.data ?? [];
}

export async function markNotificationsRead(keys: string[]): Promise<void> {
  const uniqueKeys = [...new Set(keys.filter(Boolean))];
  if (uniqueKeys.length === 0) return;

  const chunkSize = 100;
  for (let i = 0; i < uniqueKeys.length; i += chunkSize) {
    await api.post('/notifications/read', { keys: uniqueKeys.slice(i, i + chunkSize) });
  }
}
