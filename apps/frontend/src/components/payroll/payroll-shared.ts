import type { PayrollQueueClient } from '@inversiones/shared';
import { printHtmlDocument } from '@/lib/print-document';

export const QUEUE_GRID =
  'grid-cols-1 gap-3 lg:grid-cols-[32px_minmax(175px,1.2fr)_minmax(150px,0.95fr)_minmax(170px,1.05fr)_minmax(145px,0.85fr)_minmax(165px,auto)] lg:items-center lg:gap-4';

export const MONEY_PREFIX_CLASS = 'text-[0.78em] font-semibold opacity-70';

export const STATUS_VISUALS = {
  PENDING_COLLECTION: {
    label: 'Pendiente',
    className: 'bg-state-warning-bg text-state-warning',
  },
  PENDING_CHANGE: {
    label: 'Sobrante pendiente',
    className: 'bg-amber-400/20 text-amber-800 dark:text-amber-300',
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
