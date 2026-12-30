import { api } from '../api';
import { summarizePortfolio } from '@/components/loans/loan-cockpit.helpers';
import type {
  AddLoanCapitalDto,
  ApiResponse,
  CreateLoanCollateralDto,
  CreateLoanDto,
  ImportLoansPayload,
  ImportLoansResult,
  LoanCollateralItem,
  LoanPayoffQuote,
  UpdateLoanDto,
  LoanReceipt,
} from '@inversiones/shared';

export interface LoanListClient {
  id: number;
  firstName: string;
  lastName: string;
  identification: string | null;
  phone?: string | null;
  altPhone?: string | null;
  hasCard?: boolean;
  payrollDay?: string | null;
}

export interface LoanListProduct {
  id: string;
  name: string;
}

export interface LoanListPortfolio {
  id: string;
  name: string;
  color?: string | null;
  defaultPaymentMethod?: string | null;
}

export interface LoanUserSummary {
  id: string;
  name: string;
}

export interface LoanListItem {
  id: string;
  loanNumber: number;
  clientId: number;
  productId: string;
  principal: number;
  interestRate: number;
  interestType: string;
  totalAmount: number;
  paymentFreq: string;
  term: number;
  startDate: string;
  endDate: string | null;
  status: string;
  collectionStatus: 'CURRENT' | 'UPCOMING' | 'PENDING' | 'LATE' | 'EXPIRED';
  balance: number;
  notes: string | null;
  createdAt: string;
  paidInstallments: number;
  totalInstallments: number;
  paymentProgress: number;
  nextPaymentDate: string | null;
  lateFeeEnabled?: boolean;
  lateFeeMode?: 'PER_INSTALLMENT' | 'DAILY';
  lateFeeCalculation?: 'PERCENTAGE' | 'AMOUNT';
  lateFeeValue?: number;
  lateFeeGraceDays?: number;
  closingFeeAmount?: number | null;
  closingFeeRate?: number | null;
  skipNonWorkingDays?: boolean;
  guarantorName?: string | null;
  guarantorIdentification?: string | null;
  guarantorPhone?: string | null;
  guarantorRelation?: string | null;
  writtenOffAt?: string | null;
  writtenOffReason?: string | null;
  collaterals?: LoanCollateralItem[];
  client: LoanListClient;
  product: LoanListProduct;
  portfolio: LoanListPortfolio | null;
  createdBy?: LoanUserSummary | null;
}

export interface PaginatedLoans {
  data: LoanListItem[];
  total: number;
  totalPrincipal: number;
}

export interface LoanScheduleItem {
  id: string;
  loanId: string;
  dueDate: string;
  amount: number;
  principalPart: number;
  interestPart: number;
  balanceAfter: number;
  status: string;
  paidDate: string | null;
  paidAmount: number | null;
}

export interface LoanDetailPayment {
  id: string;
  createdAt?: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string | null;
  reference: string | null;
  notes: string | null;
  affectsBalance?: boolean;
  receivedBy?: LoanUserSummary | null;
  allocations?: Array<{
    id: string;
    scheduleId: string;
    amount: number;
    type: string;
  }>;
}

export interface LoanCapitalMovement {
  id: string;
  loanId: string;
  amount: number;
  effectiveDate: string;
  notes: string | null;
  createdById: string;
  createdAt: string;
  createdBy?: LoanUserSummary | null;
}

export interface LoanCapitalAdditionResult extends LoanCapitalMovement {
  movementNumber?: number;
  previousPrincipal?: number;
  newPrincipal?: number;
  previousInstallment?: number;
  newInstallment?: number;
  preservedUnpaidCount?: number;
  nextAffectedDueDate?: string | null;
}

export interface LoanDetailLateFee {
  id: string;
  loanId: string;
  scheduleId: string;
  amount: number;
  calculatedDate: string;
  paid: boolean;
  paidAmount?: number;
  createdAt: string;
}

export interface LoanVoidedPayment {
  id: string;
  paymentId: string;
  amount: number;
  paymentDate: string | null;
  paymentMethod: string | null;
  reference: string | null;
  reason: string;
  voidedAt: string;
  voidedBy: { id: string; name: string } | null;
}

export interface LoanDetail extends LoanListItem {
  graceDays?: number;
  schedule: LoanScheduleItem[];
  payments: LoanDetailPayment[];
  voidedPayments?: LoanVoidedPayment[];
  capitalMovements?: LoanCapitalMovement[];
  lateFees?: LoanDetailLateFee[];
  receipt?: LoanReceipt | null;
}

export interface CreatedLoan {
  id: string;
  clientId: number;
  loanNumber: number;
  receipt: LoanReceipt | null;
}

export async function getLoans(
  status?: string,
  search?: string,
  take = 50,
  skip = 0,
  sort?: 'recent' | 'oldest' | 'amount_desc' | 'amount_asc' | 'urgent',
  paymentDay?: number,
  portfolioId?: string,
  hasCard?: boolean,
): Promise<PaginatedLoans> {
  const params: Record<string, string> = {};
  if (status) params.status = status;
  if (search) params.search = search;
  if (take !== 50) params.take = String(take);
  if (skip > 0) params.skip = String(skip);
  if (sort && sort !== 'recent') params.sort = sort;
  if (paymentDay !== undefined && Number.isInteger(paymentDay) && paymentDay >= 1 && paymentDay <= 31) {
    params.paymentDay = String(paymentDay);
  }
  if (portfolioId) params.portfolioId = portfolioId;
  if (hasCard === true) params.hasCard = 'true';
  const { data } = await api.get<ApiResponse<PaginatedLoans>>('/loans', { params });
  return (data.data as PaginatedLoans) ?? { data: [], total: 0 };
}

export interface LoanPortfolioSummary {
  total: number;
  counts: Record<string, number>;
  active: number;
  principal: number;
  balance: number;
  risk: number;
  riskShare: number;
}

export async function getLoansSummary(): Promise<LoanPortfolioSummary> {
  const { data } = await api.get<ApiResponse<LoanPortfolioSummary>>('/loans/summary');
  return data.data as LoanPortfolioSummary;
}

export async function getGlobalLoanSummary(): Promise<LoanPortfolioSummary> {
  try {
    return await getLoansSummary();
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status;
    if (status !== 404 && status !== 501) throw error;
  }

  const items: LoanListItem[] = [];
  let expected = 0;
  do {
    const result = await getLoans(undefined, undefined, 100, items.length, 'recent');
    if (
      !Number.isFinite(result.total) ||
      (result.data.length === 0 && items.length < result.total)
    ) {
      throw new Error('Resumen incompleto');
    }
    expected = result.total;
    items.push(...result.data);
  } while (items.length < expected);
  if (new Set(items.map((item) => item.id)).size !== expected) {
    throw new Error('La cartera cambió durante la consulta');
  }
  return summarizePortfolio(items);
}

export async function getLoan(id: string): Promise<LoanDetail> {
  const { data } = await api.get<ApiResponse<LoanDetail>>(`/loans/${id}`);
  return data.data as LoanDetail;
}

export async function createLoan(dto: CreateLoanDto): Promise<CreatedLoan> {
  const { data } = await api.post<ApiResponse>('/loans', dto);
  return data.data as CreatedLoan;
}

export async function getLoanReceipt(loanId: string): Promise<LoanReceipt> {
  const { data } = await api.get<ApiResponse<LoanReceipt>>(`/loans/${loanId}/receipt`);
  return data.data as LoanReceipt;
}

export async function generateLoanReceipt(loanId: string): Promise<LoanReceipt> {
  const { data } = await api.post<ApiResponse<LoanReceipt>>(`/loans/${loanId}/receipt`);
  return data.data as LoanReceipt;
}

export async function getPayoffQuote(loanId: string, payoffDate: string): Promise<LoanPayoffQuote> {
  const { data } = await api.get<ApiResponse<LoanPayoffQuote>>(`/loans/${loanId}/payoff-quote`, {
    params: { payoffDate },
  });
  return data.data as LoanPayoffQuote;
}

export async function addLoanCapital(
  loanId: string,
  dto: AddLoanCapitalDto,
): Promise<LoanCapitalAdditionResult> {
  const { data } = await api.post<ApiResponse<LoanCapitalAdditionResult>>(
    `/loans/${loanId}/capital-additions`,
    dto,
  );
  return data.data as LoanCapitalAdditionResult;
}

export async function updateLoan(loanId: string, dto: UpdateLoanDto) {
  const { data } = await api.patch<ApiResponse>(`/loans/${loanId}`, dto);
  return data.data;
}

export async function deleteLoan(loanId: string): Promise<void> {
  await api.delete(`/loans/${loanId}`);
}

export async function addLoanCollateral(
  loanId: string,
  dto: CreateLoanCollateralDto,
): Promise<LoanCollateralItem> {
  const identifier = dto.serialOrPlate?.trim() || undefined;
  const payload = {
    type: dto.type,
    description: dto.description,
    ...(identifier ? { identifier } : {}),
    ...(dto.estimatedValue != null ? { estimatedValue: dto.estimatedValue } : {}),
    ...(dto.notes ? { notes: dto.notes } : {}),
  };
  const { data } = await api.post<ApiResponse<Record<string, unknown>>>(
    `/loans/${encodeURIComponent(loanId)}/collaterals`,
    payload,
  );
  const raw = (data.data ?? {}) as Record<string, unknown>;
  return {
    ...(raw as unknown as LoanCollateralItem),
    serialOrPlate:
      (raw.serialOrPlate as string | null | undefined) ??
      (raw.identifier as string | null | undefined) ??
      null,
  };
}

export async function removeLoanCollateral(loanId: string, collateralId: string): Promise<void> {
  await api.delete(
    `/loans/${encodeURIComponent(loanId)}/collaterals/${encodeURIComponent(collateralId)}`,
  );
}

export interface WriteOffLoanInput {
  reason: string;
}

export async function writeOffLoan(
  loanId: string,
  input: WriteOffLoanInput | string,
): Promise<LoanDetail> {
  const reason = typeof input === 'string' ? input : input.reason;
  const { data } = await api.post<ApiResponse<LoanDetail>>(
    `/loans/${encodeURIComponent(loanId)}/write-off`,
    { reason },
  );
  return data.data as LoanDetail;
}

export async function restoreWriteOffLoan(loanId: string): Promise<LoanDetail> {
  const { data } = await api.post<ApiResponse<LoanDetail>>(
    `/loans/${encodeURIComponent(loanId)}/restore-write-off`,
  );
  return data.data as LoanDetail;
}

export async function importLoans(payload: ImportLoansPayload): Promise<ImportLoansResult> {
  const { data } = await api.post<ApiResponse<ImportLoansResult>>('/loans/import', payload, {
    timeout: 120_000,
  });
  return data.data as ImportLoansResult;
}
