import { api } from '../api';
import type { ApiResponse, CreatePaymentDto } from '@inversiones/shared';

export interface Payment {
  id: string;
  loanId: string;
  clientId: number;
  amount: number;
  discountAmount?: number;
  discountReason?: string | null;
  paymentDate: string;
  paymentMethod?: string;
  reference?: string;
  notes?: string;
  affectsBalance?: boolean;
  accountId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  receivedById?: string;
  receivedBy?: { id: string; name: string };
  allocations?: Array<{
    id: string;
    scheduleId: string;
    amount: number;
    type: string;
  }>;
  createdAt: string;
}

export interface UpdatePaymentDto {
  amount?: number;
  paymentDate?: string;
  paymentMethod?: string | null;
  reference?: string | null;
  notes?: string | null;
  affectsBalance?: boolean;
}

export interface VoidPaymentInput {
  reason?: string;
}

export async function updatePayment(id: string, dto: UpdatePaymentDto): Promise<Payment> {
  const { data } = await api.patch<ApiResponse<Payment>>(`/payments/${id}`, dto);
  return data.data as Payment;
}

export async function createPayment(dto: CreatePaymentDto): Promise<Payment> {
  const { data } = await api.post<ApiResponse<Payment>>('/payments', dto);
  return data.data as Payment;
}

export async function voidPayment(
  paymentId: string,
  reason?: string | VoidPaymentInput,
): Promise<Payment | null> {
  const rawReason = typeof reason === 'string' ? reason : reason?.reason;
  const body: VoidPaymentInput = { reason: rawReason?.trim() || undefined };
  const { data } = await api.post<ApiResponse<Payment>>(
    `/payments/${encodeURIComponent(paymentId)}/void`,
    body,
  );
  return (data.data as Payment | undefined) ?? null;
}

export async function getPaymentsByLoan(loanId: string): Promise<Payment[]> {
  const { data } = await api.get<ApiResponse<Payment[]>>(`/payments/loan/${loanId}`);
  return data.data ?? [];
}
