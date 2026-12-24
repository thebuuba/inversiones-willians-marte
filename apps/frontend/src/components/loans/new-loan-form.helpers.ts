export type LoanCalculationFields = {
  amount: string;
  interestRate: string;
  term: string;
  termUnit: LoanTermUnit;
  amortizationType: string;
  paymentFrequency: string;
  firstPaymentDate: string;
  customPayment?: string;
};

export type AmortizationType = 'SIMPLE' | 'INDEFINITE' | 'NO_INTEREST';
export type LoanAmortizationType = AmortizationType;
export type LoanTermUnit = 'months' | 'fortnights' | 'weeks';
export type LoanPaymentFrequency = 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY';

export interface SeasonalTargetOption {
  id: string;
  label: string;
  isoDate: string;
  termCount: number;
}

export interface SeasonalPortfolioPlan {
  kind: 'REGALIA' | 'SUELDO_14';
  targetYear: number;
  defaultTargetIsoDate: string;
  defaultTermCount: number;
  options: SeasonalTargetOption[];
}

export function countRemainingInstallments(schedule: ReadonlyArray<{ status: string }>): number {
  return schedule.filter(({ status }) => status !== 'PAID' && status !== 'CANCELLED').length;
}

export function parseNumber(value: string): number {
  const parsed = Number(value.replace(/[^\d.]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parseStrictNumber(value: string): number | null {
  const trimmedValue = value.trim();
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(trimmedValue)) return null;

  const parsed = Number(trimmedValue);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeLoanTerm(term: string, _termUnit: LoanTermUnit): number {
  void _termUnit;
  const parsedTerm = parseStrictNumber(term);
  if (parsedTerm === null) return 0;

  return Math.round(parsedTerm);
}

export function getPeriodicInterestRate(
  monthlyRate: number,
  frequency: LoanPaymentFrequency,
): number {
  if (frequency === 'FORTNIGHTLY') return monthlyRate / 2;
  if (frequency === 'WEEKLY') return monthlyRate / 4;
  return monthlyRate;
}

export function getMonthlyRateFromPeriodicRate(
  periodicRate: number,
  frequency: LoanPaymentFrequency,
): number {
  if (frequency === 'FORTNIGHTLY') return periodicRate * 2;
  if (frequency === 'WEEKLY') return periodicRate * 4;
  return periodicRate;
}

const SHORT_PERIOD_DAYS: Record<LoanPaymentFrequency | 'DAILY', number> = {
  DAILY: 1,
  WEEKLY: 7,
  FORTNIGHTLY: 15,
  MONTHLY: 30,
};

function parseIsoDateUtcMillis(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const millis = Date.UTC(year, month - 1, day);
  const date = new Date(millis);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return millis;
}

function addOnePaymentInterval(isoDate: string, frequency: LoanPaymentFrequency): string {
  const date = parseIsoDate(isoDate);
  if (!date) return isoDate;
  if (frequency === 'MONTHLY') return toIsoDate(addMonthsPreservingEndOfMonth(date, 1));
  if (frequency === 'FORTNIGHTLY') return toIsoDate(addFortnightByMonthHalves(date, 1));
  const next = new Date(date);
  next.setDate(date.getDate() + 7);
  return toIsoDate(next);
}

export function getNextPaymentIsoDate(
  startDateIso: string,
  frequency: LoanPaymentFrequency,
): string {
  return addOnePaymentInterval(startDateIso, frequency);
}

export function getPreviousPaymentIsoDate(
  firstPaymentDateIso: string,
  frequency: LoanPaymentFrequency,
): string {
  const date = parseIsoDate(firstPaymentDateIso);
  if (!date) return firstPaymentDateIso;

  if (frequency === 'MONTHLY') {
    return toIsoDate(addMonthsPreservingEndOfMonth(date, -1));
  }

  if (frequency === 'FORTNIGHTLY') {
    const year = date.getFullYear();
    const month = date.getMonth();
    const day = date.getDate();
    if (day > 15) {
      return toIsoDate(buildLocalDate(year, month, day - 15));
    }
    const prevYear = month === 0 ? year - 1 : year;
    const prevMonth = month === 0 ? 11 : month - 1;
    return toIsoDate(buildLocalDate(prevYear, prevMonth, day + 15));
  }

  const next = new Date(date);
  next.setDate(date.getDate() - 7);
  return toIsoDate(next);
}

export interface ShortFirstPeriodInterest {
  eligible: boolean;
  elapsedDays: number;
  periodDays: number;
  dailyInterest: number;
  proratedInterest: number;
  nextRegularDate: string;
}

export function calculateShortFirstPeriodInterest(params: {
  principal: number;
  monthlyRate: number;
  paymentFrequency: LoanPaymentFrequency;
  startDate: string;
  firstPaymentDate: string;
  amortizationType: LoanAmortizationType;
}): ShortFirstPeriodInterest {
  const {
    principal,
    monthlyRate,
    paymentFrequency,
    startDate,
    firstPaymentDate,
    amortizationType,
  } = params;
  const startUtc = parseIsoDateUtcMillis(startDate);
  const firstUtc = parseIsoDateUtcMillis(firstPaymentDate);
  const elapsedDays =
    startUtc === null || firstUtc === null
      ? 0
      : Math.max(0, Math.floor((firstUtc - startUtc) / 86_400_000));
  const periodDays = SHORT_PERIOD_DAYS[paymentFrequency] ?? 30;
  const eligible =
    amortizationType !== 'NO_INTEREST' &&
    principal > 0 &&
    monthlyRate > 0 &&
    elapsedDays > 0 &&
    elapsedDays < periodDays;
  const periodicRate = getPeriodicInterestRate(monthlyRate, paymentFrequency) / 100;
  const dailyInterest = eligible
    ? Math.round((principal * periodicRate / periodDays) * 100) / 100
    : 0;
  const proratedInterest = eligible
    ? Math.max(100, roundToNearestHundred(principal * periodicRate * (elapsedDays / periodDays)))
    : 0;

  return {
    eligible,
    elapsedDays,
    periodDays,
    dailyInterest,
    proratedInterest,
    nextRegularDate: addOnePaymentInterval(firstPaymentDate, paymentFrequency),
  };
}

export function formatSolvedInterestRate(rate: number): string {
  return String(Math.round(rate * 100) / 100);
}

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseIsoDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day)
    return null;
  return date;
}

function addMonthsPreservingEndOfMonth(date: Date, months: number): Date {
  const day = date.getDate();
  const next = new Date(date.getFullYear(), date.getMonth() + months, day);
  if (next.getDate() !== day) next.setDate(0);
  return next;
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function buildLocalDate(year: number, month: number, day: number): Date {
  return new Date(year, month, Math.min(day, daysInMonth(year, month)));
}

function addFortnightByMonthHalves(date: Date, fortnights: number): Date {
  let year = date.getFullYear();
  let month = date.getMonth();
  const day = date.getDate();

  if (day <= 15) {
    month += Math.floor(fortnights / 2);
    const targetDay = fortnights % 2 === 0 ? day : day + 15;
    return buildLocalDate(year, month, targetDay);
  }

  const firstHalfDay = day - 15;
  const monthOffset = Math.ceil(fortnights / 2);
  month += monthOffset;
  const targetDay = fortnights % 2 === 1 ? firstHalfDay : day;
  year += Math.floor(month / 12);
  month %= 12;

  return buildLocalDate(year, month, targetDay);
}

export function getInstallmentIsoDate(
  firstPaymentDate: string,
  installmentNumber: number,
  frequency: LoanPaymentFrequency,
): string {
  const start = parseIsoDate(firstPaymentDate);
  if (!start || installmentNumber <= 0) return firstPaymentDate || '—';

  const offset = installmentNumber - 1;
  if (frequency === 'MONTHLY') return toIsoDate(addMonthsPreservingEndOfMonth(start, offset));
  if (frequency === 'FORTNIGHTLY') return toIsoDate(addFortnightByMonthHalves(start, offset));

  const next = new Date(start);
  next.setDate(start.getDate() + offset * 7);
  return toIsoDate(next);
}

type SeasonalTargetDefinition = Omit<SeasonalTargetOption, 'termCount'>;

function buildSeasonalTargetDefinitions(
  kind: SeasonalPortfolioPlan['kind'],
  targetYear: number,
): SeasonalTargetDefinition[] {
  if (kind === 'REGALIA') {
    return [
      { id: 'dec-5', label: `5 dic ${targetYear}`, isoDate: `${targetYear}-12-05` },
      { id: 'dec-15', label: `15 dic ${targetYear}`, isoDate: `${targetYear}-12-15` },
      { id: 'dec-20', label: `20 dic ${targetYear}`, isoDate: `${targetYear}-12-20` },
    ];
  }

  return [
    { id: 'nov-15', label: `15 nov ${targetYear}`, isoDate: `${targetYear}-11-15` },
    { id: 'nov-30', label: `30 nov ${targetYear}`, isoDate: `${targetYear}-11-30` },
    { id: 'dec-5', label: `5 dic ${targetYear}`, isoDate: `${targetYear}-12-05` },
    { id: 'dec-15', label: `15 dic ${targetYear}`, isoDate: `${targetYear}-12-15` },
  ];
}

export function buildSeasonalPortfolioPlan(params: {
  kind: SeasonalPortfolioPlan['kind'];
  startDate: string;
  firstPaymentDate?: string;
  paymentFrequency: LoanPaymentFrequency;
}): SeasonalPortfolioPlan {
  const referenceStartDate = parseIsoDate(params.startDate)
    ? params.startDate
    : new Date().toISOString().slice(0, 10);
  const startYear = Number(referenceStartDate.slice(0, 4));
  const cutoff = params.kind === 'REGALIA' ? `${startYear}-12-05` : `${startYear}-12-15`;
  let targetYear = referenceStartDate > cutoff ? startYear + 1 : startYear;
  let definitions = buildSeasonalTargetDefinitions(params.kind, targetYear).filter(
    ({ isoDate }) => isoDate > referenceStartDate,
  );

  if (definitions.length === 0) {
    targetYear += 1;
    definitions = buildSeasonalTargetDefinitions(params.kind, targetYear).filter(
      ({ isoDate }) => isoDate > referenceStartDate,
    );
  }

  const firstPaymentDateIsValid =
    params.firstPaymentDate !== undefined &&
    parseIsoDate(params.firstPaymentDate) !== null &&
    params.firstPaymentDate > referenceStartDate;
  const firstDate = firstPaymentDateIsValid
    ? params.firstPaymentDate!
    : addOnePaymentInterval(referenceStartDate, params.paymentFrequency);
  const options = definitions.map<SeasonalTargetOption>((definition) => {
    let termCount = 1;
    if (firstDate <= definition.isoDate) {
      for (let installmentNumber = 1; installmentNumber <= 120; installmentNumber += 1) {
        if (
          getInstallmentIsoDate(firstDate, installmentNumber, params.paymentFrequency) >
          definition.isoDate
        ) {
          break;
        }
        termCount = installmentNumber;
      }
    }

    return { ...definition, termCount };
  });
  const defaultOption =
    params.kind === 'SUELDO_14'
      ? (options.find(({ id }) => id === 'dec-5') ?? options[0])
      : options[0];

  return {
    kind: params.kind,
    targetYear,
    defaultTargetIsoDate: defaultOption.isoDate,
    defaultTermCount: defaultOption.termCount,
    options,
  };
}

export function canCalculateLoan(fields: LoanCalculationFields): boolean {
  const amount = parseStrictNumber(fields.amount);
  const interestRate = parseStrictNumber(fields.interestRate);
  const term = normalizeLoanTerm(fields.term, fields.termUnit);
  const firstPaymentDate = fields.firstPaymentDate.trim();
  const parsedFirstPaymentDate = new Date(`${firstPaymentDate}T00:00:00Z`);
  const customPayment = parseStrictNumber(fields.customPayment ?? '');

  const isIndefinite = fields.amortizationType === 'INDEFINITE';
  const hasRateOrCustomPayment =
    (interestRate !== null && interestRate >= 0) || (customPayment !== null && customPayment > 0);

  return (
    amount !== null &&
    amount > 0 &&
    hasRateOrCustomPayment &&
    (isIndefinite || term > 0) &&
    fields.amortizationType.trim().length > 0 &&
    fields.paymentFrequency.trim().length > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(firstPaymentDate) &&
    !Number.isNaN(parsedFirstPaymentDate.getTime()) &&
    parsedFirstPaymentDate.toISOString().startsWith(firstPaymentDate)
  );
}

export function shouldShowCalculatedLoanActions(hasCalculated: boolean): boolean {
  return hasCalculated;
}

export function getLoanSummaryTotals(
  principal: number,
  totalInterest: number,
): { interest: number; total: number } {
  return { interest: totalInterest, total: principal + totalInterest };
}

export function solveRate(principal: number, payment: number, months: number): number {
  if (payment <= 0 || principal <= 0 || months <= 0 || payment * months <= principal) return 0;

  let low = 0.000001;
  let high = 0.5;

  while (high < 10) {
    const onePlusR_n = Math.pow(1 + high, months);
    const calcPayment = (principal * high * onePlusR_n) / (onePlusR_n - 1);
    if (calcPayment >= payment) break;
    high *= 2;
  }

  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    const onePlusR = 1 + mid;
    const onePlusR_n = Math.pow(onePlusR, months);
    const calcPayment = (principal * mid * onePlusR_n) / (onePlusR_n - 1);

    if (calcPayment > payment) {
      high = mid;
    } else {
      low = mid;
    }
  }

  return Math.round(((low + high) / 2) * 10000) / 10000;
}

export function solveMonthlyRateFromCustomPayment(params: {
  principal: number;
  customPayment: number;
  term: number;
  amortizationType: AmortizationType;
  paymentFrequency: LoanPaymentFrequency;
}): number | null {
  const { principal, customPayment, term, amortizationType, paymentFrequency } = params;
  if (
    !Number.isFinite(principal) ||
    principal <= 0 ||
    !Number.isFinite(customPayment) ||
    customPayment <= 0
  ) return null;

  if (amortizationType === 'NO_INTEREST') return 0;

  if (amortizationType === 'INDEFINITE') {
    const periodicRatePercent = (customPayment / principal) * 100;
    const monthlyRate = getMonthlyRateFromPeriodicRate(periodicRatePercent, paymentFrequency);
    return Math.round(monthlyRate * 100) / 100;
  }

  if (!Number.isFinite(term) || term <= 0) return null;
  if (customPayment * term < principal) return null;
  if (customPayment * term === principal) return 0;

  const periodicRatePercent = solveRate(principal, customPayment, term) * 100;
  if (periodicRatePercent <= 0) return null;

  const monthlyRate = getMonthlyRateFromPeriodicRate(periodicRatePercent, paymentFrequency);
  return Math.round(monthlyRate * 100) / 100;
}

export function roundToNearestHundred(value: number): number {
  return Math.round(value / 100) * 100;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundAllocation(value: number, payment: number): number {
  return Number.isInteger(payment) ? Math.round(value) : roundMoney(value);
}

function roundFinalPayment(principalPart: number, interestPart: number): number {
  const minimumRoundedPayment = Math.ceil(principalPart / 100) * 100;
  return Math.max(roundToNearestHundred(principalPart + interestPart), minimumRoundedPayment);
}

export function computeSchedule(
  principal: number,
  periodicRate: number,
  months: number,
  amortizationType: AmortizationType = 'SIMPLE',
  customPayment?: string,
) {
  if (months <= 0) {
    return { schedule: [], totalPayment: 0, totalPrincipal: 0, totalInterest: 0, payment: 0 };
  }

  const rate = periodicRate / 100;
  const useCustomPayment = customPayment && parseNumber(customPayment) > 0;

  if (amortizationType === 'NO_INTEREST') {
    const payment =
      months > 0
        ? principal >= 100
          ? Math.min(principal, Math.max(100, roundToNearestHundred(principal / months)))
          : roundMoney(principal / months)
        : 0;
    let balance = principal;
    const schedule: {
      number: number;
      payment: number;
      principal: number;
      interest: number;
      balance: number;
    }[] = [];

    for (let i = 1; i <= months; i++) {
      const princ = i === months ? balance : Math.min(payment, balance);
      balance -= princ;
      const rowPrincipal = roundMoney(princ);
      schedule.push({
        number: i,
        payment: rowPrincipal,
        principal: rowPrincipal,
        interest: 0,
        balance: roundMoney(Math.max(balance, 0)),
      });
    }

    return {
      schedule,
      totalPayment: roundMoney(principal),
      totalPrincipal: roundMoney(principal),
      totalInterest: 0,
      payment: roundMoney(payment),
    };
  }

  if (amortizationType === 'INDEFINITE') {
    const rawInterest = principal * rate;
    const roundedPayment = useCustomPayment
      ? roundMoney(parseNumber(customPayment))
      : rawInterest > 0
        ? Math.max(100, roundToNearestHundred(rawInterest))
        : 0;
    const schedule: {
      number: number;
      payment: number;
      principal: number;
      interest: number;
      balance: number;
    }[] = [
      {
        number: 1,
        payment: roundedPayment,
        principal: 0,
        interest: roundedPayment,
        balance: Math.round(principal * 100) / 100,
      },
    ];

    return {
      schedule,
      totalPayment: roundedPayment,
      totalPrincipal: 0,
      totalInterest: roundedPayment,
      payment: roundedPayment,
    };
  }

  if (useCustomPayment) {
    const payment = parseNumber(customPayment);
    let balance = principal;
    let totalInterest = 0;
    let totalPayment = 0;
    const schedule: {
      number: number;
      payment: number;
      principal: number;
      interest: number;
      balance: number;
    }[] = [];

    for (let i = 1; i < months; i++) {
      const interestDue = balance * rate;
      const interest = Math.min(payment, roundAllocation(interestDue, payment));
      const princ = Math.min(Math.max(payment - interest, 0), balance);
      const installmentPayment = interest + princ;
      balance -= princ;
      totalInterest += interest;
      totalPayment += installmentPayment;
      schedule.push({
        number: i,
        payment: roundMoney(installmentPayment),
        principal: roundMoney(princ),
        interest: roundMoney(interest),
        balance: roundMoney(Math.max(balance, 0)),
      });
    }

    const rawFinalInterest = roundAllocation(balance * rate, payment);
    const finalPrincipal = balance;
    const finalPayment = roundFinalPayment(finalPrincipal, rawFinalInterest);
    const finalInterest = finalPayment - finalPrincipal;
    totalInterest += finalInterest;
    totalPayment += finalPayment;
    schedule.push({
      number: months,
      payment: roundMoney(finalPayment),
      principal: roundMoney(finalPrincipal),
      interest: roundMoney(finalInterest),
      balance: 0,
    });

    return {
      schedule,
      totalPayment: roundMoney(totalPayment),
      totalPrincipal: roundMoney(principal),
      totalInterest: roundMoney(totalInterest),
      payment,
    };
  }

  const fixedInterest = principal * rate;
  const principalPartPerInstallment = principal / months;
  const rawPayment = principalPartPerInstallment + fixedInterest;
  const minimumPayment = Math.ceil(principalPartPerInstallment / 100) * 100;
  const payment = Math.max(roundToNearestHundred(rawPayment), minimumPayment);
  const regularPrincipalPart = roundMoney(principalPartPerInstallment);
  let balance = principal;
  let totalInterest = 0;
  const schedule: {
    number: number;
    payment: number;
    principal: number;
    interest: number;
    balance: number;
  }[] = [];

  for (let i = 1; i < months; i++) {
    const installmentInterest = roundMoney(payment - regularPrincipalPart);
    balance -= regularPrincipalPart;
    totalInterest += installmentInterest;
    schedule.push({
      number: i,
      payment: roundMoney(payment),
      principal: regularPrincipalPart,
      interest: installmentInterest,
      balance: roundMoney(Math.max(balance, 0)),
    });
  }

  const lastPrincipalPart = roundMoney(balance);
  const finalInterest = roundMoney(payment - lastPrincipalPart);
  totalInterest += finalInterest;
  schedule.push({
    number: months,
    payment: roundMoney(payment),
    principal: lastPrincipalPart,
    interest: finalInterest,
    balance: 0,
  });

  const totalPayment = Math.round((principal + totalInterest) * 100) / 100;
  return {
    schedule,
    totalPayment,
    totalPrincipal: principal,
    totalInterest: Math.round(totalInterest * 100) / 100,
    payment: Math.round(payment * 100) / 100,
  };
}

export interface LoanProductCandidate {
  id: string;
  name: string;
  interestType: string;
  minAmount?: number | string | null;
  maxAmount?: number | string | null;
  maxTerm?: number | null;
}

function toOptionalNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function matchesAmountRange(product: LoanProductCandidate, principal: number): boolean {
  const minAmount = toOptionalNumber(product.minAmount);
  const maxAmount = toOptionalNumber(product.maxAmount);
  return (
    (minAmount === null || minAmount <= principal) &&
    (maxAmount === null || maxAmount >= principal)
  );
}

function matchesTerm(product: LoanProductCandidate, term: number): boolean {
  const maxTerm = toOptionalNumber(product.maxTerm);
  return maxTerm === null || maxTerm >= term;
}

function interestTypeAlignmentRank(
  interestType: string,
  amortizationType?: AmortizationType,
): number {
  if (!amortizationType) return 0;
  const normalized = interestType.toUpperCase();
  if (amortizationType === 'SIMPLE') return normalized === 'FIXED' ? 2 : 0;
  if (amortizationType === 'INDEFINITE') {
    if (normalized === 'INDEFINITE') return 2;
    if (normalized === 'FIXED') return 1;
    return 0;
  }
  if (amortizationType === 'NO_INTEREST') {
    if (normalized === 'REDUCING') return 2;
    if (normalized === 'FIXED') return 1;
    return 0;
  }
  return 0;
}

function pickBestAlignedProduct<T extends LoanProductCandidate>(
  candidates: readonly T[],
  amortizationType?: AmortizationType,
): T {
  let best = candidates[0];
  let bestRank = interestTypeAlignmentRank(best.interestType, amortizationType);
  for (const product of candidates.slice(1)) {
    const rank = interestTypeAlignmentRank(product.interestType, amortizationType);
    if (rank > bestRank) {
      best = product;
      bestRank = rank;
    }
  }
  return best;
}

export function resolveMatchingLoanProduct<T extends LoanProductCandidate>(
  products: readonly T[],
  principal: number,
  term: number,
  amortizationType?: AmortizationType,
): T | null {
  if (products.length === 0) return null;

  const matching = products.filter(
    (product) => matchesAmountRange(product, principal) && matchesTerm(product, term),
  );

  if (matching.length > 0) {
    return pickBestAlignedProduct(matching, amortizationType);
  }

  const amountMatches = products.filter((product) => matchesAmountRange(product, principal));
  if (amountMatches.length > 0) {
    return pickBestAlignedProduct(amountMatches, amortizationType);
  }

  let smallest = products[0];
  let smallestMin = toOptionalNumber(smallest.minAmount) ?? 0;
  for (const product of products.slice(1)) {
    const minAmount = toOptionalNumber(product.minAmount) ?? 0;
    if (minAmount < smallestMin) {
      smallest = product;
      smallestMin = minAmount;
    }
  }
  return smallest;
}

const CREATE_LOAN_ERROR_FALLBACK =
  'No se pudo guardar el préstamo. Verifica los datos e inténtalo de nuevo.';

export function formatCreateLoanError(error: unknown): string {
  const payload = (
    error as
      | { response?: { data?: { message?: unknown; error?: unknown } } }
      | null
      | undefined
  )?.response?.data;
  const rawMessage = payload?.message ?? payload?.error;
  const message = Array.isArray(rawMessage)
    ? rawMessage.filter((item): item is string => typeof item === 'string').join(' ')
    : typeof rawMessage === 'string'
      ? rawMessage
      : '';

  if (!message) return CREATE_LOAN_ERROR_FALLBACK;

  const minMatch = message.match(/Principal is below minimum of ([\d.]+)/i);
  if (minMatch) {
    return `El monto mínimo permitido es RD$ ${Number(minMatch[1]).toLocaleString('es-DO')}.`;
  }

  const maxMatch = message.match(/Principal exceeds maximum of ([\d.]+)/i);
  if (maxMatch) {
    return `El monto máximo permitido es RD$ ${Number(maxMatch[1]).toLocaleString('es-DO')}.`;
  }

  const termMatch = message.match(/Term exceeds maximum of (\d+)/i);
  if (termMatch) {
    return `El plazo supera el máximo permitido de ${termMatch[1]} cuotas.`;
  }

  if (/Refinancing amount must equal/i.test(message)) {
    return 'El monto a refinanciar debe ser igual al saldo a liquidar.';
  }

  if (/Re-engagement amount must exceed/i.test(message)) {
    return 'El monto de reenganche debe ser mayor al saldo a liquidar.';
  }

  if (/Source loans must be active/i.test(message)) {
    return 'Los préstamos de origen deben estar activos para este cliente.';
  }

  return message;
}

export interface LoanQuickSuggestion {
  id: string;
  label: string;
  rate: number;
  term: number | null;
  installment: number;
  frequency: LoanPaymentFrequency;
  amortizationType: AmortizationType;
}

const QUICK_SUGGESTION_FREQUENCY_LABELS: Record<
  LoanPaymentFrequency,
  { unit: string; perLabel: string }
> = {
  MONTHLY: { unit: 'meses', perLabel: '/mes' },
  FORTNIGHTLY: { unit: 'quincenas', perLabel: '/qna' },
  WEEKLY: { unit: 'semanas', perLabel: '/sem' },
};

const QUICK_SUGGESTION_NO_INTEREST_TERMS: Record<LoanPaymentFrequency, number[]> = {
  MONTHLY: [3, 6, 12],
  FORTNIGHTLY: [4, 8, 12],
  WEEKLY: [4, 8, 16],
};

const QUICK_SUGGESTION_SIMPLE_TERMS: Record<LoanPaymentFrequency, number[]> = {
  MONTHLY: [6, 12, 18],
  FORTNIGHTLY: [6, 12, 18],
  WEEKLY: [8, 12, 16],
};

function calculateAmortization(
  principal: number,
  rate: number,
  term: number,
  amortizationType: AmortizationType,
  paymentFrequency: LoanPaymentFrequency,
) {
  return computeSchedule(
    principal,
    getPeriodicInterestRate(rate, paymentFrequency),
    term,
    amortizationType,
  );
}

export function buildLoanQuickSuggestions(params: {
  principal: number;
  amortizationType: AmortizationType;
  paymentFrequency: LoanPaymentFrequency;
  recommendedRate?: number;
}): LoanQuickSuggestion[] {
  if (!Number.isFinite(params.principal) || params.principal <= 0) return [];

  const baseRate = Math.max(4, Math.min(18, Math.round((params.recommendedRate ?? 8) * 2) / 2));
  const { unit, perLabel } = QUICK_SUGGESTION_FREQUENCY_LABELS[params.paymentFrequency];

  if (params.amortizationType === 'INDEFINITE') {
    const targetRates = Array.from(
      new Set([Math.max(4, baseRate - 2), baseRate, Math.min(20, baseRate + 2)]),
    );
    const usedInstallments = new Set<number>();
    return targetRates.map((rate) => {
      const raw =
        params.principal * (getPeriodicInterestRate(rate, params.paymentFrequency) / 100);
      let installment = Math.max(100, roundToNearestHundred(raw));
      while (usedInstallments.has(installment)) installment += 100;
      usedInstallments.add(installment);
      const effectiveRate =
        Math.abs(installment - raw) < 1e-6
          ? rate
          : (solveMonthlyRateFromCustomPayment({
              principal: params.principal,
              customPayment: installment,
              term: 1,
              amortizationType: 'INDEFINITE',
              paymentFrequency: params.paymentFrequency,
            }) ?? rate);
      return {
        id: `indefinite-${effectiveRate}-${installment}`,
        label: `${effectiveRate}% · RD$ ${installment.toLocaleString('es-DO')}${perLabel}`,
        rate: effectiveRate,
        term: null,
        installment,
        frequency: params.paymentFrequency,
        amortizationType: 'INDEFINITE',
      };
    });
  }

  if (params.amortizationType === 'NO_INTEREST') {
    const maxTerm = params.principal >= 100 ? Math.floor(params.principal / 100) : null;
    const terms = Array.from(
      new Set(
        QUICK_SUGGESTION_NO_INTEREST_TERMS[params.paymentFrequency]
          .map((term) => (maxTerm !== null ? Math.min(term, maxTerm) : term))
          .filter((term) => term > 0),
      ),
    );
    return terms.map((term) => {
      const installment =
        params.principal >= 100
          ? Math.min(
              params.principal,
              Math.max(100, roundToNearestHundred(params.principal / term)),
            )
          : Math.round(params.principal / term);
      return {
        id: `no-interest-${term}`,
        label: `${term} ${unit} · RD$ ${installment.toLocaleString('es-DO')} · 0%`,
        rate: 0,
        term,
        installment,
        frequency: params.paymentFrequency,
        amortizationType: 'NO_INTEREST',
      };
    });
  }

  const terms = QUICK_SUGGESTION_SIMPLE_TERMS[params.paymentFrequency];
  const rates = [Math.min(20, baseRate + 1), baseRate, Math.max(4, baseRate - 1)];
  return terms.map((term, index) => {
    const rate = rates[index] ?? baseRate;
    const installment = Math.round(
      calculateAmortization(
        params.principal,
        rate,
        term,
        'SIMPLE',
        params.paymentFrequency,
      ).payment,
    );
    return {
      id: `simple-${term}-${rate}`,
      label: `${term} ${unit} · RD$ ${installment.toLocaleString('es-DO')} · ${rate}%`,
      rate,
      term,
      installment,
      frequency: params.paymentFrequency,
      amortizationType: 'SIMPLE',
    };
  });
}
