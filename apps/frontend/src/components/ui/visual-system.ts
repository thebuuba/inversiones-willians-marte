import type { PermissionKey } from '@inversiones/shared';
import { loanStatusVisuals } from '@/lib/loan-status-visuals';

/** Approved client-header interaction; compose with a color variant for buttons and links. */
export const actionMotionClass =
  'transition-all duration-150 ease-out hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:translate-y-0 disabled:shadow-none disabled:pointer-events-none aria-disabled:translate-y-0 aria-disabled:shadow-none aria-disabled:pointer-events-none motion-reduce:translate-y-0 motion-reduce:transition-none';

export const roundActionClass =
  `inline-flex size-11 shrink-0 items-center justify-center rounded-full ${actionMotionClass}`;

export const roundActionTones = {
  call: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  message: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  statement: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  credit: 'bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300',
  edit: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  delete: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
} as const;

export const buttonVariants = {
  primary: `bg-action-primary text-action-foreground hover:bg-action-primary-hover ${actionMotionClass}`,
  secondary: `bg-surface-muted text-text-primary hover:bg-primary-soft ${actionMotionClass}`,
  outline: `border border-border text-text-primary hover:bg-primary-soft ${actionMotionClass}`,
  ghost: `text-text-secondary hover:bg-primary-soft ${actionMotionClass}`,
  danger: `bg-state-danger text-text-inverse hover:opacity-90 ${actionMotionClass}`,
  soft: `border border-primary-border bg-primary-soft text-primary hover:bg-primary-border ${actionMotionClass}`,
} as const;

export const buttonSizes = {
  compact: 'h-9 px-4 text-xs',
  default: 'h-11 px-6 text-sm',
  comfortable: 'h-12 px-7 text-sm',
} as const;

export const controlDensities = {
  compact: 'h-[42px] rounded-control-compact px-3 text-sm',
  default: 'h-11 rounded-control px-4 text-sm',
  comfortable: 'h-[52px] rounded-control-comfortable px-4 text-sm',
} as const;

export const statusTones = {
  success: loanStatusVisuals.CURRENT.badgeClassName,
  pending: loanStatusVisuals.PENDING.badgeClassName,
  warning: loanStatusVisuals.LATE.badgeClassName,
  danger: loanStatusVisuals.EXPIRED.badgeClassName,
  info: loanStatusVisuals.PAID.badgeClassName,
  neutral: 'bg-state-neutral-bg text-state-neutral',
} as const;

export const statusToneDots = {
  success: loanStatusVisuals.CURRENT.dotClassName,
  pending: loanStatusVisuals.PENDING.dotClassName,
  warning: loanStatusVisuals.LATE.dotClassName,
  danger: loanStatusVisuals.EXPIRED.dotClassName,
  info: loanStatusVisuals.PAID.dotClassName,
  neutral: 'bg-state-neutral-dot',
} as const;

export type StatusTone = keyof typeof statusTones;

export const statusToneMap: Record<string, StatusTone> = {
  active: 'success',
  activo: 'success',
  'al día': 'success',
  'a tiempo': 'success',
  approved: 'success',
  aprobado: 'success',
  aprobada: 'success',
  success: 'success',
  overdue: 'danger',
  atrasado: 'warning',
  atrasada: 'warning',
  vencido: 'danger',
  vencida: 'danger',
  rejected: 'danger',
  rechazado: 'danger',
  rechazada: 'danger',
  danger: 'danger',
  pending: 'pending',
  pendiente: 'pending',
  paused: 'warning',
  pausado: 'warning',
  review: 'warning',
  'en revisión': 'warning',
  info: 'info',
  paid: 'info',
  saldado: 'info',
  saldada: 'info',
  pagado: 'info',
  pagada: 'info',
  terminado: 'info',
  inactive: 'neutral',
  inactivo: 'neutral',
  withdrawn: 'neutral',
  retirado: 'neutral',
  default: 'neutral',
  neutral: 'neutral',
};

export function getStatusTone(status?: string): StatusTone {
  return statusToneMap[status?.trim().toLowerCase() ?? 'default'] ?? 'neutral';
}

export const navItems: ReadonlyArray<{
  href: string;
  label: string;
  icon:
    | 'home'
    | 'users'
    | 'landmark'
    | 'calendar-check'
    | 'credit-card'
    | 'inbox'
    | 'receipt-text'
    | 'wallet'
    | 'trending-up'
    | 'briefcase'
    | 'bar-chart-3'
    | 'settings';
  requiredAnyPermissions: readonly PermissionKey[];
}> = [
  { href: '/inicio', label: 'Inicio', icon: 'home', requiredAnyPermissions: ['dashboard.view', 'reports.viewOperational'] },
  { href: '/clientes', label: 'Clientes', icon: 'users', requiredAnyPermissions: ['clients.view'] },
  { href: '/prestamos', label: 'Préstamos', icon: 'landmark', requiredAnyPermissions: ['loans.view'] },
  { href: '/cobranza', label: 'Cobranza', icon: 'calendar-check', requiredAnyPermissions: ['collections.view'] },
  { href: '/nomina', label: 'Nómina', icon: 'credit-card', requiredAnyPermissions: ['payroll.view'] },
  { href: '/solicitudes', label: 'Solicitudes', icon: 'inbox', requiredAnyPermissions: ['requests.view'] },
  { href: '/recibos', label: 'Recibos', icon: 'receipt-text', requiredAnyPermissions: ['payments.view'] },
  { href: '/caja', label: 'Caja', icon: 'wallet', requiredAnyPermissions: ['cash.view'] },
  { href: '/inversionistas', label: 'Inversionistas', icon: 'trending-up', requiredAnyPermissions: ['investors.view'] },
  { href: '/carteras', label: 'Carteras', icon: 'briefcase', requiredAnyPermissions: ['portfolios.view'] },
  { href: '/reportes', label: 'Reportes', icon: 'bar-chart-3', requiredAnyPermissions: ['reports.viewOperational', 'reports.viewFinancial'] },
  { href: '/configuracion', label: 'Configuración', icon: 'settings', requiredAnyPermissions: ['users.manage', 'settings.manage', 'backup.manage'] },
] as const;
