import { api } from '../api';
import type {
  ApiResponse,
  Client,
  ClientCardSummary,
  ClientDetail,
  CreateClientCardDto,
  CreateClientDto,
  ImportClientRowDto,
  ImportClientsResult,
  RevealClientCardPinResponse,
  UpdateClientCardDto,
} from '@inversiones/shared';

export type ClientListFilter = 'ALL' | 'CURRENT' | 'UPCOMING' | 'OVERDUE' | 'NO_LOANS' | 'NEW';

export type ClientCollectionStatus =
  | 'EXPIRED'
  | 'LATE'
  | 'PENDING'
  | 'UPCOMING'
  | 'CURRENT'
  | 'PAID'
  | 'NO_LOANS';

export interface ClientLoanStatusBreakdown {
  expired: number;
  late: number;
  pending: number;
  upcoming: number;
  current: number;
}

export type ClientListItem = Client & {
  activeLoans: number;
  balance: number;
  loanStatus: 'CURRENT' | 'UPCOMING' | 'OVERDUE' | 'NO_LOANS' | 'PAID';
  collectionStatus?: ClientCollectionStatus;
  loanStatusBreakdown?: ClientLoanStatusBreakdown;
  daysOverdue?: number;
  nextPaymentDate?: string | null;
  portfolioName?: string | null;
  punctualityScore?: number | null;
  payrollDay?: string | null;
  cards?: ClientCardSummary[];
};

export type UpdateClientInput = Partial<CreateClientDto> & {
  payrollDay?: string | null;
  cards?: ClientCardSummary[];
};

export interface PaginatedClients {
  data: ClientListItem[];
  total: number;
  stats?: {
    total: number;
    active: number;
    current: number;
    upcoming?: number;
    overdue: number;
    withoutLoans: number;
    recent: number;
    previousRecent: number;
  };
}

export interface ClientRiskAlert {
  code:
    | 'SHARED_PHONE'
    | 'SHARED_ADDRESS'
    | 'GUARANTOR_RISK'
    | 'WRITTEN_OFF_HISTORY'
    | 'ACTIVE_OVERDUE'
    | 'BROKEN_PROMISES'
    | 'HIGH_EXPOSURE';
  severity: 'MEDIUM' | 'HIGH';
  message: string;
}

export interface ClientPaymentBehavior {
  sampleSize: number;
  avgDaysOffset: number | null;
  typicalPayDay: number | null;
  earlyCount: number;
  onTimeCount: number;
  lateCount: number;
  summary: string;
}

export interface ClientCreditMetrics {
  totalLoans: number;
  activeLoans: number;
  paidLoans: number;
  writtenOffLoans: number;
  overdueLoans: number;
  currentExposure: number;
  creditLimit: number | null;
  availableCredit: number | null;
  paidInstallments: number;
  onTimeInstallments: number;
  onTimeRatePct: number | null;
  brokenPromisesCount: number;
  suggestedMaxAmount: number | null;
  suggestedMaxInstallment: number | null;
}

export interface ClientIntelligenceReport {
  clientId: number;
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  trafficLight: 'GREEN' | 'YELLOW' | 'RED';
  headline: string;
  metrics: ClientCreditMetrics;
  paymentBehavior: ClientPaymentBehavior;
  riskAlerts: ClientRiskAlert[];
}

export async function getClients(
  search?: string,
  take = 50,
  skip = 0,
  filter: ClientListFilter = 'ALL',
): Promise<PaginatedClients> {
  const params: Record<string, string> = {};
  if (search) params.search = search;
  if (take !== 50) params.take = String(take);
  if (skip > 0) params.skip = String(skip);
  if (filter !== 'ALL') params.filter = filter;
  const { data } = await api.get<ApiResponse<PaginatedClients>>('/clients', { params });
  return (data.data as PaginatedClients) ?? { data: [], total: 0 };
}

export async function getClient(id: number | string): Promise<ClientDetail> {
  const { data } = await api.get<ApiResponse<ClientDetail>>(`/clients/${id}`);
  return data.data as ClientDetail;
}

export async function getClientIntelligence(id: number): Promise<ClientIntelligenceReport> {
  const { data } = await api.get<ApiResponse<ClientIntelligenceReport>>(
    `/clients/${id}/intelligence`,
  );
  return data.data as ClientIntelligenceReport;
}

export async function getClientBasic(id: number | string): Promise<Client> {
  const { data } = await api.get<ApiResponse<Client>>(`/clients/basic/${id}`);
  return data.data as Client;
}

export async function createClient(dto: CreateClientDto): Promise<Client> {
  const { data } = await api.post<ApiResponse<Client>>('/clients', dto);
  return data.data as Client;
}

export async function updateClient(id: number | string, dto: UpdateClientInput): Promise<Client> {
  const { data } = await api.patch<ApiResponse<Client>>(`/clients/${id}`, dto);
  return data.data as Client;
}

export async function deleteClient(id: number | string): Promise<void> {
  await api.delete(`/clients/${id}`);
}

export async function addClientCard(
  clientId: number,
  input: CreateClientCardDto,
): Promise<ClientCardSummary> {
  const { data } = await api.post<ApiResponse<ClientCardSummary>>(`/clients/${clientId}/cards`, input);
  return data.data as ClientCardSummary;
}

export async function updateClientCard(
  clientId: number,
  cardId: string,
  input: UpdateClientCardDto,
): Promise<ClientCardSummary> {
  const { data } = await api.patch<ApiResponse<ClientCardSummary>>(
    `/clients/${clientId}/cards/${cardId}`,
    input,
  );
  return data.data as ClientCardSummary;
}

export async function revealClientCardPin(
  clientId: number,
  cardId: string,
  accessPin: string,
): Promise<RevealClientCardPinResponse> {
  const { data } = await api.post<ApiResponse<RevealClientCardPinResponse>>(
    `/clients/${clientId}/cards/${cardId}/reveal-pin`,
    { accessPin },
  );
  return data.data as RevealClientCardPinResponse;
}

export async function removeClientCard(clientId: number, cardId: string): Promise<void> {
  await api.delete(`/clients/${clientId}/cards/${cardId}`);
}

export async function importClients(clients: ImportClientRowDto[]): Promise<ImportClientsResult> {
  const { data } = await api.post<ApiResponse<ImportClientsResult>>(
    '/clients/import',
    { clients },
    { timeout: 120_000 },
  );
  return data.data as ImportClientsResult;
}
