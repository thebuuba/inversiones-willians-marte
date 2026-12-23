import type { PayrollQueueClient } from '@inversiones/shared';

export const QUEUE_GRID =
  'grid-cols-1 gap-3 lg:grid-cols-[38px_minmax(175px,1.15fr)_minmax(160px,1fr)_minmax(215px,1.35fr)_minmax(145px,0.85fr)_minmax(155px,auto)] lg:items-center lg:gap-4';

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

export function openPrintWindow(html: string): boolean {
  if (typeof window === 'undefined') return false;
  const win = window.open('', '_blank', 'width=420,height=680');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  window.setTimeout(() => win.print(), 350);
  return true;
}
