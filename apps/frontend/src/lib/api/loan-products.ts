import { api } from '../api';
import type { ApiResponse, InterestType, PaymentFrequency } from '@inversiones/shared';

export interface LoanProductItem {
  id: string;
  name: string;
  interestType: string;
  interestRate: number;
  paymentFrequency: string;
  maxAmount: number | null;
  minAmount: number | null;
  maxTerm: number | null;
  active: boolean;
}

export interface CreateLoanProductInput {
  name: string;
  interestType: InterestType;
  interestRate: number;
  paymentFrequency: PaymentFrequency;
  minAmount?: number;
  maxAmount?: number;
  maxTerm?: number;
}

export async function getLoanProducts(): Promise<LoanProductItem[]> {
  const { data } = await api.get<ApiResponse<LoanProductItem[]>>('/loan-products');
  return data.data ?? [];
}

export async function createLoanProduct(input: CreateLoanProductInput): Promise<LoanProductItem> {
  const { data } = await api.post<ApiResponse<LoanProductItem>>('/loan-products', input);
  return data.data as LoanProductItem;
}

export async function deleteLoanProduct(id: string): Promise<void> {
  await api.delete(`/loan-products/${id}`);
}
