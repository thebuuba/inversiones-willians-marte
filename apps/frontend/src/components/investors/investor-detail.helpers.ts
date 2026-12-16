import type {
  InvestorInvestmentDetail,
  InvestorInvestmentMovementItem,
  InvestorInvestmentSummary,
  InvestorPaymentItem,
} from '@inversiones/shared';

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const FULL_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

function parseUtcDate(value?: string | null): Date | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const datePrefix = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(trimmed);
  if (datePrefix) {
    const year = Number(datePrefix[1]);
    const month = Number(datePrefix[2]);
    const day = Number(datePrefix[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }
    return date;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
}

export interface MonthStripSlot {
  key: string;
  month: number;
  year: number;
  label: string;
  yearLabel?: string;
  status: 'paid' | 'pending' | 'upcoming' | 'inactive';
}

export function buildInvestmentMonthStrip(
  investment: InvestorInvestmentSummary,
  payments: InvestorPaymentItem[] = [],
  now: Date = new Date(),
): MonthStripSlot[] {
  const dueDate = parseUtcDate(investment.nextDueDate);
  let anchorYear: number;
  let anchorMonth: number;
  if (dueDate) {
    anchorYear = dueDate.getUTCFullYear();
    anchorMonth = dueDate.getUTCMonth() + 1;
  } else {
    const nextMonthDate = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
    );
    anchorYear = nextMonthDate.getUTCFullYear();
    anchorMonth = nextMonthDate.getUTCMonth() + 1;
  }

  const pendingSet = new Set<string>();
  for (const period of investment.pendingPeriods ?? []) {
    if (Number(period.balance ?? period.amount) > 0) {
      pendingSet.add(`${period.periodYear}-${period.periodMonth}`);
    }
  }

  const paidSet = new Set<string>();
  for (const payment of payments) {
    if (payment.allocations && payment.allocations.length > 0) {
      for (const allocation of payment.allocations) {
        paidSet.add(`${allocation.periodYear}-${allocation.periodMonth}`);
      }
    } else {
      paidSet.add(`${payment.periodYear}-${payment.periodMonth}`);
    }
  }

  const startDate = parseUtcDate(investment.startDate ?? investment.createdAt);
  const startYM = startDate
    ? startDate.getUTCFullYear() * 12 + (startDate.getUTCMonth() + 1)
    : null;

  const slots: MonthStripSlot[] = [];
  for (let index = 0; index < 12; index += 1) {
    const offset = index - 11;
    const slotDate = new Date(Date.UTC(anchorYear, anchorMonth - 1 + offset, 1));
    const year = slotDate.getUTCFullYear();
    const month = slotDate.getUTCMonth() + 1;
    const key = `${year}-${month}`;
    const label = MONTHS[month - 1];
    const yearLabel = month === 1 ? String(year) : undefined;

    let status: MonthStripSlot['status'];
    if (
      index === 11 &&
      investment.status === 'ACTIVE' &&
      !pendingSet.has(key) &&
      !paidSet.has(key)
    ) {
      status = 'upcoming';
    } else if (pendingSet.has(key)) {
      status = 'pending';
    } else if (paidSet.has(key)) {
      status = 'paid';
    } else if (startYM !== null && year * 12 + month < startYM) {
      status = 'inactive';
    } else if (
      index < 11 &&
      Number(investment.totalPaid ?? 0) > 0 &&
      payments.length === 0
    ) {
      status = 'paid';
    } else {
      status = 'inactive';
    }

    slots.push({ key, month, year, label, yearLabel, status });
  }

  return slots;
}

export interface InvestorHistoryEntry {
  id: string;
  kind: 'interest' | 'capital';
  direction: 'out' | 'in';
  title: string;
  investmentId: string;
  investmentCode: string;
  date: string;
  methodLabel: string;
  amount: number;
  payment?: InvestorPaymentItem;
  movement?: InvestorInvestmentMovementItem;
  investmentDetail?: InvestorInvestmentDetail;
  previousCapital?: number;
  previousMonthlyPayment?: number;
}

export function buildInvestorHistoryFeed(
  investments: InvestorInvestmentSummary[],
  detailsById: Record<string, InvestorInvestmentDetail | undefined>,
): InvestorHistoryEntry[] {
  const entries: InvestorHistoryEntry[] = [];

  for (const investment of investments) {
    const detail = detailsById[investment.id];

    for (const payment of detail?.payments ?? []) {
      entries.push({
        id: payment.id,
        kind: 'interest',
        direction: 'out',
        title: `Interés ${MONTHS[(payment.periodMonth - 1 + 12) % 12]} ${payment.periodYear}`,
        investmentId: investment.id,
        investmentCode: investment.code,
        date: payment.paymentDate || payment.createdAt,
        methodLabel: payment.paymentMethod?.trim() || 'Transferencia',
        amount: Number(payment.amount),
        payment,
        investmentDetail: detail,
      });
    }

    for (const movement of detail?.movements ?? []) {
      let direction: InvestorHistoryEntry['direction'];
      let title: string;
      if (movement.type === 'CAPITAL_ADDITION') {
        direction = 'in';
        title = 'Aporte de capital';
      } else if (movement.type === 'CAPITAL_WITHDRAWAL') {
        direction = 'out';
        title = 'Retiro de capital';
      } else {
        continue;
      }

      const currentCapital = Number(detail?.capital ?? investment.capital);
      const rate = Number(detail?.rate ?? investment.rate);
      const movementAmount = Number(movement.amount);
      const previousCapital =
        movement.type === 'CAPITAL_ADDITION'
          ? Math.max(0, currentCapital - movementAmount)
          : Math.max(0, currentCapital + movementAmount);
      const previousMonthlyPayment = Number(
        ((previousCapital * rate) / 100).toFixed(2),
      );

      entries.push({
        id: movement.id,
        kind: 'capital',
        direction,
        title,
        investmentId: investment.id,
        investmentCode: investment.code,
        date: movement.movementDate || movement.createdAt,
        methodLabel: movement.notes?.trim() || 'Capital',
        amount: movementAmount,
        movement,
        investmentDetail: detail,
        previousCapital,
        previousMonthlyPayment,
      });
    }
  }

  return entries.sort((a, b) => {
    const diff = Date.parse(b.date) - Date.parse(a.date);
    return Number.isNaN(diff) ? 0 : diff;
  });
}

export interface NextInvestorCutInfo {
  investmentId: string;
  code: string;
  day: number;
  monthYearShort: string;
  periodLabel: string;
  shortDateLabel: string;
  amount: number;
  daysUntil: number;
  countdownLabel: string;
}

export function getNextInvestorCut(
  investments: InvestorInvestmentSummary[],
  now: Date = new Date(),
): NextInvestorCutInfo | null {
  const candidates = investments
    .filter((investment) => investment.status === 'ACTIVE')
    .map((investment) => ({
      investment,
      dueDate: parseUtcDate(investment.nextDueDate),
    }))
    .filter(
      (
        entry,
      ): entry is { investment: InvestorInvestmentSummary; dueDate: Date } =>
        entry.dueDate !== null,
    )
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());

  const next = candidates[0];
  if (!next) {
    return null;
  }

  const day = next.dueDate.getUTCDate();
  const monthIndex = next.dueDate.getUTCMonth();
  const year = next.dueDate.getUTCFullYear();
  const daysUntil = Math.round(
    (Date.UTC(year, monthIndex, day) -
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) /
      86_400_000,
  );

  let countdownLabel: string;
  if (daysUntil < 0) {
    const count = Math.abs(daysUntil);
    countdownLabel = `hace ${count} ${count === 1 ? 'día' : 'días'}`;
  } else if (daysUntil === 0) {
    countdownLabel = 'hoy';
  } else if (daysUntil === 1) {
    countdownLabel = 'mañana';
  } else {
    countdownLabel = `en ${daysUntil} días`;
  }

  return {
    investmentId: next.investment.id,
    code: next.investment.code,
    day,
    monthYearShort: `${MONTHS[monthIndex].toUpperCase()} ${String(year).slice(-2)}`,
    periodLabel: `${MONTHS[monthIndex]} ${year}`,
    shortDateLabel: `${day} ${MONTHS[monthIndex].toLowerCase()}`,
    amount: Number(next.investment.monthlyPayment),
    daysUntil,
    countdownLabel,
  };
}

export function getInvestorCutDaysLabel(investments: InvestorInvestmentSummary[]): string {
  const days = new Set<number>();
  for (const investment of investments) {
    if (investment.status !== 'ACTIVE') {
      continue;
    }
    const date =
      parseUtcDate(investment.nextDueDate) ?? parseUtcDate(investment.startDate);
    if (date) {
      days.add(date.getUTCDate());
    }
  }

  const sortedDays = [...days].sort((a, b) => a - b);
  if (sortedDays.length === 0) {
    return 'Sin corte programado';
  }
  if (sortedDays.length === 1) {
    return `día ${sortedDays[0]} de cada mes`;
  }
  return `días ${sortedDays.slice(0, -1).join(', ')} y ${sortedDays[sortedDays.length - 1]} de cada mes`;
}

export function formatInvestorSince(dateStr?: string | null): string {
  const date = parseUtcDate(dateStr);
  if (!date) {
    return '';
  }
  return `${FULL_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
