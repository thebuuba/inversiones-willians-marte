import { api } from '../api';
import type {
  AddInvestorCapitalDto,
  ApiResponse,
  CreateInvestorInvestmentDto,
  InvestorInvestmentDetail,
  InvestorInvestmentSummary,
  ScheduleInvestorWithdrawalDto,
  UpdateInvestorInvestmentDto,
  WithdrawInvestorCapitalDto,
} from '@inversiones/shared';

export type WithdrawInvestmentCapitalPayload = WithdrawInvestorCapitalDto;
export type UpdateInvestmentPayload = UpdateInvestorInvestmentDto;
export type ScheduleInvestmentWithdrawalPayload = ScheduleInvestorWithdrawalDto;

export async function createInvestment(
  investorId: string,
  dto: CreateInvestorInvestmentDto,
): Promise<InvestorInvestmentDetail> {
  const { data } = await api.post<ApiResponse<InvestorInvestmentDetail>>(
    `/investors/${investorId}/investments`,
    dto,
  );
  return data.data as InvestorInvestmentDetail;
}

export async function getInvestorInvestments(investorId: string): Promise<InvestorInvestmentSummary[]> {
  const { data } = await api.get<ApiResponse<InvestorInvestmentSummary[]>>(
    `/investors/${investorId}/investments`,
  );
  return data.data ?? [];
}

export async function getInvestment(investmentId: string): Promise<InvestorInvestmentDetail> {
  const { data } = await api.get<ApiResponse<InvestorInvestmentDetail>>(
    `/investments/${investmentId}`,
  );
  return data.data as InvestorInvestmentDetail;
}

export async function addInvestmentCapital(
  investmentId: string,
  dto: AddInvestorCapitalDto,
): Promise<InvestorInvestmentDetail> {
  const { data } = await api.post<ApiResponse<InvestorInvestmentDetail>>(
    `/investments/${investmentId}/capital-additions`,
    dto,
  );
  return data.data as InvestorInvestmentDetail;
}

export async function withdrawInvestmentCapital(
  investmentId: string,
  dto: WithdrawInvestmentCapitalPayload,
): Promise<InvestorInvestmentDetail> {
  const { data } = await api.post<ApiResponse<InvestorInvestmentDetail>>(
    `/investments/${investmentId}/capital-withdrawals`,
    dto,
  );
  return data.data as InvestorInvestmentDetail;
}

export async function updateInvestment(
  investmentId: string,
  dto: UpdateInvestmentPayload,
): Promise<InvestorInvestmentDetail> {
  const { data } = await api.patch<ApiResponse<InvestorInvestmentDetail>>(
    `/investments/${investmentId}`,
    dto,
  );
  return data.data as InvestorInvestmentDetail;
}

export async function scheduleInvestmentWithdrawal(
  investmentId: string,
  dto: ScheduleInvestmentWithdrawalPayload,
): Promise<InvestorInvestmentDetail> {
  const { data } = await api.patch<ApiResponse<InvestorInvestmentDetail>>(
    `/investments/${investmentId}/scheduled-withdrawal`,
    dto,
  );
  return data.data as InvestorInvestmentDetail;
}

export async function cancelScheduledInvestmentWithdrawal(
  investmentId: string,
): Promise<InvestorInvestmentDetail> {
  const { data } = await api.delete<ApiResponse<InvestorInvestmentDetail>>(
    `/investments/${investmentId}/scheduled-withdrawal`,
  );
  return data.data as InvestorInvestmentDetail;
}
