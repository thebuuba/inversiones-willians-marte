import { api } from '../api';
import type {
  ApiResponse,
  CreatePayrollEntryDto,
  CreatePayrollRunDto,
  PayrollEntryItem,
  PayrollRunDetail,
  PayrollRunStatus,
  PayrollRunSummary,
  SkipPayrollClientDto,
} from '@inversiones/shared';

export async function getPayrollRuns(): Promise<PayrollRunSummary[]> {
  const { data } = await api.get<ApiResponse<PayrollRunSummary[]>>('/payroll/runs');
  return data.data ?? [];
}

export async function createPayrollRun(input: CreatePayrollRunDto): Promise<PayrollRunSummary> {
  const { data } = await api.post<ApiResponse<PayrollRunSummary>>('/payroll/runs', input);
  return data.data as PayrollRunSummary;
}

export async function ensurePayrollMonthRun(input: {
  periodMonth: string;
  cutDay?: number | null;
  portfolioId?: string | null;
}): Promise<PayrollRunSummary> {
  const { data } = await api.post<ApiResponse<PayrollRunSummary>>(
    '/payroll/runs/ensure-month',
    input,
  );
  return data.data as PayrollRunSummary;
}

export async function getPayrollRunDetail(id: string): Promise<PayrollRunDetail> {
  const { data } = await api.get<ApiResponse<PayrollRunDetail>>(`/payroll/runs/${id}`);
  return data.data as PayrollRunDetail;
}

export async function createPayrollEntry(
  runId: string,
  input: CreatePayrollEntryDto,
): Promise<PayrollEntryItem> {
  const { data } = await api.post<ApiResponse<PayrollEntryItem>>(
    `/payroll/runs/${runId}/entries`,
    input,
  );
  return data.data as PayrollEntryItem;
}

export async function deliverPayrollChange(entryId: string): Promise<PayrollEntryItem> {
  const { data } = await api.post<ApiResponse<PayrollEntryItem>>(
    `/payroll/entries/${entryId}/deliver-change`,
  );
  return data.data as PayrollEntryItem;
}

export async function updatePayrollRunStatus(
  runId: string,
  status: PayrollRunStatus,
): Promise<PayrollRunSummary> {
  const { data } = await api.patch<ApiResponse<PayrollRunSummary>>(`/payroll/runs/${runId}/status`, {
    status,
  });
  return data.data as PayrollRunSummary;
}

export async function getPendingPayrollChanges(): Promise<PayrollEntryItem[]> {
  const { data } = await api.get<ApiResponse<PayrollEntryItem[]>>('/payroll/pending-changes');
  return data.data ?? [];
}

export async function skipPayrollClient(
  runId: string,
  input: SkipPayrollClientDto,
): Promise<PayrollEntryItem> {
  const { data } = await api.post<ApiResponse<PayrollEntryItem>>(
    `/payroll/runs/${runId}/skip`,
    input,
  );
  return data.data as PayrollEntryItem;
}

export async function unskipPayrollClient(
  runId: string,
  clientId: number,
): Promise<{ removed: number }> {
  const { data } = await api.delete<ApiResponse<{ removed: number }>>(
    `/payroll/runs/${runId}/skip/${clientId}`,
  );
  return data.data as { removed: number };
}

export async function voidPayrollEntry(
  entryId: string,
  reason?: string,
): Promise<{ voidedEntryId: string; voidedPaymentsCount: number }> {
  const { data } = await api.delete<
    ApiResponse<{ voidedEntryId: string; voidedPaymentsCount: number }>
  >(`/payroll/entries/${entryId}`, reason ? { data: { reason } } : undefined);
  return data.data as { voidedEntryId: string; voidedPaymentsCount: number };
}
