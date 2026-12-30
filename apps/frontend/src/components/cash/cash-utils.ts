import type { CashLedgerMovement } from '@/lib/api/cash';
import { formatDop } from '@/lib/currency';

export function todayInOffice() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
}

export function toSentenceCase(value: string): string {
  return value.replace(
    /^(\s*)(\p{L})/u,
    (_, spaces: string, letter: string) => `${spaces}${letter.toLocaleUpperCase('es-DO')}`,
  );
}

const officeDateFormatter = new Intl.DateTimeFormat('es-DO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'America/Santo_Domingo',
});

const officeShortDateFormatter = new Intl.DateTimeFormat('es-DO', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'America/Santo_Domingo',
});

const officeTimeFormatter = new Intl.DateTimeFormat('es-DO', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'America/Santo_Domingo',
});

export function formatOfficeDate(date: string) {
  return officeDateFormatter.format(new Date(`${date}T12:00:00-04:00`));
}

export function formatOfficeShortDate(date: string) {
  return toSentenceCase(
    officeShortDateFormatter.format(new Date(`${date}T12:00:00-04:00`)).replace(/\./g, ''),
  );
}

export function formatOfficeTime(value: string) {
  return officeTimeFormatter.format(new Date(value));
}

export function dayNumber(date: string) {
  return date.slice(8, 10);
}

export function compactMoney(value: number) {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 999_500) return `${sign}RD$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}RD$${Math.round(abs / 1_000)}k`;
  return sign ? `${sign}${formatDop(abs)}` : formatDop(safe);
}

export const PAYMENT_METHODS = [
  'Efectivo',
  'Transferencia',
  'Cheque',
  'Tarjeta',
  'Sin especificar',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface PaymentMethodSummary {
  method: PaymentMethod;
  count: number;
  income: number;
  expense: number;
  net: number;
}

const PAYMENT_METHOD_CODES: Record<string, PaymentMethod> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  bank_transfer: 'Transferencia',
  bank_deposit: 'Transferencia',
  cheque: 'Cheque',
  check: 'Cheque',
  card: 'Tarjeta',
};

export function normalizePaymentMethod(method?: string | null): PaymentMethod {
  const value = method?.trim().toLowerCase();
  if (!value) return 'Sin especificar';
  const match = PAYMENT_METHODS.find((item) => item.toLowerCase() === value);
  return match ?? PAYMENT_METHOD_CODES[value] ?? 'Sin especificar';
}

export function groupMovementsByMethod(movements: CashLedgerMovement[]): PaymentMethodSummary[] {
  const summary: PaymentMethodSummary[] = PAYMENT_METHODS.map((method) => ({
    method,
    count: 0,
    income: 0,
    expense: 0,
    net: 0,
  }));
  const byMethod = new Map(summary.map((row) => [row.method, row]));

  for (const movement of movements) {
    if (!movement.affectsBalance) continue;
    const row = byMethod.get(normalizePaymentMethod(movement.paymentMethod));
    if (!row) continue;
    row.count += 1;
    if (movement.type === 'IN') {
      row.income += movement.amount;
      row.net += movement.amount;
    } else {
      row.expense += movement.amount;
      row.net -= movement.amount;
    }
  }

  return summary;
}
