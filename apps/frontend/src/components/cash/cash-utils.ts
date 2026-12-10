import type { CashLedgerMovement } from '@/lib/api/cash';
import { formatDop } from '@/lib/currency';

export function todayInOffice() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
}

export function formatOfficeDate(date: string) {
  return new Intl.DateTimeFormat('es-DO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Santo_Domingo',
  }).format(new Date(`${date}T12:00:00-04:00`));
}

export function formatOfficeTime(value: string) {
  return new Intl.DateTimeFormat('es-DO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'America/Santo_Domingo',
  }).format(new Date(value));
}

export function dayNumber(date: string) {
  return date.slice(8, 10);
}

export function compactMoney(value: number) {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  if (abs >= 1_000_000) return `RD$${(safe / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `RD$${Math.round(safe / 1_000)}k`;
  return formatDop(safe);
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

export function normalizePaymentMethod(method?: string | null): PaymentMethod {
  const value = method?.trim().toLocaleLowerCase('es');
  const match = PAYMENT_METHODS.find((item) => item.toLocaleLowerCase('es') === value);
  return match ?? 'Sin especificar';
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
