import type { UserRole } from './permissions.js';

export const LoanStatusEnum = {
  ACTIVE: 'ACTIVE',
  PAID: 'PAID',
  OVERDUE: 'OVERDUE',
  RESTRUCTURED: 'RESTRUCTURED',
  WRITTEN_OFF: 'WRITTEN_OFF',
} as const;
export type LoanStatus = (typeof LoanStatusEnum)[keyof typeof LoanStatusEnum];

export const LoanOperationTypeEnum = {
  NORMAL: 'NORMAL',
  REENGAGEMENT: 'REENGAGEMENT',
  REFINANCE: 'REFINANCE',
} as const;
export type LoanOperationType = (typeof LoanOperationTypeEnum)[keyof typeof LoanOperationTypeEnum];

export const InterestTypeEnum = {
  FLAT: 'FLAT',
  REDUCING: 'REDUCING',
  COMPOUND: 'COMPOUND',
  FIXED: 'FIXED',
  INDEFINITE: 'INDEFINITE',
} as const;
export type InterestType = (typeof InterestTypeEnum)[keyof typeof InterestTypeEnum];

export const PaymentFrequencyEnum = {
  DAILY: 'DAILY',
  WEEKLY: 'WEEKLY',
  BIWEEKLY: 'BIWEEKLY',
  MONTHLY: 'MONTHLY',
  QUARTERLY: 'QUARTERLY',
} as const;
export type PaymentFrequency = (typeof PaymentFrequencyEnum)[keyof typeof PaymentFrequencyEnum];

export const OFFICE_PAYMENT_METHODS = [
  'Efectivo',
  'Depósito bancario',
  'Tarjeta de crédito',
  'Cheque',
  'Otro',
] as const;
export type OfficePaymentMethod = (typeof OFFICE_PAYMENT_METHODS)[number];

export const ScheduleStatusEnum = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  PARTIAL: 'PARTIAL',
  OVERDUE: 'OVERDUE',
  CANCELLED: 'CANCELLED',
} as const;
export type ScheduleStatus = (typeof ScheduleStatusEnum)[keyof typeof ScheduleStatusEnum];

export const AllocationTypeEnum = {
  PRINCIPAL: 'PRINCIPAL',
  INTEREST: 'INTEREST',
  PENALTY: 'PENALTY',
} as const;
export type AllocationType = (typeof AllocationTypeEnum)[keyof typeof AllocationTypeEnum];

export const CollectionChannelEnum = {
  CALL: 'CALL',
  WHATSAPP: 'WHATSAPP',
  VISIT: 'VISIT',
  SMS: 'SMS',
  EMAIL: 'EMAIL',
  OTHER: 'OTHER',
} as const;
export type CollectionChannel = (typeof CollectionChannelEnum)[keyof typeof CollectionChannelEnum];

export const CollectionResultEnum = {
  CONTACTED: 'CONTACTED',
  NO_ANSWER: 'NO_ANSWER',
  WRONG_NUMBER: 'WRONG_NUMBER',
  PAYMENT_PROMISE: 'PAYMENT_PROMISE',
  EXTENSION_REQUEST: 'EXTENSION_REQUEST',
  DISPUTE: 'DISPUTE',
  REFUSED: 'REFUSED',
  OTHER: 'OTHER',
} as const;
export type CollectionResult = (typeof CollectionResultEnum)[keyof typeof CollectionResultEnum];

export const PaymentPromiseStatusEnum = {
  PENDING: 'PENDING',
  PARTIAL: 'PARTIAL',
  FULFILLED: 'FULFILLED',
  BROKEN: 'BROKEN',
  CANCELLED: 'CANCELLED',
} as const;
export type PaymentPromiseStatus =
  (typeof PaymentPromiseStatusEnum)[keyof typeof PaymentPromiseStatusEnum];

export interface CreateCollectionInteractionDto {
  clientId?: number;
  loanId?: string;
  channel: CollectionChannel;
  result: CollectionResult;
  notes: string;
  nextFollowUpDate?: string;
  nextFollowUpTime?: string;
  promiseAmount?: number;
  promiseDate?: string;
}

export interface CreateClientDto {
  firstName: string;
  lastName: string;
  phone?: string;
  altPhone?: string;
  email?: string;
  identification?: string;
  address?: string;
  city?: string;
  birthDate?: string;
  gender?: string;
  maritalStatus?: string;
  nationality?: string;
  dependents?: number;
  incomeType?: string;
  occupation?: string;
  workplace?: string;
  monthlyIncome?: number | null;
  workTenure?: string;
  guarantorName?: string;
  guarantorRelation?: string;
  guarantorPhone?: string;
  guarantorIdentification?: string;
  referenceName?: string;
  referencePhone?: string;
  tags?: string[];
  payrollDay?: string | null;
  photo?: string;
  notes?: string;
  creditLimit?: number | null;
  blacklisted?: boolean;
  blacklistReason?: string | null;
}

export interface Client extends CreateClientDto {
  id: number;
  createdById: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  cards?: ClientCardSummary[];
  _count?: { loans: number };
}

export interface ClientDetail extends Client {
  loans: LoanSummary[];
}

export interface LoanSummary {
  id: string;
  loanNumber: number;
  clientId: number;
  productId: string;
  principal: number;
  interestRate: number;
  interestType: InterestType;
  totalAmount: number;
  paymentFreq: PaymentFrequency;
  term: number;
  startDate: string;
  endDate?: string;
  status: LoanStatus;
  balance: number;
  notes?: string;
  closingFeeAmount?: number | null;
  skipNonWorkingDays?: boolean;
  guarantorName?: string | null;
  guarantorIdentification?: string | null;
  guarantorPhone?: string | null;
  guarantorRelation?: string | null;
  writtenOffAt?: string | null;
  writtenOffReason?: string | null;
  collaterals?: LoanCollateralItem[];
  product?: LoanProductSummary;
  portfolio?: {
    id: string;
    name: string;
    color?: string | null;
    defaultPaymentMethod?: string | null;
  } | null;
  schedule?: Array<{
    dueDate: string;
    status: ScheduleStatus;
    amount: number;
    paidAmount?: number | null;
  }>;
  _count?: { payments: number };
}

export interface LoanProductSummary {
  id: string;
  name: string;
  interestType: InterestType;
  interestRate: number;
  paymentFrequency: PaymentFrequency;
}

export interface CreateUserDto {
  name: string;
  username: string;
  password: string;
  role: UserRole;
}

export interface LoginDto {
  username: string;
  password: string;
}

export interface CreateLoanDto {
  clientId: number;
  productId: string;
  principal: number;
  interestRate?: number;
  term: number;
  startDate: string;
  firstPaymentDate?: string;
  notes?: string;
  portfolioId?: string;
  amortizationType?: InterestType;
  paymentFrequency?: PaymentFrequency;
  customPayment?: number;
  operationType?: LoanOperationType;
  sourceLoanIds?: string[];
  paidInstallments?: number;
  paidLateFee?: number;
  lateFeeEnabled?: boolean;
  lateFeeMode?: 'PER_INSTALLMENT' | 'DAILY';
  lateFeeCalculation?: 'PERCENTAGE' | 'AMOUNT';
  lateFeeValue?: number;
  lateFeeGraceDays?: number;
  generateReceipt?: boolean;
  prorateFirstPeriodInterest?: boolean;
  closingFeeAmount?: number;
  closingFeeRate?: number;
  skipNonWorkingDays?: boolean;
  overrideCreditLimit?: boolean;
  guarantorName?: string;
  guarantorIdentification?: string;
  guarantorPhone?: string;
  guarantorRelation?: string;
  collaterals?: CreateLoanCollateralDto[];
}

export interface LoanReceiptSnapshot {
  company: {
    name: string;
    taxId: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
  };
  client: {
    id: number;
    name: string;
    identification: string | null;
  };
  loan: {
    id: string;
    number: number;
    product: string;
    operationType: LoanOperationType;
    principal: number;
    disbursedAmount: number;
    paymentFrequency: PaymentFrequency;
    term: number;
    firstPaymentDate: string | null;
    installmentAmount?: number | null;
    interestType?: InterestType;
    purpose: string | null;
    createdAt: string;
  };
  issuance: {
    receiptNumber: number;
    issuedAt: string;
    generatedBy: string;
  };
}

export interface LoanReceipt {
  id: string;
  loanId: string;
  receiptNumber: number;
  snapshot: LoanReceiptSnapshot;
  generatedById: string;
  createdAt: string;
}

export interface UpdateLoanScheduleItemDto {
  id: string;
  dueDate: string;
  principalPart: number;
  interestPart: number;
  amount?: number;
}

export interface UpdateLoanDto {
  scheduleUpdates?: UpdateLoanScheduleItemDto[];
  notes?: string;
  status?: LoanStatus;
  portfolioId?: string | null;
  interestRate?: number;
  principal?: number;
  term?: number;
  customPayment?: number | null;
  paymentFrequency?: PaymentFrequency;
  startDate?: string;
  firstPaymentDate?: string;
  lateFeeEnabled?: boolean;
  lateFeeMode?: 'PER_INSTALLMENT' | 'DAILY';
  lateFeeCalculation?: 'PERCENTAGE' | 'AMOUNT';
  lateFeeValue?: number;
  lateFeeGraceDays?: number;
  guarantorName?: string | null;
  guarantorIdentification?: string | null;
  guarantorPhone?: string | null;
  guarantorRelation?: string | null;
  skipNonWorkingDays?: boolean;
}

export interface AddLoanCapitalDto {
  amount: number;
  effectiveDate: string;
  notes?: string;
}

export interface LoanCapitalMovement {
  id: string;
  loanId: string;
  amount: number;
  effectiveDate: string;
  notes: string | null;
  createdById: string;
  createdAt: string;
  createdBy?: { id: string; name: string } | null;
}

export interface LoanCapitalAdditionReceiptMeta {
  movementNumber: number;
  previousPrincipal: number;
  newPrincipal: number;
  previousInstallment: number;
  newInstallment: number;
  preservedUnpaidCount: number;
  nextAffectedDueDate: string;
}

export interface AddLoanCapitalResponse
  extends LoanCapitalMovement, LoanCapitalAdditionReceiptMeta {}

export type PayoffStrategy = 'FAIR_DAILY' | 'PROTECTED_MINIMUM' | 'CUSTOM_AGREED';

export interface LoanPayoffQuote {
  payoffDate: string;
  capitalOutstanding: number;
  earnedInterest: number;
  unearnedInterestDiscount: number;
  fees: number;
  totalToPay: number;
  dailyInterest: number;
  daysGenerated: number;
  elapsedLoanDays: number;
  totalPaidSoFar: number;
  originalPrincipal: number;
  remainingContractBalance: number;
  minInterestDays: number;
  protectedInterest: number;
  protectedTotalToPay: number;
  minimumSafeTotal: number;
  fairTotalToPay: number;
  recommendedStrategy: 'FAIR_DAILY' | 'PROTECTED_MINIMUM';
}

export const InvestorStatusEnum = {
  ACTIVE: 'ACTIVE',
  PAUSED: 'PAUSED',
  WITHDRAWN: 'WITHDRAWN',
} as const;
export type InvestorStatus = (typeof InvestorStatusEnum)[keyof typeof InvestorStatusEnum];

export const InvestorInvestmentStatusEnum = {
  ACTIVE: 'ACTIVE',
  PAUSED: 'PAUSED',
  CLOSED: 'CLOSED',
} as const;
export type InvestorInvestmentStatus =
  (typeof InvestorInvestmentStatusEnum)[keyof typeof InvestorInvestmentStatusEnum];

export const InvestorInvestmentPaymentStatusEnum = {
  PAID: 'PAID',
  SCHEDULED: 'SCHEDULED',
  UPCOMING: 'UPCOMING',
  PENDING: 'PENDING',
  OVERDUE: 'OVERDUE',
} as const;
export type InvestorInvestmentPaymentStatus =
  (typeof InvestorInvestmentPaymentStatusEnum)[keyof typeof InvestorInvestmentPaymentStatusEnum];

export const InvestorInvestmentMovementTypeEnum = {
  CAPITAL_ADDITION: 'CAPITAL_ADDITION',
  CAPITAL_WITHDRAWAL: 'CAPITAL_WITHDRAWAL',
} as const;
export type InvestorInvestmentMovementType =
  (typeof InvestorInvestmentMovementTypeEnum)[keyof typeof InvestorInvestmentMovementTypeEnum];

export interface CreateInvestorDto {
  name: string;
  email?: string;
  phone?: string;
  phone2?: string;
  cedula?: string;
  birthDate?: string;
  nationality?: string;
  type?: string;
  photo?: string;
  capital: number;
  monthlyPayment: number;
  rate: number;
  startDate?: string;
  term?: string;
  bank?: string;
  notes?: string;
}

export interface InvestorItem extends CreateInvestorDto {
  id: string;
  code: string;
  status: InvestorStatus;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  totalGainsPaid?: number;
  yearGainsPaid?: number;
  totalCapital?: number;
  totalMonthlyReturn?: number;
  activeInvestments?: number;
  investments?: InvestorInvestmentSummary[];
}

export interface CreateInvestorInvestmentDto {
  capital: number;
  monthlyPayment?: number;
  rate: number;
  startDate?: string;
  term?: string;
  notes?: string;
}

export interface AddInvestorCapitalDto {
  amount: number;
  movementDate: string;
  notes?: string;
  affectsBalance?: boolean;
}

export interface WithdrawInvestorCapitalDto {
  amount: number;
  movementDate: string;
  notes?: string;
  interestAmount?: number;
  paymentMethod?: string;
  reference?: string;
  requestId?: string;
  clearScheduledWithdrawal?: boolean;
  affectsBalance?: boolean;
}

export interface ScheduleInvestorWithdrawalDto {
  scheduledDate: string;
  amount: number;
  notes?: string;
}

export interface UpdateInvestorInvestmentDto {
  term?: string;
  notes?: string;
  status?: 'ACTIVE' | 'CLOSED';
  capital?: number;
  rate?: number;
  startDate?: string;
}

export interface InvestorInterestPeriod {
  periodMonth: number;
  periodYear: number;
  dueDate: string;
  amount: number;
  paidAmount: number;
  balance: number;
}
export interface InvestorInterestAllocation {
  periodMonth: number;
  periodYear: number;
  amount: number;
}
export interface InvestorInvestmentSummary {
  id: string;
  investorId: string;
  code: string;
  capital: number;
  monthlyPayment: number;
  rate: number;
  startDate?: string;
  term?: string;
  status: InvestorInvestmentStatus;
  notes?: string;
  scheduledWithdrawalDate?: string | null;
  scheduledWithdrawalAmount?: number | null;
  scheduledWithdrawalNotes?: string | null;
  scheduledWithdrawalCreatedAt?: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  nextDueDate?: string;
  currentPeriodMonth?: number;
  currentPeriodYear?: number;
  paymentStatus?: InvestorInvestmentPaymentStatus;
  currentPeriodBalance?: number;
  pendingAmount?: number;
  pendingMonths?: number;
  totalPaid?: number;
  pendingPeriods?: InvestorInterestPeriod[];
}

export interface InvestorInvestmentMovementItem {
  id: string;
  investmentId: string;
  type: InvestorInvestmentMovementType;
  amount: number;
  movementDate: string;
  notes?: string;
  affectsBalance?: boolean;
  createdById: string;
  createdBy?: { id: string; name: string };
  createdAt: string;
}

export interface InvestorInvestmentDetail extends InvestorInvestmentSummary {
  investor?: InvestorItem;
  payments?: InvestorPaymentItem[];
  movements?: InvestorInvestmentMovementItem[];
}

export interface CreateInvestorPaymentDto {
  requestId?: string;
  investorId?: string;
  investmentId?: string;
  amount: number;
  periodMonth: number;
  periodYear: number;
  paymentDate: string;
  paymentMethod?: string;
  reference?: string;
  notes?: string;
  allowCustomAmount?: boolean;
  affectsBalance?: boolean;
}

export interface InvestorPaymentItem {
  allocations?: InvestorInterestAllocation[];
  id: string;
  receiptNumber: number;
  investorId: string;
  investmentId?: string;
  amount: number;
  periodMonth: number;
  periodYear: number;
  paymentDate: string;
  paymentMethod?: string;
  reference?: string;
  notes?: string;
  affectsBalance?: boolean;
  receivedById: string;
  receivedBy?: { id: string; name: string };
  createdAt: string;
}

export interface CreateDocumentDto {
  clientId?: number;
  investorId?: string;
  loanId?: string;
  name: string;
  category: string;
  notes?: string;
}

export type DocumentType = 'cedula' | 'recibo' | 'acto_notarial' | 'otro';
export type DocumentProcessingStatus =
  | 'pending'
  | 'processed'
  | 'needs_review'
  | 'failed'
  | 'not_applicable';

export interface DocumentItem extends CreateDocumentDto {
  id: string;
  fileUrl?: string;
  fileSize?: number;
  mimeType?: string;
  originalFileUrl?: string;
  processedFileUrl?: string;
  documentType?: DocumentType;
  detectionConfidence?: number;
  processingStatus?: DocumentProcessingStatus;
  processingNotes?: string;
  uploadedById: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentCaptureSessionItem {
  token: string;
  clientId?: number | null;
  investorId?: string | null;
  clientName: string;
  ownerName?: string;
  ownerKind?: 'client' | 'investor';
  expiresAt: string;
  uploadCount?: number;
  maxUploads?: number;
}

export interface ClientPhotoCaptureSessionItem {
  token: string;
  clientId?: number;
  clientName: string;
  expiresAt: string;
  photoReady: boolean;
}

export const RequestStatusEnum = {
  PENDING: 'PENDING',
  UNDER_REVIEW: 'UNDER_REVIEW',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;
export type RequestStatus = (typeof RequestStatusEnum)[keyof typeof RequestStatusEnum];

export interface CreateRequestDto {
  firstName?: string | null;
  lastName?: string | null;
  identification?: string | null;
  phone?: string | null;
  amount?: number | null;
  description?: string | null;
  reference?: string | null;
  clientId?: number;
}

export type UpdateRequestDto = Omit<CreateRequestDto, 'clientId'>;

export interface LoanRequestItem extends Omit<
  CreateRequestDto,
  'firstName' | 'lastName' | 'amount'
> {
  id: string;
  code: string;
  firstName: string | null;
  lastName: string | null;
  amount: number | string | null;
  status: RequestStatus;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  createdByName?: string;
  client?: { id: number; firstName: string; lastName: string };
  photos?: { id: string; createdAt: string }[];
}

export type PaymentApplicationMode =
  | 'AUTOMATIC'
  | 'INSTALLMENT'
  | 'REDUCE_INSTALLMENT'
  | 'PAYOFF'
  | 'INTEREST_ONLY_SHIFT';

export interface CreatePaymentDto {
  loanId: string;
  clientId: number;
  amount: number;
  paymentDate: string;
  paymentMethod?: string;
  reference?: string;
  notes?: string;
  applicationMode?: PaymentApplicationMode;
  lateFeeOverride?: number | null;
  interestAmount?: number;
  principalAmount?: number;
  affectsBalance?: boolean;
  discountAmount?: number;
  discountReason?: string;
  accountId?: string;
  latitude?: number;
  longitude?: number;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export type GlobalSearchRole = 'CLIENT' | 'LOAN' | 'INVESTOR' | 'BORROWER';

export interface GlobalSearchResult {
  id: string;
  kind: 'CLIENT' | 'LOAN' | 'INVESTOR';
  title: string;
  description: string;
  href: string;
  roles: GlobalSearchRole[];
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  total: number;
  page: number;
  limit: number;
}

export const TaskPriorityEnum = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  URGENT: 'URGENT',
} as const;
export type TaskPriority = (typeof TaskPriorityEnum)[keyof typeof TaskPriorityEnum];

export const TaskStatusEnum = {
  PENDING: 'PENDING',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
} as const;
export type TaskStatus = (typeof TaskStatusEnum)[keyof typeof TaskStatusEnum];

export interface CreateTaskDto {
  title: string;
  description?: string;
  dueDate?: string;
  time?: string;
  priority?: TaskPriority;
  category?: string;
  assignedToId?: string;
}

export interface UpdateTaskDto {
  title?: string;
  description?: string;
  dueDate?: string;
  time?: string;
  priority?: TaskPriority;
  category?: string;
  status?: TaskStatus;
  assignedToId?: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description?: string | null;
  dueDate?: string | null;
  time?: string | null;
  priority: TaskPriority;
  category: string;
  status: TaskStatus;
  createdById: string;
  createdBy?: { id: string; name: string };
  assignedToId: string;
  assignedTo?: { id: string; name: string };
  clientId?: number | null;
  client?: {
    id: number;
    firstName: string;
    lastName: string;
    phone?: string | null;
    altPhone?: string | null;
  } | null;
  loanId?: string | null;
  collectionInteractionId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NotificationKind =
  | 'TASK'
  | 'COLLECTION'
  | 'INVESTOR_WITHDRAWAL'
  | 'INVESTOR_INTEREST'
  | 'PAYMENT_PROMISE'
  | 'LOAN_REQUEST'
  | 'PAYROLL_CHANGE';

export interface NotificationItem {
  key: string;
  kind: NotificationKind;
  title: string;
  description: string;
  href: string;
  createdAt: string;
  read: boolean;
  priority: TaskPriority;
}

export type PortfolioPolicyKind = 'REGALIA' | 'SUELDO_14' | 'FIXED_DATE' | 'REGULAR';

export interface PortfolioPolicy {
  kind: PortfolioPolicyKind;
  noLateFee: boolean;
  badgeLabel: string;
  maturitySummary: string | null;
}

function normalizePortfolioText(value?: string | null): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function inferDefaultPaymentMethodForPortfolio(
  portfolio?: {
    name?: string | null;
    description?: string | null;
    defaultPaymentMethod?: string | null;
  } | null,
): OfficePaymentMethod {
  const explicitMethod = portfolio?.defaultPaymentMethod?.trim();
  if (explicitMethod && (OFFICE_PAYMENT_METHODS as readonly string[]).includes(explicitMethod)) {
    return explicitMethod as OfficePaymentMethod;
  }

  const combined = `${normalizePortfolioText(portfolio?.name)} ${normalizePortfolioText(portfolio?.description)}`;
  if (/\bsin\s+tarjetas?\b/i.test(combined)) return 'Efectivo';
  if (/\b(cobros?\s*25|dia\s*25|del\s*25|con\s+tarjetas?|tarjetas?)\b/i.test(combined)) {
    return 'Tarjeta de crédito';
  }
  return 'Efectivo';
}

export function isNoLateFeePortfolio(
  portfolio?: { name?: string | null; description?: string | null } | null,
): boolean {
  if (!portfolio) return false;
  const combined = `${normalizePortfolioText(portfolio.name)} ${normalizePortfolioText(portfolio.description)}`;
  return /\b(regalia|sueldo\s*14|salario\s*13|salario\s*14|doble\s*sueldo|bonificacion|sin\s*mora|fecha\s*fija)\b/i.test(
    combined,
  );
}

export function getPortfolioPolicy(
  portfolio?: { name?: string | null; description?: string | null } | null,
): PortfolioPolicy {
  if (!portfolio) {
    return { kind: 'REGULAR', noLateFee: false, badgeLabel: 'Cartera regular', maturitySummary: null };
  }
  const combined = `${normalizePortfolioText(portfolio.name)} ${normalizePortfolioText(portfolio.description)}`;
  if (/\b(regalia|salario\s*13|doble\s*sueldo)\b/i.test(combined)) {
    return {
      kind: 'REGALIA',
      noLateFee: true,
      badgeLabel: 'Fecha fija · Sin mora',
      maturitySummary:
        'Regalía de diciembre (~5 dic, sin mora). Si no se salda en diciembre, las cuotas e intereses continúan.',
    };
  }
  if (/\b(sueldo\s*14|salario\s*14|bonificacion)\b/i.test(combined)) {
    return {
      kind: 'SUELDO_14',
      noLateFee: true,
      badgeLabel: 'Fecha fija · Sin mora',
      maturitySummary:
        'Sueldo 14 (nov–dic, sin mora). Si no se salda al cierre, las cuotas e intereses continúan.',
    };
  }
  if (/\b(sin\s*mora|fecha\s*fija)\b/i.test(combined)) {
    return {
      kind: 'FIXED_DATE',
      noLateFee: true,
      badgeLabel: 'Fecha fija · Sin mora',
      maturitySummary: 'Préstamos a fecha fija de cierre sin acumulación de mora.',
    };
  }
  return { kind: 'REGULAR', noLateFee: false, badgeLabel: 'Cartera regular', maturitySummary: null };
}

export type PayrollRunStatus = 'OPEN' | 'CLOSED';
export type PayrollEntryStatus = 'COLLECTED' | 'SKIPPED';
export type PayrollChangeStatus = 'NONE' | 'PENDING' | 'DELIVERED';
export type PayrollDayOption = '15' | '25' | '30' | '15_30';

export interface ClientCardSummary {
  id: string;
  clientId: number;
  bank: string;
  last4: string;
  label?: string | null;
  storageLocation?: string | null;
  inCustody: boolean;
  hasPin: boolean;
  active: boolean;
  createdAt: string;
}

export interface CreateClientCardDto {
  bank: string;
  last4: string;
  label?: string;
  storageLocation?: string;
  inCustody?: boolean;
  pin?: string;
}

export interface UpdateClientCardDto {
  bank?: string;
  label?: string | null;
  storageLocation?: string | null;
  inCustody?: boolean;
  pin?: string | null;
}

export interface RevealClientCardPinResponse {
  pin: string;
  bank: string;
  last4: string;
  expiresInSeconds: number;
}

export interface PayrollRunSummary {
  id: string;
  title: string;
  periodMonth?: string | null;
  cutDay?: number | null;
  portfolioId?: string | null;
  portfolioName?: string | null;
  portfolioColor?: string | null;
  status: PayrollRunStatus;
  notes?: string | null;
  createdAt: string;
  closedAt?: string | null;
  createdByName?: string;
  totalWithdrawn: number;
  totalApplied: number;
  pendingChangeTotal: number;
  deliveredChangeTotal: number;
  entriesCount: number;
  processedClientsCount: number;
  pendingChangeCount: number;
}

export interface PayrollEntryItem {
  id: string;
  runId: string;
  runTitle?: string;
  clientId: number;
  clientName: string;
  entryStatus: PayrollEntryStatus;
  cardId?: string | null;
  bankSnapshot?: string | null;
  cardLast4Snapshot?: string | null;
  withdrawnAmount: number;
  appliedTotal: number;
  changeAmount: number;
  changeStatus: PayrollChangeStatus;
  withdrawnDate: string;
  deliveredAt?: string | null;
  deliveredByName?: string | null;
  paymentIds: string[];
  notes?: string | null;
  createdByName?: string;
  createdAt: string;
}

export interface PayrollQueueLoan {
  id: string;
  loanNumber: number;
  status?: LoanStatus;
  balance: number;
  nextInstallmentAmount: number;
  overdueAmount: number;
  paidInRun: number;
  coveredInRun: boolean;
  interestType: InterestType;
  paymentFreq: PaymentFrequency;
  portfolioId?: string | null;
  portfolioName?: string | null;
  portfolioColor?: string | null;
}

export interface PayrollVoucherDraftItem {
  id: string;
  runId: string;
  clientId: number;
  cardId?: string | null;
  bankSnapshot?: string | null;
  last4Snapshot?: string | null;
  amount: number;
  scanCount: number;
  updatedAt: string;
}

export interface PayrollVoucherCaptureSessionItem {
  token: string;
  runId: string;
  runTitle: string;
  expiresAt: string;
  confirmedCount: number;
  hasGeminiApiKey: boolean;
}

export interface PayrollVoucherScanCandidate {
  clientId: number;
  clientName: string;
  cardId?: string | null;
  bank?: string | null;
  last4?: string | null;
  expectedTotal: number;
  existingDraftAmount: number;
  existingScanCount: number;
  matchRank: 'EXACT_BANK_AND_LAST4' | 'LAST4_ONLY' | 'MANUAL';
}

export interface PayrollVoucherScanResult {
  extracted: {
    bank: string | null;
    last4: string | null;
    withdrawnAmount: number | null;
    availableBalance: number | null;
    transactionDate: string | null;
    confidence: 'HIGH' | 'MEDIUM' | 'LOW';
    summary: string | null;
  };
  matchedCandidates: PayrollVoucherScanCandidate[];
  allRunClients: PayrollVoucherScanCandidate[];
}

export interface ConfirmPayrollVoucherDraftDto {
  clientId: number;
  amount: number;
  mode?: 'REPLACE' | 'ADD';
  cardId?: string | null;
  bankSnapshot?: string | null;
  last4Snapshot?: string | null;
}

export interface PayrollQueueClient {
  clientId: number;
  firstName: string;
  lastName: string;
  phone?: string | null;
  identification?: string | null;
  payrollDay?: string | null;
  cards: ClientCardSummary[];
  activeLoans: PayrollQueueLoan[];
  entries: PayrollEntryItem[];
  expectedTotal: number;
  remainingToCollect: number;
  withdrawnInRun: number;
  appliedInRun: number;
  externalAppliedInRun: number;
  pendingChangeInRun: number;
  deliveredChangeInRun: number;
  rowStatus: 'PENDING_COLLECTION' | 'PENDING_CHANGE' | 'COMPLETED' | 'SKIPPED';
  skipReason?: string | null;
  voucherDraft?: PayrollVoucherDraftItem | null;
}

export interface PayrollRunDetail {
  run: PayrollRunSummary;
  queue: PayrollQueueClient[];
  summary: {
    totalClients: number;
    processedClients: number;
    pendingClients: number;
    skippedClients: number;
    totalWithdrawn: number;
    totalApplied: number;
    pendingChangeCount: number;
    pendingChangeTotal: number;
    deliveredChangeTotal: number;
  };
}

export interface SkipPayrollClientDto {
  clientId: number;
  reason?: string;
  date?: string;
}

export interface CreatePayrollRunDto {
  title: string;
  periodMonth?: string | null;
  cutDay?: number | null;
  portfolioId?: string | null;
  notes?: string;
}

export interface EnsurePayrollMonthRunDto {
  periodMonth: string;
  portfolioId?: string | null;
  cutDay?: number | null;
}

export interface CreatePayrollEntryDto {
  clientId: number;
  cardId?: string | null;
  withdrawnAmount: number;
  withdrawnDate: string;
  loans: Array<{
    loanId: string;
    amount: number;
    applicationMode?: PaymentApplicationMode;
  }>;
  notes?: string;
}

// ---------------------------------------------------------------------------
// 5. Smart Lending Domain Constants & Extended Contracts
// ---------------------------------------------------------------------------

export const RD_BILL_DENOMINATIONS = [2000, 1000, 500, 200, 100, 50, 25, 10, 5, 1] as const;

export const CASH_EXPENSE_CATEGORIES = [
  'Alquiler',
  'Nómina',
  'Combustible',
  'Servicios',
  'Comisiones',
  'Papelería',
  'Bancos',
  'Mantenimiento',
  'Otros gastos',
] as const;

export type CollateralType =
  | 'VEHICLE'
  | 'PROPERTY'
  | 'APPLIANCE'
  | 'JEWELRY'
  | 'SALARY'
  | 'OTHER';

export const COLLATERAL_TYPE_LABELS: Record<CollateralType, string> = {
  VEHICLE: 'Vehículo',
  PROPERTY: 'Inmueble',
  APPLIANCE: 'Electrodoméstico',
  JEWELRY: 'Joyería',
  SALARY: 'Nómina / Salario',
  OTHER: 'Otra garantía',
};

export interface CreateLoanCollateralDto {
  type: CollateralType;
  description: string;
  serialOrPlate?: string | null;
  estimatedValue?: number | null;
  documentId?: string | null;
  notes?: string | null;
}

export interface LoanCollateralItem extends CreateLoanCollateralDto {
  id: string;
  loanId: string;
  createdAt: string;
  updatedAt?: string;
}

export type CashAccountType = 'CASH' | 'BANK';

export interface CashAccountItem {
  id: string;
  name: string;
  type: CashAccountType;
  bankName?: string | null;
  accountNumber?: string | null;
  balance: number;
  isDefault?: boolean;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type CashSessionStatus = 'OPEN' | 'CLOSED';

export interface CashSessionItem {
  id: string;
  date: string;
  accountId?: string | null;
  accountName?: string | null;
  status: CashSessionStatus;
  openingBalance: number;
  expectedClosingBalance: number;
  actualClosingBalance?: number | null;
  difference?: number | null;
  denominations?: Record<string, number> | null;
  notes?: string | null;
  openedById?: string;
  openedByName?: string | null;
  closedById?: string | null;
  closedByName?: string | null;
  openedAt: string;
  closedAt?: string | null;
}

export interface ProfitLossReport {
  from: string;
  to: string;
  interestCollected: number;
  lateFeesCollected: number;
  closingFeesCollected: number;
  otherIncome: number;
  totalIncome: number;
  investorInterestPaid: number;
  operatingExpenses: number;
  expensesByCategory: Record<string, number>;
  discountsGranted: number;
  writtenOffPrincipal: number;
  totalExpenses: number;
  netProfit: number;
}

export interface CashFlowProjectionDay {
  date: string;
  expectedInflows: number;
  expectedInvestorPayouts: number;
  expectedOutflows: number;
  netCashFlow: number;
  projectedBalance: number;
  installmentsCount: number;
}

export interface CashFlowProjectionReport {
  from: string;
  to: string;
  openingBalance: number;
  totalExpectedInflows: number;
  totalExpectedOutflows: number;
  projectedEndingBalance: number;
  days: CashFlowProjectionDay[];
}

export interface CollectorSettlementItem {
  collectorId: string;
  collectorName: string;
  paymentsCount: number;
  totalCollected: number;
  cashCollected: number;
  transferCollected: number;
  otherCollected: number;
  discountsGranted: number;
  expectedToHandIn: number;
}

export interface CollectorSettlementReport {
  date: string;
  from?: string;
  to?: string;
  totalCollected: number;
  totalExpectedToHandIn: number;
  collectors: CollectorSettlementItem[];
}

export interface ImportClientRowDto {
  firstName: string;
  lastName: string;
  identification?: string | null;
  phone?: string | null;
  altPhone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  birthDate?: string | null;
  gender?: string | null;
  nationality?: string | null;
  occupation?: string | null;
  workplace?: string | null;
  referenceName?: string | null;
  monthlyIncome?: number | null;
  creditLimit?: number | null;
  tags?: string[] | null;
  notes?: string | null;
}

export interface ImportClientsResult {
  total: number;
  imported: number;
  created?: number;
  skipped: number;
  errors: Array<{
    row: number;
    message: string;
    reason?: string;
    identification?: string | null;
  }>;
}

export interface ImportLoanRowDto {
  legacyLoanNumber?: string | null;
  clientFullName: string;
  clientIdentification?: string | null;
  clientPhone?: string | null;
  clientAltPhone?: string | null;
  clientEmail?: string | null;
  clientAddress?: string | null;
  interestType: 'INDEFINITE' | 'FIXED';
  paymentFrequency: PaymentFrequency;
  principal: number;
  remainingPrincipal?: number | null;
  remainingInterest?: number | null;
  remainingBalance?: number | null;
  monthlyInterestRate: number;
  installmentAmount: number;
  term: number;
  paidInstallments: number;
  pendingInstallments?: number | null;
  overdueDays?: number | null;
  pendingLateFee?: number | null;
  amountDueNow?: number | null;
  startDate: string;
  nextPaymentDate?: string | null;
  endDate?: string | null;
  createdAt?: string | null;
  lastPaymentDate?: string | null;
  lastPaymentAmount?: number | null;
  portfolioName?: string | null;
  guarantorName?: string | null;
  loanCategory?: string | null;
  notes?: string | null;
}

export interface ImportLoansPayload {
  loans: ImportLoanRowDto[];
  autoCreateClients?: boolean;
  autoCreatePortfolios?: boolean;
  skipDuplicates?: boolean;
}

export interface ImportLoansResult {
  total: number;
  imported: number;
  createdClients: number;
  createdPortfolios: number;
  skipped: number;
  errors: Array<{
    row: number;
    legacyLoanNumber?: string | null;
    clientFullName?: string | null;
    message: string;
  }>;
}

export * from './smart-lending.js';
export * from './permissions.js';
