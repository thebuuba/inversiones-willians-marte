import type { PayrollQueueClient } from '@inversiones/shared';
import { printHtmlDocument } from '@/lib/print-document';

export const QUEUE_GRID =
  'grid-cols-1 gap-3 px-4 py-2 pl-5 sm:grid-cols-2 sm:items-center xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.92fr)_minmax(0,1.38fr)_236px] xl:gap-4';

export const MONEY_PREFIX_CLASS = 'text-[0.78em] font-semibold opacity-70';

export const STATUS_VISUALS = {
  PENDING_COLLECTION: {
    label: 'Pendiente',
    className: 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  },
  PENDING_CHANGE: {
    label: 'Sobrante pendiente',
    className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  },
  COMPLETED: {
    label: 'Completado',
    className: 'bg-state-success-bg text-state-success',
  },
  SKIPPED: {
    label: 'No pagó',
    className: 'bg-surface-muted-ui text-text-muted',
  },
} as const;

export const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export const MONTHS_FULL = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

const PERIOD_MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DOMINICAN_TZ = 'America/Santo_Domingo';

function formatYearMonthInTimeZone(date: Date, timeZone: string): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(date);
    const year = parts.find((part) => part.type === 'year')?.value;
    const month = parts.find((part) => part.type === 'month')?.value;
    if (year && month) {
      const candidate = `${year}-${month}`;
      if (PERIOD_MONTH_RE.test(candidate)) return candidate;
    }
  } catch {
    // Fallback to local calendar date below
  }
  return null;
}

export function currentPeriodMonth(): string {
  const now = new Date();
  const zoned = formatYearMonthInTimeZone(now, DOMINICAN_TZ);
  if (zoned) return zoned;
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftPeriodMonth(periodMonth: string, deltaMonths: number): string {
  const match = PERIOD_MONTH_RE.exec(periodMonth);
  const base = match ? periodMonth : currentPeriodMonth();
  const [yearStr, monthStr] = base.split('-');
  const totalMonths = Number(yearStr) * 12 + (Number(monthStr) - 1) + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (((totalMonths % 12) + 12) % 12) + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}`;
}

export function formatPeriodMonthLabel(periodMonth: string): string {
  const match = PERIOD_MONTH_RE.exec(periodMonth);
  if (!match) return periodMonth;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const monthName = MONTHS_FULL[monthIndex];
  return monthName ? `${monthName} ${year}` : periodMonth;
}

export function formatPayrollMonthLabel(periodMonth?: string | null): string {
  if (!periodMonth) return '';
  return formatPeriodMonthLabel(periodMonth);
}

export function isFuturePayrollMonth(periodMonth?: string | null): boolean {
  if (!periodMonth || !PERIOD_MONTH_RE.test(periodMonth)) return false;
  const current = new Date()
    .toLocaleDateString('en-CA', { timeZone: DOMINICAN_TZ })
    .slice(0, 7);
  if (!PERIOD_MONTH_RE.test(current)) return periodMonth > currentPeriodMonth();
  return periodMonth > current;
}

export function formatLoanInterestTypeLabel(interestType?: string | null): string {
  switch (interestType) {
    case 'FLAT':
    case 'FIXED':
      return 'Tasa fija';
    case 'INDEFINITE':
      return 'Indefinido';
    case 'REDUCING':
      return 'Disminuyendo';
    case 'COMPOUND':
      return 'Compuesto';
    default:
      return interestType || 'Préstamo';
  }
}

export function formatLoanFrequencyLabel(paymentFreq?: string | null): string {
  switch (paymentFreq) {
    case 'MONTHLY':
      return 'Mensual';
    case 'BIWEEKLY':
      return 'Quincenal';
    case 'WEEKLY':
      return 'Semanal';
    case 'DAILY':
      return 'Diario';
    case 'QUARTERLY':
      return 'Trimestral';
    default:
      return paymentFreq || '';
  }
}

export function deriveRunPeriodMonth(run: {
  periodMonth?: string | null;
  createdAt: string;
}): string {
  if (run.periodMonth && PERIOD_MONTH_RE.test(run.periodMonth)) {
    return run.periodMonth;
  }
  const parsed = new Date(run.createdAt);
  if (!Number.isNaN(parsed.getTime())) {
    const zoned = formatYearMonthInTimeZone(parsed, DOMINICAN_TZ);
    if (zoned) return zoned;
  }
  const slice = run.createdAt.slice(0, 7);
  if (PERIOD_MONTH_RE.test(slice)) return slice;
  return currentPeriodMonth();
}

export function defaultBatchDateForMonth(periodMonth: string): string {
  if (periodMonth === currentPeriodMonth()) return todayIso();
  return PERIOD_MONTH_RE.test(periodMonth) ? `${periodMonth}-25` : todayIso();
}

export function buildMonthPickerOptions(
  centerMonth: string,
): Array<{ value: string; label: string }> {
  const base = PERIOD_MONTH_RE.test(centerMonth) ? centerMonth : currentPeriodMonth();
  const options: Array<{ value: string; label: string }> = [];
  for (let offset = 6; offset >= -12; offset -= 1) {
    const value = shiftPeriodMonth(base, offset);
    options.push({ value, label: formatPeriodMonthLabel(value) });
  }
  return options;
}

export const EMPTY_QUEUE: PayrollQueueClient[] = [];

export function formatShortIsoDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return iso;
  const monthLabel = MONTHS_SHORT[month - 1]?.toLowerCase();
  if (!monthLabel) return iso;
  return `${day} ${monthLabel} ${year}`;
}

export function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function clientFullName(client: Pick<PayrollQueueClient, 'firstName' | 'lastName'>): string {
  return `${client.firstName} ${client.lastName}`.trim();
}

export function getInitials(client: Pick<PayrollQueueClient, 'firstName' | 'lastName'>): string {
  return `${client.firstName.charAt(0)}${client.lastName.charAt(0)}`.toUpperCase() || 'CL';
}

export function suggestedRunTitle(cutDay: number | null): string {
  const now = new Date();
  const month = MONTHS_SHORT[now.getMonth()];
  return cutDay ? `Nómina ${cutDay} · ${month} ${now.getFullYear()}` : `Nómina · ${month} ${now.getFullYear()}`;
}

export function openPrintWindow(html: string, title?: string): boolean {
  return printHtmlDocument(html, title ? { title } : undefined);
}
