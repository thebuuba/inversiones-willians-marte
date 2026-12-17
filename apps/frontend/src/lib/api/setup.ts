import type { ApiResponse } from '@inversiones/shared';
import { api, sessionApi } from '../api';
import type { User } from '../auth-session';

export interface SetupStatus {
  needsSetup: boolean;
  desktopMode: boolean;
  hasUsers: boolean;
  companyName: string;
}

export interface InitializeSetupPayload {
  adminName: string;
  adminUsername: string;
  adminPassword: string;
  companyName?: string;
  companyPhone?: string;
  companyAddress?: string;
  seedDefaultProducts?: boolean;
}

export interface BackupRestoreResult {
  restoredCounts: Record<string, number>;
  restoredFiles: number;
}

export async function getSetupStatus(): Promise<SetupStatus> {
  const { data } = await api.get<ApiResponse<SetupStatus>>('/setup/status');
  return data.data as SetupStatus;
}

export async function initializeSetup(payload: InitializeSetupPayload): Promise<{ accessToken: string; user: User }> {
  const { data } = await sessionApi.post<ApiResponse<{ accessToken: string; user: User }>>('/setup', payload);
  return data.data as { accessToken: string; user: User };
}

export async function restoreInitialBackup(file: File): Promise<BackupRestoreResult> {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post<ApiResponse<BackupRestoreResult>>('/setup/restore', form);
  return data.data as BackupRestoreResult;
}

export async function downloadBackupArchive(): Promise<{ blob: Blob; filename: string }> {
  const response = await api.get<Blob>('/backup/export', { responseType: 'blob' });
  const disposition = String(response.headers['content-disposition'] ?? '');
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const plain = /filename="([^"]+)"|filename=([^;]+)/i.exec(disposition);
  let filename = plain?.[1] ?? plain?.[2]?.trim() ?? 'iwm-backup.iwmbackup';
  if (encoded) {
    try {
      filename = decodeURIComponent(encoded);
    } catch {
      // Keep the plain filename if the server sends malformed encoding.
    }
  }
  filename = filename.split(/[\\/]/).pop()?.replace(/[\u0000-\u001f\u007f]/g, '') || 'iwm-backup.iwmbackup';
  return { blob: response.data, filename };
}

export async function restoreAdminBackup(file: File): Promise<BackupRestoreResult> {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post<ApiResponse<BackupRestoreResult>>('/backup/restore', form);
  return data.data as BackupRestoreResult;
}
