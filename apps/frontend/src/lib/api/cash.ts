import { api } from '../api';
import type {
  ApiResponse,
  CashAccountItem,
  CashAccountType,
  CashSessionItem,
  CashSessionStatus,
} from '@inversiones/shared';

export type CashMovementType = 'IN' | 'OUT';

export interface CashLedgerMovement {
  id: string;
  type: CashMovementType;
  person: string;
  code: string;
  description: string;
  amount: number;
  movementDate: string;
  category: string;
  paymentMethod?: string | null;
  affectsBalance: boolean;
  sourceType: string;
  registeredBy: string;
  accountId?: string | null;
  accountName?: string | null;
  transferGroupId?: string | null;
}

export interface CashLedgerDay {
  date: string;
  accountId?: string | null;
  accountName?: string | null;
  movements: CashLedgerMovement[];
  totals: {
    openingBalance: number;
    income: number;
    expense: number;
    balance: number;
  };
}

export interface CreateManualCashMovement {
  type: CashMovementType;
  person: string;
  amount: number;
  movementDate: string;
  category?: string;
  paymentMethod?: string;
  description?: string;
  affectsBalance: boolean;
  accountId?: string;
}

export interface UpdateCashMovementInput {
  type?: CashMovementType;
  person?: string;
  amount?: number;
  category?: string;
  paymentMethod?: string;
  description?: string;
  affectsBalance?: boolean;
}

export function isCashMovementEditable(sourceType: string): boolean {
  return ['MANUAL', 'PAYMENT', 'INVESTOR_PAYMENT', 'INVESTMENT_CAPITAL'].includes(
    sourceType.trim().toUpperCase(),
  );
}

export interface CashWeekDaySummary {
  date: string;
  income: number;
  expense: number;
}

export interface CashWeekSummary {
  days: CashWeekDaySummary[];
}

export interface CreateCashAccountInput {
  name: string;
  type?: CashAccountType;
  bankName?: string | null;
  accountNumber?: string | null;
  openingBalance?: number;
  isDefault?: boolean;
}

export interface UpdateCashAccountInput {
  name?: string;
  type?: CashAccountType;
  bankName?: string | null;
  accountNumber?: string | null;
  isDefault?: boolean;
  active?: boolean;
}

export interface CreateCashTransferInput {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  movementDate: string;
  description?: string;
}

export interface CashTransferResult {
  transferGroupId?: string;
  fromMovement?: CashLedgerMovement;
  toMovement?: CashLedgerMovement;
  [key: string]: unknown;
}

export interface CashSessionFilters {
  date?: string;
  accountId?: string;
  status?: CashSessionStatus;
}

export interface OpenCashSessionInput {
  businessDate: string;
  accountId?: string;
  openingBalance: number;
  notes?: string;
}

export interface CloseCashSessionInput {
  countedBalance: number;
  denominations?: Record<string, number> | null;
  notes?: string;
}

export async function getCashLedger(date: string, accountId?: string): Promise<CashLedgerDay> {
  const params: Record<string, string> = { date };
  if (accountId) params.accountId = accountId;
  const { data } = await api.get<ApiResponse<CashLedgerDay>>('/cash', { params });
  return data.data as CashLedgerDay;
}

export async function getCashWeek(date: string, accountId?: string): Promise<CashWeekSummary> {
  const params: Record<string, string> = { date };
  if (accountId) params.accountId = accountId;
  const { data } = await api.get<ApiResponse<CashWeekSummary>>('/cash/week', { params });
  return data.data as CashWeekSummary;
}

export async function createManualCashMovement(values: CreateManualCashMovement) {
  const { data } = await api.post<ApiResponse<CashLedgerMovement>>('/cash/movements', values);
  return data.data as CashLedgerMovement;
}

export async function updateCashMovement(
  id: string,
  sourceType: string,
  values: UpdateCashMovementInput,
): Promise<CashLedgerMovement | { id: string; sourceType: string; affectsBalance: boolean }> {
  const { data } = await api.patch<
    ApiResponse<CashLedgerMovement | { id: string; sourceType: string; affectsBalance: boolean }>
  >(`/cash/movements/${encodeURIComponent(sourceType)}/${encodeURIComponent(id)}`, values);
  return data.data as
    | CashLedgerMovement
    | { id: string; sourceType: string; affectsBalance: boolean };
}

export async function deleteCashMovement(id: string, sourceType: string) {
  await api.delete(`/cash/movements/${encodeURIComponent(sourceType)}/${encodeURIComponent(id)}`);
}

export async function getCashAccounts(): Promise<CashAccountItem[]> {
  const { data } = await api.get<ApiResponse<CashAccountItem[]>>('/cash/accounts');
  return data.data ?? [];
}

export async function createCashAccount(dto: CreateCashAccountInput): Promise<CashAccountItem> {
  const { data } = await api.post<ApiResponse<CashAccountItem>>('/cash/accounts', dto);
  return data.data as CashAccountItem;
}

export async function updateCashAccount(
  id: string,
  dto: UpdateCashAccountInput,
): Promise<CashAccountItem> {
  const { data } = await api.patch<ApiResponse<CashAccountItem>>(
    `/cash/accounts/${encodeURIComponent(id)}`,
    dto,
  );
  return data.data as CashAccountItem;
}

export async function createCashTransfer(
  dto: CreateCashTransferInput,
): Promise<CashTransferResult> {
  const { data } = await api.post<ApiResponse<CashTransferResult>>('/cash/transfers', dto);
  return data.data as CashTransferResult;
}

export async function getCashSessions(
  filters?: string | CashSessionFilters,
): Promise<CashSessionItem[]> {
  const params: Record<string, string> = {};
  if (typeof filters === 'string') {
    params.date = filters;
  } else if (filters) {
    if (filters.date) params.date = filters.date;
    if (filters.accountId) params.accountId = filters.accountId;
    if (filters.status) params.status = filters.status;
  }
  const { data } = await api.get<ApiResponse<CashSessionItem[]>>('/cash/sessions', { params });
  return data.data ?? [];
}

export async function openCashSession(dto: OpenCashSessionInput): Promise<CashSessionItem> {
  const { data } = await api.post<ApiResponse<CashSessionItem>>('/cash/sessions/open', dto);
  return data.data as CashSessionItem;
}

export async function closeCashSession(
  id: string,
  dto: CloseCashSessionInput,
): Promise<CashSessionItem> {
  const { data } = await api.post<ApiResponse<CashSessionItem>>(
    `/cash/sessions/${encodeURIComponent(id)}/close`,
    dto,
  );
  return data.data as CashSessionItem;
}
