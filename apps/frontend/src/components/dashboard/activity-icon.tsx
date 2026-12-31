'use client';

import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  Banknote,
  CalendarClock,
  CheckSquare,
  ClipboardCheck,
  ClipboardX,
  CreditCard,
  FileText,
  FolderKanban,
  HandCoins,
  KeyRound,
  Landmark,
  Lock,
  PhoneCall,
  Receipt,
  RotateCcw,
  Settings,
  ShieldCheck,
  StickyNote,
  Trash2,
  TrendingDown,
  UserCog,
  UserPlus,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import type { AuditIconKind } from './dashboard-audit';
import { cn } from '@/lib/utils';

type IconTone =
  | 'emerald'
  | 'primary'
  | 'rose'
  | 'sky'
  | 'blue'
  | 'violet'
  | 'amber'
  | 'neutral';

const TONE_CLASSES: Record<'soft' | 'solid', Record<IconTone, string>> = {
  soft: {
    emerald: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    primary: 'bg-primary-soft text-primary',
    rose: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
    sky: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
    blue: 'bg-blue-500/12 text-blue-700 dark:text-blue-300',
    violet: 'bg-violet-500/12 text-violet-600 dark:text-violet-300',
    amber: 'bg-amber-400/20 text-amber-800 dark:text-amber-300',
    neutral: 'bg-surface-muted-ui text-text-secondary',
  },
  solid: {
    emerald: 'bg-action-primary text-action-foreground',
    primary: 'bg-action-primary text-action-foreground',
    rose: 'bg-rose-500 text-white',
    sky: 'bg-sky-500 text-white',
    blue: 'bg-blue-500 text-white',
    violet: 'bg-violet-500 text-white',
    amber: 'bg-amber-400 text-amber-950',
    neutral: 'bg-surface-muted-ui text-text-primary',
  },
};

export const ACTIVITY_ICON_CONFIG: Record<
  AuditIconKind,
  { icon: LucideIcon; tone: IconTone }
> = {
  payment: { icon: HandCoins, tone: 'emerald' },
  payment_void: { icon: RotateCcw, tone: 'rose' },
  loan: { icon: Banknote, tone: 'primary' },
  loan_write_off: { icon: AlertTriangle, tone: 'rose' },
  client_create: { icon: UserPlus, tone: 'sky' },
  client_edit: { icon: UserCog, tone: 'sky' },
  client_delete: { icon: UserX, tone: 'rose' },
  card: { icon: CreditCard, tone: 'violet' },
  pin: { icon: KeyRound, tone: 'amber' },
  investor: { icon: Landmark, tone: 'violet' },
  investor_withdrawal: { icon: TrendingDown, tone: 'rose' },
  investor_schedule: { icon: CalendarClock, tone: 'amber' },
  cash_in: { icon: ArrowDownLeft, tone: 'emerald' },
  cash_out: { icon: Receipt, tone: 'rose' },
  cash_transfer: { icon: ArrowLeftRight, tone: 'blue' },
  cash_session: { icon: Lock, tone: 'amber' },
  collection: { icon: PhoneCall, tone: 'amber' },
  request_approve: { icon: ClipboardCheck, tone: 'emerald' },
  request_reject: { icon: ClipboardX, tone: 'rose' },
  request: { icon: FileText, tone: 'blue' },
  payroll: { icon: CreditCard, tone: 'primary' },
  portfolio: { icon: FolderKanban, tone: 'primary' },
  document: { icon: FileText, tone: 'sky' },
  user_create: { icon: UserPlus, tone: 'violet' },
  user_role: { icon: ShieldCheck, tone: 'violet' },
  user_edit: { icon: UserCog, tone: 'violet' },
  task: { icon: CheckSquare, tone: 'amber' },
  note: { icon: StickyNote, tone: 'amber' },
  settings: { icon: Settings, tone: 'neutral' },
  delete: { icon: Trash2, tone: 'rose' },
  activity: { icon: Activity, tone: 'neutral' },
};

export function ActivityIconBadge({
  kind,
  variant = 'soft',
  className,
  iconClassName,
}: {
  kind: AuditIconKind;
  variant?: 'soft' | 'solid';
  className?: string;
  iconClassName?: string;
}) {
  const { icon: Icon, tone } = ACTIVITY_ICON_CONFIG[kind] ?? ACTIVITY_ICON_CONFIG.activity;

  return (
    <span
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-full',
        TONE_CLASSES[variant][tone],
        className,
      )}
    >
      <Icon className={cn('size-4', iconClassName)} aria-hidden="true" />
    </span>
  );
}
