import type { ApiResponse } from '@inversiones/shared';
import { api } from '../api';

export type VisitRouteStatus = 'PENDING' | 'COLLECTED' | 'PROMISED' | 'NOT_HOME' | 'SKIPPED';

export interface VisitRouteItem {
  id: string;
  collectorId: string;
  routeDate: string;
  clientId: number;
  clientName: string;
  phone: string | null;
  address: string | null;
  workplace: string | null;
  loanId: string | null;
  loanNumber: number | null;
  balance: number;
  overdueAmount: number;
  daysOverdue: number;
  nextDueAmount: number;
  nextDueDate: string | null;
  sortOrder: number;
  status: VisitRouteStatus;
  note: string | null;
  outcomeNote: string | null;
  visitedAt: string | null;
}

export interface VisitRouteResponse {
  collectorId: string;
  collectorName: string;
  routeDate: string;
  summary: {
    total: number;
    pending: number;
    collected: number;
    promised: number;
    notHome: number;
    skipped: number;
    completed: number;
    totalDue: number;
  };
  items: VisitRouteItem[];
}

export interface GenerateVisitRouteInput {
  collectorId: string;
  routeDate?: string;
  portfolioId?: string | null;
  maxStops?: number;
  replacePending?: boolean;
}

export interface AddVisitRouteItemInput {
  collectorId: string;
  clientId: number;
  routeDate?: string;
  loanId?: string | null;
  note?: string | null;
}

export interface UpdateVisitRouteItemInput {
  status?: VisitRouteStatus;
  outcomeNote?: string | null;
  note?: string | null;
  sortOrder?: number;
}

export async function getVisitRoute(input: {
  collectorId?: string;
  date: string;
}): Promise<VisitRouteResponse> {
  const params: { date: string; collectorId?: string } = { date: input.date };
  if (input.collectorId) params.collectorId = input.collectorId;
  const { data } = await api.get<ApiResponse<VisitRouteResponse>>('/visit-routes', { params });
  return data.data as VisitRouteResponse;
}

export async function generateVisitRoute(input: GenerateVisitRouteInput): Promise<VisitRouteResponse> {
  const { data } = await api.post<ApiResponse<VisitRouteResponse>>('/visit-routes/generate', input);
  return data.data as VisitRouteResponse;
}

export async function addVisitRouteItem(input: AddVisitRouteItemInput): Promise<VisitRouteItem> {
  const { data } = await api.post<ApiResponse<VisitRouteItem>>('/visit-routes/items', input);
  return data.data as VisitRouteItem;
}

export async function updateVisitRouteItem(
  id: string,
  input: UpdateVisitRouteItemInput,
): Promise<VisitRouteItem> {
  const { data } = await api.patch<ApiResponse<VisitRouteItem>>(
    `/visit-routes/items/${encodeURIComponent(id)}`,
    input,
  );
  return data.data as VisitRouteItem;
}

export async function deleteVisitRouteItem(id: string): Promise<{ deleted: true }> {
  const { data } = await api.delete<ApiResponse<{ deleted: true }>>(
    `/visit-routes/items/${encodeURIComponent(id)}`,
  );
  return (data.data as { deleted: true } | undefined) ?? { deleted: true };
}
