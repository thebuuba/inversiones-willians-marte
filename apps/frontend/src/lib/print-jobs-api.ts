import type { ApiResponse } from '@inversiones/shared';
import { api } from './api';

export type PrintJobKind = 'RECEIPT_THERMAL' | 'DOCUMENT_LETTER';
export type PrintJobSourceDevice = 'IOS' | 'ANDROID' | 'WEB';
export type PrintJobStatus = 'PENDING' | 'PRINTING' | 'PRINTED' | 'FAILED';

export interface EnqueuePrintJobPayload {
  title: string;
  kind: PrintJobKind;
  html: string;
  sourceDevice: PrintJobSourceDevice;
}

export interface EnqueuePrintJobResult {
  id: string;
  title: string;
  kind: PrintJobKind;
  sourceDevice: string;
  status: 'PENDING';
  createdAt: string;
  bridgeOnline: boolean;
  activeBridgeName: string | null;
  activePrinterName: string | null;
}

export interface PrintBridgeInfo {
  id: string;
  name: string;
  receiptPrinter: string | null;
  documentPrinter: string | null;
  lastSeenAt: string;
  online: boolean;
}

export interface PrintJobSummary {
  id: string;
  title: string;
  kind: string;
  sourceDevice: string;
  status: string;
  printerName: string | null;
  errorMessage: string | null;
  createdAt: string;
  printedAt: string | null;
}

export interface PrintBridgeStatus {
  online: boolean;
  bridges: PrintBridgeInfo[];
  activeBridge: {
    id: string;
    name: string;
    receiptPrinter: string | null;
    documentPrinter: string | null;
    lastSeenAt: string;
  } | null;
  pendingCount: number;
  recentJobs: PrintJobSummary[];
}

export interface BridgePollPayload {
  bridgeId: string;
  name: string;
  receiptPrinter?: string | null;
  documentPrinter?: string | null;
  maxJobs?: number;
}

export interface BridgePollJob {
  id: string;
  title: string;
  kind: PrintJobKind;
  html: string;
  sourceDevice: PrintJobSourceDevice;
  createdAt: string;
}

export interface BridgePollResult {
  ok: boolean;
  jobs: BridgePollJob[];
}

export interface PrintJobDetail {
  id: string;
  title: string;
  kind: string;
  sourceDevice: string;
  status: PrintJobStatus;
  printerName: string | null;
  errorMessage: string | null;
  createdAt: string;
  printedAt: string | null;
}

export async function enqueueRemotePrintJob(
  payload: EnqueuePrintJobPayload,
): Promise<EnqueuePrintJobResult> {
  const { data } = await api.post<ApiResponse<EnqueuePrintJobResult>>('/print-jobs', payload);
  return data.data as EnqueuePrintJobResult;
}

export async function getPrintBridgeStatus(): Promise<PrintBridgeStatus> {
  const { data } = await api.get<ApiResponse<PrintBridgeStatus>>('/print-jobs/bridge-status', {
    silentBackground: true,
  });
  return data.data as PrintBridgeStatus;
}

export async function pollRemotePrintJobs(
  payload: BridgePollPayload,
): Promise<BridgePollResult> {
  const { data } = await api.post<ApiResponse<BridgePollResult>>(
    '/print-jobs/bridge/poll',
    payload,
    {
      timeout: 8_000,
      silentBackground: true,
    },
  );
  return data.data as BridgePollResult;
}

export async function completeRemotePrintJob(
  id: string,
  payload?: { printerName?: string | null; bridgeId?: string | null },
): Promise<void> {
  await api.patch(`/print-jobs/${encodeURIComponent(id)}/complete`, payload ?? {}, {
    silentBackground: true,
  });
}

export async function failRemotePrintJob(
  id: string,
  payload: { errorMessage: string; bridgeId?: string | null },
): Promise<void> {
  await api.patch(`/print-jobs/${encodeURIComponent(id)}/fail`, payload, {
    silentBackground: true,
  });
}

export async function getRemotePrintJob(id: string): Promise<PrintJobDetail> {
  const { data } = await api.get<ApiResponse<PrintJobDetail>>(
    `/print-jobs/${encodeURIComponent(id)}`,
    {
      silentBackground: true,
    },
  );
  return data.data as PrintJobDetail;
}
