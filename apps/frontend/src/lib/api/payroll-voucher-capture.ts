import type {
  ApiResponse,
  ConfirmPayrollVoucherDraftDto,
  PayrollVoucherCaptureSessionItem,
  PayrollVoucherDraftItem,
  PayrollVoucherScanResult,
} from '@inversiones/shared';
import { api } from '../api';

function timeoutSignal(ms: number) {
  if (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal) {
    return AbortSignal.timeout(ms);
  }

  const controller = new AbortController();
  globalThis.setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

async function readApiResponse<T>(response: Response): Promise<ApiResponse<T>> {
  const body = await response.text();
  try {
    return JSON.parse(body) as ApiResponse<T>;
  } catch {
    throw Object.assign(new Error(body || 'El servidor devolvió una respuesta inválida.'), {
      response: { status: response.status },
    });
  }
}

async function unwrapPublicResponse<T>(response: Response, fallbackMessage: string): Promise<T> {
  const payload = await readApiResponse<T>(response);
  if (!response.ok) {
    throw Object.assign(new Error(payload.error ?? fallbackMessage), {
      response: { status: response.status },
    });
  }
  return payload.data as T;
}

export async function createPayrollVoucherCaptureSession(
  runId: string,
): Promise<PayrollVoucherCaptureSessionItem> {
  const { data } = await api.post<ApiResponse<PayrollVoucherCaptureSessionItem>>(
    '/payroll/voucher-capture-sessions',
    { runId },
  );
  return data.data as PayrollVoucherCaptureSessionItem;
}

export async function getPayrollVoucherCaptureStatus(
  token: string,
): Promise<PayrollVoucherCaptureSessionItem> {
  const { data } = await api.get<ApiResponse<PayrollVoucherCaptureSessionItem>>(
    `/payroll/voucher-capture-sessions/${encodeURIComponent(token)}/status`,
    { silentBackground: true },
  );
  return data.data as PayrollVoucherCaptureSessionItem;
}

export async function closePayrollVoucherCaptureSession(
  token: string,
): Promise<{ closed: boolean }> {
  const { data } = await api.post<ApiResponse<{ closed: boolean }>>(
    `/payroll/voucher-capture-sessions/${encodeURIComponent(token)}/close`,
  );
  return data.data as { closed: boolean };
}

export async function deletePayrollVoucherDraft(runId: string, clientId: number): Promise<void> {
  await api.delete(
    `/payroll/runs/${encodeURIComponent(runId)}/voucher-drafts/${clientId}`,
  );
}

export async function getPublicPayrollVoucherSession(
  token: string,
): Promise<PayrollVoucherCaptureSessionItem> {
  const response = await fetch(`/api/payroll-voucher-capture/${encodeURIComponent(token)}`, {
    cache: 'no-store',
    signal: timeoutSignal(15_000),
  });
  return unwrapPublicResponse(response, 'No se pudo validar el enlace de captura.');
}

export async function scanPublicPayrollVoucher(
  token: string,
  file: File,
): Promise<PayrollVoucherScanResult> {
  const formData = new FormData();
  formData.append('file', file, file.name || 'voucher.webp');
  const response = await fetch(
    `/api/payroll-voucher-capture/${encodeURIComponent(token)}/scan`,
    { method: 'POST', body: formData, signal: timeoutSignal(60_000) },
  );
  return unwrapPublicResponse(response, 'No se pudo leer el voucher. Intenta con otra foto.');
}

export async function confirmPublicPayrollVoucher(
  token: string,
  dto: ConfirmPayrollVoucherDraftDto,
): Promise<{ draft: PayrollVoucherDraftItem; confirmedCount: number }> {
  const response = await fetch(
    `/api/payroll-voucher-capture/${encodeURIComponent(token)}/confirm`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(dto),
      signal: timeoutSignal(20_000),
    },
  );
  return unwrapPublicResponse(response, 'No se pudo confirmar el voucher.');
}
