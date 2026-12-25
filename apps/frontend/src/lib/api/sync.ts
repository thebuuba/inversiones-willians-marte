import type { ApiResponse } from '@inversiones/shared';
import { api } from '../api';

export const DEFAULT_CLOUD_API_URL = 'https://inversiones-willians-marte-api-staging.natanaelpena1202.workers.dev/api/v1';

export interface SyncStatus {
  desktopMode: boolean;
  linked: boolean;
  cloudApiUrl: string | null;
  cloudUsername: string | null;
  online: boolean;
  syncing: boolean;
  pendingCount: number;
  conflictCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface SyncHead {
  serverTime: string;
  latestMutationAt: string | null;
  counts: Record<string, number>;
}

export interface SyncOutboxItem {
  id: string;
  idempotencyKey: string;
  method: string;
  path: string;
  status: 'PENDING' | 'SYNCING' | 'SYNCED' | 'CONFLICT' | 'FAILED';
  attempts: number;
  lastError: string | null;
  createdAt: string;
  summary?: string;
}

export interface LinkCloudPayload { cloudApiUrl: string; username: string; password: string }
export interface LinkCloudResult { linked: boolean; restoredCounts?: Record<string, number>; restoredFiles?: number }

export async function getSyncStatus(options?: { active?: boolean }): Promise<SyncStatus> {
  const { data } = await api.get<ApiResponse<SyncStatus>>(options?.active ? '/sync/status?active=1' : '/sync/status');
  return data.data as SyncStatus;
}

export async function getSyncHead(): Promise<SyncHead> {
  const { data } = await api.get<ApiResponse<SyncHead>>('/sync/head', {
    timeout: 8_000,
    silentBackground: true,
  });
  return data.data as SyncHead;
}

export interface SyncHeadCheck {
  head: SyncHead | null;
  etag: string | null;
  notModified: boolean;
}

export async function checkSyncHead(ifNoneMatch?: string | null): Promise<SyncHeadCheck> {
  const response = await api.get<ApiResponse<SyncHead>>('/sync/head', {
    timeout: 8_000,
    silentBackground: true,
    headers: ifNoneMatch ? { 'If-None-Match': ifNoneMatch } : undefined,
    validateStatus: (status: number) => (status >= 200 && status < 300) || status === 304,
  });

  const headers = response.headers as Record<string, unknown> | undefined;
  const rawEtag = headers?.etag ?? headers?.ETag;
  const etag = typeof rawEtag === 'string' && rawEtag.trim() ? rawEtag.trim() : null;

  if (response.status === 304) {
    return { head: null, etag: etag ?? ifNoneMatch ?? null, notModified: true };
  }

  return {
    head: (response.data?.data ?? null) as SyncHead | null,
    etag,
    notModified: false,
  };
}

export async function getSyncOutbox(): Promise<SyncOutboxItem[]> {
  const { data } = await api.get<ApiResponse<SyncOutboxItem[]>>('/sync/outbox');
  return data.data as SyncOutboxItem[];
}

export async function triggerSyncNow(): Promise<SyncStatus> {
  const { data } = await api.post<ApiResponse<SyncStatus>>('/sync/now');
  return data.data as SyncStatus;
}

export async function linkCloudAccount(payload: LinkCloudPayload): Promise<LinkCloudResult> {
  const { data } = await api.post<ApiResponse<LinkCloudResult>>('/sync/link', payload, { timeout: 300_000 });
  return data.data as LinkCloudResult;
}

export async function unlinkCloudAccount(): Promise<{ linked: boolean }> {
  const { data } = await api.post<ApiResponse<{ linked: boolean }>>('/sync/unlink');
  return data.data as { linked: boolean };
}

export async function retrySyncOutboxItem(id: string): Promise<SyncStatus> {
  const { data } = await api.post<ApiResponse<SyncStatus>>(`/sync/outbox/${encodeURIComponent(id)}/retry`);
  return data.data as SyncStatus;
}

export async function discardSyncOutboxItem(id: string): Promise<SyncStatus> {
  const { data } = await api.post<ApiResponse<SyncStatus>>(`/sync/outbox/${encodeURIComponent(id)}/discard`);
  return data.data as SyncStatus;
}
