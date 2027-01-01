import { api } from '../api';
import type { ApiResponse, OfficePaymentMethod } from '@inversiones/shared';

export interface PortfolioItem {
  id: string;
  name: string;
  description: string | null;
  noLateFee?: boolean;
  color: string;
  defaultPaymentMethod?: string | null;
  createdAt: string;
  updatedAt?: string;
  _count: { loans: number };
  totals?: {
    principal: number;
    balance: number;
  };
  loans?: PortfolioLoan[];
}

export interface PortfolioLoan {
  id: string;
  loanNumber: number;
  clientId: number;
  principal: number;
  interestRate: number;
  interestType: string;
  totalAmount: number;
  balance: number;
  status: string;
  collectionStatus: 'CURRENT' | 'UPCOMING' | 'PENDING' | 'LATE' | 'EXPIRED';
  createdAt: string;
  nextPaymentDate: string | null;
  endDate?: string | null;
  lateFeeEnabled?: boolean;
  amountToCollect: number;
  client: {
    id: number;
    firstName: string;
    lastName: string;
    identification: string | null;
    phone: string | null;
  };
  product: {
    id: string;
    name: string;
  };
}

export async function getPortfolios(options?: { lite?: boolean }): Promise<PortfolioItem[]> {
  const { data } = await api.get<ApiResponse<PortfolioItem[]>>(
    '/portfolios',
    options?.lite ? { params: { lite: 'true' } } : undefined,
  );
  return data.data ?? [];
}

export async function getPortfolio(id: string): Promise<PortfolioItem> {
  const { data } = await api.get<ApiResponse<PortfolioItem>>(`/portfolios/${id}`);
  return data.data as PortfolioItem;
}

export async function createPortfolio(params: {
  name: string;
  description?: string;
  color?: string;
  defaultPaymentMethod?: OfficePaymentMethod;
}): Promise<PortfolioItem> {
  const { data } = await api.post<ApiResponse<PortfolioItem>>('/portfolios', params);
  return data.data as PortfolioItem;
}

export async function updatePortfolio(id: string, params: { name?: string; description?: string; color?: string; defaultPaymentMethod?: OfficePaymentMethod }): Promise<PortfolioItem> {
  const { data } = await api.patch<ApiResponse<PortfolioItem>>(`/portfolios/${id}`, params);
  return data.data as PortfolioItem;
}

export async function deletePortfolio(id: string): Promise<void> {
  await api.delete(`/portfolios/${id}`);
}
