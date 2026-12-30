'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  AlertTriangle,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coins,
  CreditCard,
  Download,
  Eye,
  HandCoins,
  LayoutGrid,
  List,
  Loader2,
  MessageCircle,
  Plus,
  Search,
  Upload,
  WalletCards,
  X,
} from 'lucide-react';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';

import { formatLoanCode } from '@/lib/codes';
import { getGlobalLoanSummary, getLoans, type LoanListItem } from '@/lib/api/loans';
import { getPortfolios } from '@/lib/api/portfolios';
import { useClientCache } from '@/lib/use-client-cache';
import { usePermissions } from '@/lib/use-permissions';
import { prefetchLoanDetail } from '@/lib/route-prefetch';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { formatShortDate } from '@/lib/date-format';
import { getLoanTypeLabel } from '@/lib/loan-type';
import { downloadWorkbookXlsx } from '@/lib/excel-io';
import { LoanQuickDrawer } from './loan-quick-drawer';
import { LoansImportModal } from './loans-import-modal';
import { QuickCollectLoanModal } from './quick-collect-loan-modal';
import {
  loanInitials,
  loanStatus,
  portfolioStatuses,
  summarizePortfolio,
} from './loan-cockpit.helpers';
import { LoanStatusBadge, RepaymentProgress } from './loan-cockpit-ui';

const statusFilters = ['Todos', 'En mora', ...portfolioStatuses.map((item) => item.filter)];
const sortOptions = ['Más recientes', 'Más urgentes', 'Mayor monto', 'Menor monto', 'Más antiguos'];
const paymentDayOptions = Array.from({ length: 31 }, (_, i) => i + 1);
const desktopGridColumns =
  'xl:grid-cols-[minmax(0,1.65fr)_minmax(125px,0.85fr)_minmax(125px,0.85fr)_minmax(140px,0.95fr)_auto]';

function parsePaymentDayParam(value: string | null): string {
  if (!value) return '';
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 31) return '';
  return String(parsed);
}

const avatarColors = [
  'bg-teal-500/15 text-teal-700 dark:text-teal-300',
  'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  'bg-amber-400/20 text-amber-700 dark:text-amber-300',
  'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
];

function getAvatarTone(name: string): string {
  return avatarColors[
    [...name].reduce((sum, character) => sum + character.charCodeAt(0), 0) % avatarColors.length
  ];
}

function getWhatsappDigits(phone?: string | null): string | null {
  const digits = phone?.replace(/\D/g, '') ?? '';
  if (!digits) return null;
  return digits.length === 10 ? `1${digits}` : digits;
}

function getCardLabel(payrollDay?: string | null): string {
  if (!payrollDay) return 'Tarjeta';
  return payrollDay === '15_30' ? 'Tarjeta · 15 y 30' : `Tarjeta · día ${payrollDay}`;
}

function getProgressTone(
  loan: LoanListItem,
  collectible: boolean,
): 'default' | 'warning' | 'danger' {
  if (!collectible) return 'default';
  if (loan.collectionStatus === 'EXPIRED') return 'danger';
  if (loan.collectionStatus === 'LATE') return 'warning';
  return 'default';
}

function PortfolioPill({
  portfolio,
}: {
  portfolio: NonNullable<LoanListItem['portfolio']>;
}) {
  const color = portfolio.color?.trim() ?? '';
  const hasValidColor = /^#[0-9a-f]{3,8}$/i.test(color);
  return (
    <span
      title={`Cartera ${portfolio.name}`}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
        hasValidColor
          ? ''
          : 'border-border-soft bg-surface-subtle text-text-secondary'
      }`}
      style={
        hasValidColor
          ? {
              backgroundColor: `${color}18`,
              borderColor: `${color}38`,
              color,
            }
          : undefined
      }
    >
      <span
        aria-hidden="true"
        className={`size-1.5 shrink-0 rounded-full ${hasValidColor ? '' : 'bg-primary'}`}
        style={hasValidColor ? { backgroundColor: color } : undefined}
      />
      <span className="truncate">{portfolio.name}</span>
    </span>
  );
}

function LoanSummary({
  summary,
  loading,
}: {
  summary: ReturnType<typeof summarizePortfolio> | null;
  loading: boolean;
}) {
  const recoveredPct =
    summary && summary.principal > 0 && summary.balance <= summary.principal
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(((summary.principal - summary.balance) / summary.principal) * 100),
          ),
        )
      : null;

  const healthSegments = summary
    ? [
        {
          label: 'Al día',
          count: summary.counts['Al día'] ?? 0,
          tone: 'bg-emerald-500',
        },
        {
          label: 'Próximos',
          count: summary.counts['Próximos'] ?? 0,
          tone: 'bg-sky-500',
        },
        {
          label: 'Atrasados',
          count: summary.counts['Atrasados'] ?? 0,
          tone: 'bg-amber-400',
        },
        {
          label: 'Vencidos',
          count: summary.counts['Vencidos'] ?? 0,
          tone: 'bg-rose-500',
        },
      ]
    : [];
  const healthTotal = healthSegments.reduce((sum, segment) => sum + segment.count, 0);

  const cards = [
    {
      label: 'Capital colocado',
      icon: Coins,
      tone: 'bg-primary text-text-inverse shadow-action',
      value: summary ? <ScaledMoney value={summary.principal} /> : '—',
      detail: summary
        ? recoveredPct !== null
          ? `${recoveredPct}% cobrado`
          : 'Capital activo'
        : null,
      showHealthStrip: false,
    },
    {
      label: 'Balance pendiente',
      icon: WalletCards,
      tone: 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25',
      value: summary ? <ScaledMoney value={summary.balance} /> : '—',
      detail: summary ? `en ${summary.active} activos` : null,
      showHealthStrip: false,
    },
    {
      label: 'Préstamos activos',
      icon: CheckCircle2,
      tone: 'bg-amber-400 text-amber-950 shadow-lg shadow-amber-400/25',
      value: summary?.active ?? '—',
      detail: summary ? `de ${summary.total} totales` : '—',
      showHealthStrip: true,
    },
    {
      label: 'En atraso / mora',
      icon: AlertTriangle,
      tone: 'bg-rose-500 text-white shadow-lg shadow-rose-500/25',
      value: summary?.risk ?? '—',
      detail: summary ? `${summary.riskShare.toFixed(1)}% de activos` : '—',
      showHealthStrip: false,
    },
  ];
  return (
    <section
      aria-label="Resumen de préstamos"
      aria-busy={loading}
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {cards.map(({ label, icon: Icon, tone, value, detail, showHealthStrip }) => (
        <div
          key={label}
          className="flex min-h-[92px] min-w-0 items-center gap-3.5 rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${tone}`}>
            <Icon aria-hidden="true" className="size-5" />
          </span>
          {loading ? (
            <div role="status" aria-label="Cargando resumen" className="min-w-0 flex-1 space-y-2">
              <SkeletonBone className="h-3 w-24 max-w-full" />
              <SkeletonBone className="h-5 w-32 max-w-full" />
            </div>
          ) : (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-text-muted">{label}</p>
              <p
                className={`mt-0.5 break-words text-[17px] font-bold leading-tight tracking-tight tabular-nums 2xl:text-[20px] ${
                  label === 'En atraso / mora' && summary && summary.risk > 0
                    ? 'text-state-danger'
                    : 'text-text-primary'
                }`}
              >
                {value}
              </p>
              {detail && (
                <p className="mt-1 text-[11px] font-medium text-text-muted tabular-nums">
                  {detail}
                </p>
              )}
              {showHealthStrip && healthTotal > 0 && (
                <div
                  aria-label="Distribución de préstamos activos"
                  className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle"
                >
                  {healthSegments
                    .filter((segment) => segment.count > 0)
                    .map((segment) => (
                      <span
                        key={segment.label}
                        title={`${segment.label}: ${segment.count}`}
                        className={`h-full transition-all ${segment.tone}`}
                        style={{ width: `${(segment.count / healthTotal) * 100}%` }}
                      />
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

function RichLoanRow({
  loan,
  onPreview,
  onQuickCollect,
  onNavigate,
  canCollect,
  highlighted = false,
}: {
  loan: LoanListItem;
  onPreview: (loan: LoanListItem, trigger: HTMLElement) => void;
  onQuickCollect: (loanId: string) => void;
  onNavigate: (loanId: string) => void;
  canCollect: boolean;
  highlighted?: boolean;
}) {
  const name = `${loan.client.firstName} ${loan.client.lastName}`.trim();
  const avatarTone = getAvatarTone(name);
  const collectible =
    loan.status !== 'PAID' && loan.status !== 'CANCELLED' && Number(loan.balance) > 0;
  const urgent =
    collectible && (loan.collectionStatus === 'LATE' || loan.collectionStatus === 'EXPIRED');
  const upcoming = collectible && loan.collectionStatus === 'UPCOMING';
  const whatsapp = getWhatsappDigits(loan.client.phone);
  const progressTone = getProgressTone(loan, collectible);
  const installmentsLabel =
    loan.interestType === 'INDEFINITE' ? '∞' : loan.totalInstallments;

  return (
    <li
      onMouseEnter={() => prefetchLoanDetail(loan.id)}
      onFocus={() => prefetchLoanDetail(loan.id)}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('a, button')) return;
        if (window.getSelection()?.toString()) return;
        onNavigate(loan.id);
      }}
      className={`group grid min-w-0 cursor-pointer gap-4 p-5 transition focus-within:bg-surface-subtle/50 xl:items-center ${desktopGridColumns} ${
        highlighted
          ? 'bg-primary-soft/25 ring-2 ring-inset ring-primary/35'
          : 'hover:bg-surface-subtle/50'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-1 text-xs font-semibold text-text-secondary tabular-nums">
          #{formatLoanCode(loan.loanNumber)}
        </span>
        <span
          aria-hidden="true"
          className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${avatarTone}`}
        >
          {loanInitials(name)}
        </span>
        <div className="min-w-0">
          <Link
            href={`/prestamos/${encodeURIComponent(loan.id)}`}
            aria-label={`Abrir préstamo #${formatLoanCode(loan.loanNumber)} de ${name}`}
            className="text-left text-sm font-bold text-text-primary transition-colors group-hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
          >
            <span className="line-clamp-2 break-words">{name}</span>
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
            <span>
              {loan.product.name} · {getLoanTypeLabel(loan.interestType, loan.interestRate)}
            </span>
            {loan.portfolio ? <PortfolioPill portfolio={loan.portfolio} /> : null}
            {loan.client.hasCard ? (
              <span
                title="Cliente con tarjeta en custodia"
                className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-2 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-600/20 dark:bg-sky-400/15 dark:text-sky-300 dark:ring-sky-400/30 tabular-nums"
              >
                <CreditCard aria-hidden="true" className="size-3 shrink-0" />
                {getCardLabel(loan.client.payrollDay)}
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <div className="min-w-0">
        <RepaymentProgress
          total={Number(loan.totalAmount)}
          balance={Number(loan.balance)}
          tone={progressTone}
        />
        <p className="mt-1.5 text-xs text-text-muted tabular-nums">
          {loan.paidInstallments}/{installmentsLabel} cuotas
        </p>
      </div>
      <div>
        <p className="mb-1.5 text-xs text-text-secondary xl:sr-only">Próximo pago</p>
        <span
          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
            urgent
              ? 'bg-state-danger-bg text-state-danger'
              : upcoming
                ? 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300'
                : 'bg-surface-subtle text-text-secondary'
          }`}
        >
          {loan.nextPaymentDate
            ? formatShortDate(loan.nextPaymentDate)
            : 'Sin cuotas pendientes'}
        </span>
        {urgent ? (
          <p className="mt-1 text-xs font-semibold text-state-danger">
            {loan.collectionStatus === 'EXPIRED' ? 'Contrato vencido' : 'Cobro prioritario'}
          </p>
        ) : upcoming ? (
          <p className="mt-1 text-xs font-semibold text-sky-700 dark:text-sky-300">
            Cobro próximo
          </p>
        ) : null}
      </div>
      <div className="xl:text-right">
        <p className="text-xs text-text-muted xl:sr-only">Balance</p>
        <p className="text-sm font-bold text-text-primary">
          <ScaledMoney value={Number(loan.balance)} decimals={2} />
        </p>
        <p className="mt-1 text-xs text-text-muted">
          Capital <ScaledMoney value={Number(loan.principal)} decimals={0} />
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2.5 xl:w-60 xl:flex-col xl:items-end">
        <LoanStatusBadge loan={loan} />
        <div className="relative z-10 flex items-center gap-1.5">
          {canCollect && collectible && (
            <button
              type="button"
              onClick={() => onQuickCollect(loan.id)}
              aria-label={`Cobrar préstamo de ${name}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary transition hover:bg-primary hover:text-text-inverse"
            >
              <HandCoins aria-hidden="true" className="h-4 w-4" />
              Cobrar
            </button>
          )}
          <button
            type="button"
            onClick={(event) => onPreview(loan, event.currentTarget)}
            aria-label={`Inspeccionar préstamo #${formatLoanCode(loan.loanNumber)}`}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-border-soft bg-card px-2.5 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
            title="Vista rápida"
          >
            <Eye aria-hidden="true" className="h-4 w-4" />
            Vista rápida
          </button>
          {whatsapp && (
            <a
              href={`https://wa.me/${whatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Enviar WhatsApp a ${name}`}
              title="WhatsApp"
              className="inline-flex size-8 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 transition hover:bg-emerald-500 hover:text-white dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-300 dark:hover:bg-emerald-500 dark:hover:text-white"
            >
              <MessageCircle aria-hidden="true" className="size-3.5" />
            </a>
          )}
        </div>
      </div>
    </li>
  );
}

function LoanCardTile({
  loan,
  onPreview,
  onQuickCollect,
  onNavigate,
  canCollect,
  highlighted = false,
}: {
  loan: LoanListItem;
  onPreview: (loan: LoanListItem, trigger: HTMLElement) => void;
  onQuickCollect: (loanId: string) => void;
  onNavigate: (loanId: string) => void;
  canCollect: boolean;
  highlighted?: boolean;
}) {
  const name = `${loan.client.firstName} ${loan.client.lastName}`.trim();
  const avatarTone = getAvatarTone(name);
  const collectible =
    loan.status !== 'PAID' && loan.status !== 'CANCELLED' && Number(loan.balance) > 0;
  const urgent =
    collectible && (loan.collectionStatus === 'LATE' || loan.collectionStatus === 'EXPIRED');
  const upcoming = collectible && loan.collectionStatus === 'UPCOMING';
  const whatsapp = getWhatsappDigits(loan.client.phone);
  const progressTone = getProgressTone(loan, collectible);
  const installmentsLabel =
    loan.interestType === 'INDEFINITE' ? '∞' : loan.totalInstallments;

  return (
    <li
      onMouseEnter={() => prefetchLoanDetail(loan.id)}
      onFocus={() => prefetchLoanDetail(loan.id)}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('a, button')) return;
        if (window.getSelection()?.toString()) return;
        onNavigate(loan.id);
      }}
      className={`group flex min-w-0 cursor-pointer flex-col gap-3.5 rounded-2xl border bg-card p-4 transition hover:shadow-card ${
        highlighted
          ? 'border-primary/50 bg-primary-soft/20 ring-2 ring-inset ring-primary/35'
          : 'border-border-soft hover:border-primary/40'
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${avatarTone}`}
          >
            {loanInitials(name)}
          </span>
          <div className="min-w-0">
            <span className="inline-flex rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-text-secondary tabular-nums">
              #{formatLoanCode(loan.loanNumber)}
            </span>
            <Link
              href={`/prestamos/${encodeURIComponent(loan.id)}`}
              aria-label={`Abrir préstamo #${formatLoanCode(loan.loanNumber)} de ${name}`}
              className="mt-1 block truncate text-sm font-bold text-text-primary transition-colors group-hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
            >
              {name}
            </Link>
          </div>
        </div>
        <div className="shrink-0">
          <LoanStatusBadge loan={loan} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
        <span className="truncate">
          {loan.product.name} · {getLoanTypeLabel(loan.interestType, loan.interestRate)}
        </span>
        {loan.portfolio ? <PortfolioPill portfolio={loan.portfolio} /> : null}
        {loan.client.hasCard ? (
          <span
            title="Cliente con tarjeta en custodia"
            className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-2 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-600/20 dark:bg-sky-400/15 dark:text-sky-300 dark:ring-sky-400/30 tabular-nums"
          >
            <CreditCard aria-hidden="true" className="size-3 shrink-0" />
            {getCardLabel(loan.client.payrollDay)}
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-subtle/70 p-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-text-muted">Balance</p>
          <p className="mt-0.5 text-sm font-bold text-text-primary tabular-nums">
            <ScaledMoney value={Number(loan.balance)} decimals={2} />
          </p>
          <p className="mt-0.5 text-[11px] text-text-muted tabular-nums">
            Capital <ScaledMoney value={Number(loan.principal)} decimals={0} />
          </p>
        </div>
        <div className="min-w-0 text-right">
          <p className="text-[11px] font-medium text-text-muted">Próximo pago</p>
          <span
            className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
              urgent
                ? 'bg-state-danger-bg text-state-danger'
                : upcoming
                  ? 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300'
                  : 'bg-card text-text-secondary'
            }`}
          >
            {loan.nextPaymentDate
              ? formatShortDate(loan.nextPaymentDate)
              : 'Sin cuotas'}
          </span>
          {urgent && (
            <p className="mt-1 text-[11px] font-semibold text-state-danger">
              {loan.collectionStatus === 'EXPIRED' ? 'Vencido' : 'Prioritario'}
            </p>
          )}
        </div>
      </div>

      <div>
        <RepaymentProgress
          total={Number(loan.totalAmount)}
          balance={Number(loan.balance)}
          tone={progressTone}
        />
        <p className="mt-1 text-[11px] text-text-muted tabular-nums">
          {loan.paidInstallments}/{installmentsLabel} cuotas pagadas
        </p>
      </div>

      <div className="mt-auto flex items-center gap-1.5 border-t border-border-soft pt-3">
        {canCollect && collectible && (
          <button
            type="button"
            onClick={() => onQuickCollect(loan.id)}
            aria-label={`Cobrar préstamo de ${name}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary transition hover:bg-primary hover:text-text-inverse"
          >
            <HandCoins aria-hidden="true" className="size-3.5" />
            Cobrar
          </button>
        )}
        <button
          type="button"
          onClick={(event) => onPreview(loan, event.currentTarget)}
          aria-label={`Inspeccionar préstamo #${formatLoanCode(loan.loanNumber)}`}
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-border-soft bg-card px-2.5 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
          title="Vista rápida"
        >
          <Eye aria-hidden="true" className="size-3.5" />
          Vista rápida
        </button>
        <div className="ml-auto flex items-center gap-1.5">
          {whatsapp && (
            <a
              href={`https://wa.me/${whatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Enviar WhatsApp a ${name}`}
              title="WhatsApp"
              className="inline-flex size-8 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 transition hover:bg-emerald-500 hover:text-white dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-300 dark:hover:bg-emerald-500 dark:hover:text-white"
            >
              <MessageCircle aria-hidden="true" className="size-3.5" />
            </a>
          )}
          <Link
            href={`/prestamos/${encodeURIComponent(loan.id)}`}
            aria-label={`Abrir detalle del préstamo #${formatLoanCode(loan.loanNumber)}`}
            title="Abrir préstamo"
            className="inline-flex size-8 items-center justify-center rounded-full border border-border-soft bg-card text-text-secondary transition hover:bg-surface-subtle hover:text-primary"
          >
            <ArrowUpRight aria-hidden="true" className="size-3.5" />
          </Link>
        </div>
      </div>
    </li>
  );
}

function normalizeStatusFilter(status: string) {
  if (status === 'En mora') return 'AT_RISK';
  if (status === 'Al día') return 'CURRENT';
  if (status === 'Próximos') return 'UPCOMING';
  if (status === 'Atrasados') return 'LATE';
  if (status === 'Pendientes') return 'PENDING';
  if (status === 'Vencidos') return 'EXPIRED';
  if (status === 'Pagados') return 'PAID';
  return status;
}

function normalizeSort(
  sort: string,
): 'recent' | 'oldest' | 'amount_desc' | 'amount_asc' | 'urgent' {
  if (sort === 'Más urgentes') return 'urgent';
  if (sort === 'Más antiguos') return 'oldest';
  if (sort === 'Mayor monto') return 'amount_desc';
  if (sort === 'Menor monto') return 'amount_asc';
  return 'recent';
}

export function LoansPage() {
  const router = useRouter();
  const { can } = usePermissions();
  const canCreateLoan = can('loans.create');
  const canCollect = can('payments.create');
  const canExportReports = can('reports.export');
  useShortcutAction('new', () => {
    if (canCreateLoan) router.push('/prestamos/nuevo');
  });
  const searchParams = useSearchParams();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState(() => searchParams.get('search')?.trim() ?? '');
  const [searchInput, setSearchInput] = useState(search);
  const [selectedStatus, setSelectedStatus] = useState('Todos');
  const [portfolioId, setPortfolioId] = useState<string>(
    () => searchParams.get('portfolioId')?.trim() ?? '',
  );
  const [paymentDay, setPaymentDay] = useState<string>(() =>
    parsePaymentDayParam(searchParams.get('paymentDay')),
  );
  const [hasCardOnly, setHasCardOnly] = useState(
    () => searchParams.get('hasCard') === 'true',
  );
  const [sort, setSort] = useState('Más recientes');
  const [viewMode, setViewMode] = useState<'list' | 'cards'>('list');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [preview, setPreview] = useState<LoanListItem | null>(null);
  const [previewTrigger, setPreviewTrigger] = useState<HTMLElement | null>(null);
  const [quickCollectLoanId, setQuickCollectLoanId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(searchTimer.current), []);
  const routeSearch = searchParams.get('search')?.trim() ?? '';
  const [previousRouteSearch, setPreviousRouteSearch] = useState(routeSearch);
  useEffect(() => {
    clearTimeout(searchTimer.current);
  }, [routeSearch]);
  if (previousRouteSearch !== routeSearch) {
    setPreviousRouteSearch(routeSearch);
    setSearch(routeSearch);
    setSearchInput(routeSearch);
    setPage(0);
    setHighlightedIndex(-1);
  }
  const PAGE_SIZE = 20;
  const searchKey = `${search}|${selectedStatus}|${paymentDay}|${portfolioId}|${hasCardOnly ? 'card' : 'all'}`;
  const statusParam = normalizeStatusFilter(selectedStatus);
  const sortParam = normalizeSort(sort);
  const paymentDayParam = paymentDay ? Number(paymentDay) : undefined;
  const portfolioParam = portfolioId || undefined;
  const hasCardParam = hasCardOnly || undefined;

  const loansFetcher = useCallback(
    () =>
      getLoans(
        statusParam === 'Todos' ? undefined : statusParam,
        search || undefined,
        PAGE_SIZE,
        page * PAGE_SIZE,
        sortParam,
        paymentDayParam,
        portfolioParam,
        hasCardParam,
      ),
    [hasCardParam, page, paymentDayParam, portfolioParam, search, sortParam, statusParam],
  );
  const { data, loading, error, retry } = useClientCache(
    `loans:${searchKey}:${sortParam}:${page}`,
    loansFetcher,
    undefined,
    'Error al cargar datos',
    true,
  );
  const rows = useMemo(() => data?.data ?? [], [data]);
  const total = data?.total ?? 0;
  const totalPages = Math.ceil(total / PAGE_SIZE);
  const effectiveHighlightedIndex =
    highlightedIndex >= 0 && highlightedIndex < rows.length ? highlightedIndex : -1;

  const summary = useClientCache(
    'loans:cockpit-summary:v1',
    getGlobalLoanSummary,
    undefined,
    'No se pudo cargar el resumen global de préstamos.',
  );

  const portfolios = useClientCache(
    'portfolios:lite',
    () => getPortfolios({ lite: true }),
    120_000,
  );

  const activePortfolioName = useMemo(() => {
    if (!portfolioId) return null;
    if (portfolioId === 'NONE') return 'Sin cartera';
    return portfolios.data?.find((item) => item.id === portfolioId)?.name ?? 'Cartera';
  }, [portfolioId, portfolios.data]);

  const hasActiveFilters = Boolean(
    search.trim() || selectedStatus !== 'Todos' || portfolioId || paymentDay || hasCardOnly,
  );

  function handleSearch(value: string) {
    setSearchInput(value);
    setHighlightedIndex(-1);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setSearch(value);
      setPage(0);
    }, 200);
  }

  function clearSearchImmediate() {
    clearTimeout(searchTimer.current);
    setSearchInput('');
    setSearch('');
    setPage(0);
    setHighlightedIndex(-1);
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      if (rows.length === 0) return;
      event.preventDefault();
      setHighlightedIndex((prev) => (prev < 0 ? 0 : (prev + 1) % rows.length));
    } else if (event.key === 'ArrowUp') {
      if (rows.length === 0) return;
      event.preventDefault();
      setHighlightedIndex((prev) => (prev < 0 ? rows.length - 1 : (prev - 1 + rows.length) % rows.length));
    } else if (event.key === 'Enter') {
      const target =
        effectiveHighlightedIndex >= 0
          ? rows[effectiveHighlightedIndex]
          : rows.length === 1
            ? rows[0]
            : null;
      if (target) {
        event.preventDefault();
        router.push(`/prestamos/${encodeURIComponent(target.id)}`);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      clearSearchImmediate();
    }
  }

  function handleStatusChange(value: string) {
    setSelectedStatus(value);
    setPage(0);
    setHighlightedIndex(-1);
  }

  function handlePortfolioChange(value: string) {
    setPortfolioId(value);
    setPage(0);
    setHighlightedIndex(-1);
  }

  function handlePaymentDayChange(value: string) {
    setPaymentDay(value);
    setPage(0);
    setHighlightedIndex(-1);
  }

  function handleHasCardToggle() {
    setHasCardOnly((prev) => !prev);
    setPage(0);
    setHighlightedIndex(-1);
  }

  function resetAllFilters() {
    clearTimeout(searchTimer.current);
    setSearch('');
    setSearchInput('');
    setSelectedStatus('Todos');
    setPortfolioId('');
    setPaymentDay('');
    setHasCardOnly(false);
    setPage(0);
    setHighlightedIndex(-1);
  }

  async function exportLoans() {
    if (exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const items: LoanListItem[] = [];
      let offset = 0;
      let expected = 0;
      do {
        const result = await getLoans(
          statusParam === 'Todos' ? undefined : statusParam,
          search || undefined,
          100,
          offset,
          sortParam,
          paymentDayParam,
          portfolioParam,
          hasCardParam,
        );
        expected = result.total;
        if (result.data.length === 0 && offset < expected)
          throw new Error('Exportación incompleta');
        items.push(...result.data);
        offset += result.data.length;
      } while (offset < expected);
      downloadWorkbookXlsx(
        `prestamos-iwm-${new Date().toISOString().slice(0, 10)}.xlsx`,
        [
          {
            name: 'Préstamos',
            columns: [
              { header: '#', key: 'loanNumber', type: 'number', width: 10 },
              { header: 'Cliente', key: 'client', type: 'string', width: 28 },
              { header: 'Cédula', key: 'identification', type: 'string', width: 16 },
              { header: 'Tipo', key: 'type', type: 'string', width: 22 },
              { header: 'Frecuencia', key: 'frequency', type: 'string', width: 14 },
              { header: 'Capital', key: 'principal', type: 'currency', width: 16 },
              { header: 'Balance', key: 'balance', type: 'currency', width: 16 },
              { header: 'Progreso', key: 'progress', type: 'string', width: 12 },
              { header: 'Próximo pago', key: 'nextPaymentDate', type: 'date', width: 14 },
              { header: 'Cartera', key: 'portfolio', type: 'string', width: 20 },
              { header: 'Estado', key: 'status', type: 'string', width: 14 },
            ],
            rows: items.map((loan) => ({
              loanNumber: loan.loanNumber,
              client: `${loan.client.firstName} ${loan.client.lastName}`.trim(),
              identification: loan.client.identification ?? '',
              type: getLoanTypeLabel(loan.interestType, loan.interestRate),
              frequency: loan.paymentFreq,
              principal: Number(loan.principal),
              balance: Number(loan.balance),
              progress:
                loan.interestType === 'INDEFINITE'
                  ? `${loan.paidInstallments}/∞`
                  : `${loan.paidInstallments}/${loan.totalInstallments}`,
              nextPaymentDate: loan.nextPaymentDate
                ? loan.nextPaymentDate.slice(0, 10)
                : '',
              portfolio: loan.portfolio?.name ?? '',
              status: loanStatus(loan),
            })),
          },
        ],
      );
    } catch {
      setExportError(
        'No se pudo exportar la lista completa. Vuelve a pulsar Exportar para reintentar.',
      );
    } finally {
      setExporting(false);
    }
  }

  function getStatusCount(status: string): number | string {
    if (summary.loading || summary.error || !summary.data) return '—';
    if (status === 'Todos') return summary.data.total;
    if (status === 'En mora') return summary.data.risk;
    return summary.data.counts[status] ?? 0;
  }

  return (
    <div className="min-h-screen w-full min-w-0 space-y-6 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">Préstamos</h1>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              aria-label="Acciones de préstamos"
              className="group inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-text-inverse shadow-action transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Acciones
              <ChevronDown
                aria-hidden="true"
                className="size-4 transition-transform group-data-[state=open]:rotate-180"
              />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={8}
              className="z-50 w-64 rounded-[20px] border border-border-soft bg-card p-1.5 text-text-primary shadow-modal outline-none dark:ring-1 dark:ring-white/10"
            >
              {canCreateLoan && (
                <DropdownMenu.Item asChild>
                  <Link
                    href="/prestamos/nuevo"
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-primary-soft/70 px-3 py-2.5 text-xs font-bold text-primary outline-none transition hover:bg-primary-soft focus:bg-primary-soft"
                  >
                    <Plus aria-hidden="true" className="size-4 shrink-0" />
                    <span>Nuevo préstamo</span>
                    <ShortcutBadge keys={['N']} tone="soft" className="ml-auto" />
                  </Link>
                </DropdownMenu.Item>
              )}
              {canCollect && (
                <DropdownMenu.Item asChild>
                  <Link
                    href="/prestamos/cobrar"
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-text-primary outline-none transition hover:bg-primary-soft hover:text-primary focus:bg-primary-soft focus:text-primary ${canCreateLoan ? 'mt-0.5' : ''}`}
                  >
                    <HandCoins aria-hidden="true" className="size-4 shrink-0 text-primary" />
                    <span>Cobrar</span>
                    <ShortcutBadge keys={['F4']} tone="soft" className="ml-auto" />
                  </Link>
                </DropdownMenu.Item>
              )}
              {(canCreateLoan || canCollect) && (
                <DropdownMenu.Separator className="mx-2 my-1.5 border-t border-border-soft" />
              )}
              {canCreateLoan && (
                <DropdownMenu.Item
                  onSelect={() => setImportOpen(true)}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-text-secondary outline-none transition hover:bg-surface-subtle hover:text-text-primary focus:bg-surface-subtle focus:text-text-primary"
                >
                  <Upload aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
                  <span>Importar Excel</span>
                </DropdownMenu.Item>
              )}
              <DropdownMenu.Item asChild>
                <Link
                  href="/simulador"
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-text-secondary outline-none transition hover:bg-surface-subtle hover:text-text-primary focus:bg-surface-subtle focus:text-text-primary"
                >
                  <Calculator aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
                  <span>Simulador</span>
                </Link>
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </header>
      <LoanSummary
        summary={summary.error ? null : summary.data}
        loading={summary.loading && !summary.data && !summary.error}
      />
      {summary.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-state-danger/30 bg-state-danger-bg p-4 text-sm text-state-danger"
        >
          {summary.error}
          <button
            type="button"
            onClick={summary.retry}
            className="rounded-full border border-current px-3 py-2"
          >
            Reintentar resumen
          </button>
        </div>
      )}
      {exportError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-state-danger-bg p-4 text-sm text-state-danger"
        >
          {exportError}
          <button
            type="button"
            onClick={exportLoans}
            disabled={exporting}
            className="rounded-full border border-current px-3 py-2"
          >
            Reintentar exportación
          </button>
        </div>
      )}
      <section
        aria-label="Lista de préstamos"
        className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5"
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-border-soft p-4 sm:px-5">
          <label className="flex h-11 min-w-[240px] flex-1 items-center gap-2.5 rounded-full border border-transparent bg-surface-subtle px-4 text-sm text-text-muted transition focus-within:border-primary/35 focus-within:bg-card focus-within:ring-2 focus-within:ring-primary/20">
            {loading && Boolean(data) ? (
              <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin text-primary" />
            ) : (
              <Search aria-hidden="true" className="size-4 shrink-0" />
            )}
            <input
              data-shortcut-search="true"
              aria-label="Buscar préstamos"
              className="h-full w-full min-w-0 bg-transparent text-text-primary outline-none placeholder:text-text-muted"
              placeholder="Cliente, #préstamo, cédula, tarjeta (4 dígitos) o cartera…"
              value={searchInput}
              onChange={(event) => handleSearch(event.target.value)}
              onKeyDown={handleSearchKeyDown}
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={clearSearchImmediate}
                className="flex size-7 shrink-0 items-center justify-center rounded-full transition hover:bg-card hover:text-text-primary"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            ) : (
              <ShortcutBadge keys={['/']} tone="input" className="hidden lg:inline-flex" />
            )}
          </label>
          <div
            role="group"
            aria-label="Cambiar vista"
            className="inline-flex items-center gap-0.5 rounded-full bg-surface-subtle p-1"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                viewMode === 'list'
                  ? 'bg-card text-text-primary shadow-soft'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <List aria-hidden="true" className="size-3.5" />
              Lista
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'cards'}
              onClick={() => setViewMode('cards')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                viewMode === 'cards'
                  ? 'bg-card text-text-primary shadow-soft'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <LayoutGrid aria-hidden="true" className="size-3.5" />
              Tarjetas
            </button>
          </div>
          <select
            aria-label="Ordenar préstamos"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(0);
              setHighlightedIndex(-1);
            }}
            className="h-10 max-w-full rounded-full bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary transition focus-visible:outline-2 focus-visible:outline-primary"
          >
            {sortOptions.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 border-b border-border-soft px-4 py-3 sm:px-5">
          <div
            role="group"
            className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full bg-surface-subtle p-1"
            aria-label="Filtrar por estado"
          >
            {statusFilters.map((status) => {
              const selected = selectedStatus === status;
              const isRisk = status === 'En mora';
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleStatusChange(status)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                    selected
                      ? isRisk
                        ? 'bg-state-danger-bg text-state-danger shadow-soft ring-1 ring-inset ring-state-danger/25'
                        : 'bg-card text-text-primary shadow-soft'
                      : isRisk
                        ? 'text-state-danger/85 hover:bg-state-danger-bg/60 hover:text-state-danger'
                        : 'text-text-muted hover:text-primary'
                  }`}
                >
                  {status}
                  <span
                    className={`rounded-full px-1.5 text-[11px] font-bold tabular-nums ${
                      selected
                        ? isRisk
                          ? 'bg-card/80 text-state-danger'
                          : 'bg-primary-soft text-primary'
                        : 'bg-page/60 text-text-muted'
                    }`}
                  >
                    {getStatusCount(status)}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
            <select
              aria-label="Filtrar por cartera"
              value={portfolioId}
              onChange={(event) => handlePortfolioChange(event.target.value)}
              className={`h-9 max-w-full rounded-full px-3.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-primary ${
                portfolioId
                  ? 'border border-primary-border bg-primary-soft text-primary'
                  : 'bg-surface-subtle text-text-primary'
              }`}
            >
              <option value="">Cartera: Todas</option>
              {(portfolios.data ?? []).map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name}
                </option>
              ))}
              <option value="NONE">Sin cartera</option>
            </select>
            <select
              aria-label="Filtrar por día de pago"
              value={paymentDay}
              onChange={(event) => handlePaymentDayChange(event.target.value)}
              className={`h-9 max-w-full rounded-full px-3.5 text-xs font-semibold tabular-nums transition focus-visible:outline-2 focus-visible:outline-primary ${
                paymentDay
                  ? 'border border-primary-border bg-primary-soft text-primary'
                  : 'bg-surface-subtle text-text-primary'
              }`}
            >
              <option value="">Día de pago: Todos</option>
              {paymentDayOptions.map((day) => (
                <option key={day} value={String(day)}>
                  Día {day}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-pressed={hasCardOnly}
              onClick={handleHasCardToggle}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-primary ${
                hasCardOnly
                  ? 'border border-primary-border bg-primary-soft text-primary'
                  : 'bg-surface-subtle text-text-secondary hover:text-text-primary'
              }`}
            >
              <CreditCard aria-hidden="true" className="size-3.5" />
              Con tarjeta
            </button>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border-soft bg-surface-subtle/35 px-4 py-2.5 sm:px-5">
            <div className="flex flex-wrap items-center gap-1.5">
              {search.trim() && (
                <button
                  type="button"
                  onClick={clearSearchImmediate}
                  className="inline-flex items-center gap-1 rounded-full border border-border-soft bg-card px-2.5 py-1 text-xs font-medium text-text-primary transition hover:border-primary/40 hover:text-primary"
                >
                  <span>Búsqueda: &ldquo;{search.trim()}&rdquo;</span>
                  <X aria-hidden="true" className="size-3" />
                </button>
              )}
              {selectedStatus !== 'Todos' && (
                <button
                  type="button"
                  onClick={() => handleStatusChange('Todos')}
                  className="inline-flex items-center gap-1 rounded-full border border-border-soft bg-card px-2.5 py-1 text-xs font-medium text-text-primary transition hover:border-primary/40 hover:text-primary"
                >
                  <span>Estado: {selectedStatus}</span>
                  <X aria-hidden="true" className="size-3" />
                </button>
              )}
              {portfolioId && (
                <button
                  type="button"
                  onClick={() => handlePortfolioChange('')}
                  className="inline-flex items-center gap-1 rounded-full border border-border-soft bg-card px-2.5 py-1 text-xs font-medium text-text-primary transition hover:border-primary/40 hover:text-primary"
                >
                  <span>Cartera: {activePortfolioName}</span>
                  <X aria-hidden="true" className="size-3" />
                </button>
              )}
              {paymentDay && (
                <button
                  type="button"
                  onClick={() => handlePaymentDayChange('')}
                  className="inline-flex items-center gap-1 rounded-full border border-border-soft bg-card px-2.5 py-1 text-xs font-medium text-text-primary tabular-nums transition hover:border-primary/40 hover:text-primary"
                >
                  <span>Día de pago: {paymentDay}</span>
                  <X aria-hidden="true" className="size-3" />
                </button>
              )}
              {hasCardOnly && (
                <button
                  type="button"
                  onClick={handleHasCardToggle}
                  className="inline-flex items-center gap-1 rounded-full border border-border-soft bg-card px-2.5 py-1 text-xs font-medium text-text-primary transition hover:border-primary/40 hover:text-primary"
                >
                  <span>Con tarjeta</span>
                  <X aria-hidden="true" className="size-3" />
                </button>
              )}
              <button
                type="button"
                onClick={resetAllFilters}
                className="ml-1 text-xs font-semibold text-primary underline-offset-4 hover:underline"
              >
                Limpiar todo
              </button>
            </div>
            {data && !error && (
              <p className="text-xs font-medium text-text-secondary tabular-nums">
                {total} {total === 1 ? 'resultado' : 'resultados'} ·{' '}
                <ScaledMoney value={Number(data.totalPrincipal)} decimals={0} />
              </p>
            )}
          </div>
        )}

        {viewMode === 'list' && (
          <div
            className={`hidden gap-4 border-b border-border-soft bg-surface-subtle/40 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted xl:grid ${desktopGridColumns}`}
          >
            <span>Préstamo y cliente</span>
            <span>Avance</span>
            <span>Próximo pago</span>
            <span className="text-right">Balance</span>
            <span className="w-60 text-right">Estado y acciones</span>
          </div>
        )}

        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft bg-state-danger-bg p-5 text-sm text-state-danger"
          >
            No se pudieron cargar los préstamos.
            <button
              type="button"
              onClick={retry}
              className="rounded-full border border-current px-4 py-2"
            >
              Reintentar
            </button>
          </div>
        ) : loading && !data ? (
          viewMode === 'cards' ? (
            <div
              role="status"
              aria-label="Cargando préstamos"
              className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2 2xl:grid-cols-3"
            >
              {Array.from({ length: 6 }, (_, i) => (
                <SkeletonBone key={i} className="h-56 rounded-2xl" />
              ))}
            </div>
          ) : (
            <div
              role="status"
              aria-label="Cargando préstamos"
              className="space-y-4 border-t border-border-soft p-5"
            >
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="flex gap-4">
                  <SkeletonBone className="size-11 shrink-0 rounded-full" />
                  <SkeletonBone className="h-20 flex-1 rounded-2xl" />
                </div>
              ))}
            </div>
          )
        ) : (
          <>
            {rows.length === 0 ? (
              <div className="border-t border-border-soft p-8 text-center">
                <WalletCards aria-hidden="true" className="mx-auto h-8 w-8 text-text-secondary" />
                <h2 className="mt-3 text-[15px] font-bold">
                  No hay préstamos para estos filtros
                </h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Prueba otro estado o registra un préstamo.
                </p>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="mt-4 rounded-full border border-border-soft px-4 py-2 text-sm font-semibold transition hover:bg-surface-subtle"
                >
                  Limpiar filtros
                </button>
                {canCreateLoan && (
                  <Link
                    href="/prestamos/nuevo"
                    className="ml-2 mt-4 inline-flex rounded-full bg-primary px-4 py-2 text-sm font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover"
                  >
                    Nuevo préstamo
                  </Link>
                )}
              </div>
            ) : viewMode === 'cards' ? (
              <ul className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2 2xl:grid-cols-3">
                {rows.map((loan, index) => (
                  <LoanCardTile
                    key={loan.id}
                    loan={loan}
                    canCollect={canCollect}
                    highlighted={index === effectiveHighlightedIndex}
                    onQuickCollect={(loanId) => setQuickCollectLoanId(loanId)}
                    onPreview={(item, trigger) => {
                      setPreviewTrigger(trigger);
                      setPreview(item);
                    }}
                    onNavigate={(loanId) =>
                      router.push(`/prestamos/${encodeURIComponent(loanId)}`)
                    }
                  />
                ))}
              </ul>
            ) : (
              <ul className="divide-y divide-border-soft">
                {rows.map((loan, index) => (
                  <RichLoanRow
                    key={loan.id}
                    loan={loan}
                    canCollect={canCollect}
                    highlighted={index === effectiveHighlightedIndex}
                    onQuickCollect={(loanId) => setQuickCollectLoanId(loanId)}
                    onPreview={(item, trigger) => {
                      setPreviewTrigger(trigger);
                      setPreview(item);
                    }}
                    onNavigate={(loanId) =>
                      router.push(`/prestamos/${encodeURIComponent(loanId)}`)
                    }
                  />
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft px-5 py-3.5 text-xs text-text-secondary">
              <p aria-live="polite" className="tabular-nums">
                Mostrando {rows.length} de {total} préstamos
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {canExportReports && (
                  <button
                    type="button"
                    onClick={exportLoans}
                    disabled={exporting}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary disabled:opacity-50"
                  >
                    <Download aria-hidden="true" className="size-4" />
                    {exporting ? 'Exportando…' : 'Exportar Excel'}
                  </button>
                )}
                {totalPages > 1 && (
                  <nav aria-label="Paginación de préstamos" className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Página anterior"
                      disabled={page === 0}
                      onClick={() => {
                        setPage((value) => value - 1);
                        setHighlightedIndex(-1);
                      }}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-border-soft transition hover:bg-surface-subtle disabled:opacity-30"
                    >
                      <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <span className="tabular-nums">
                      {page + 1} / {totalPages}
                    </span>
                    <button
                      type="button"
                      aria-label="Página siguiente"
                      disabled={page >= totalPages - 1}
                      onClick={() => {
                        setPage((value) => value + 1);
                        setHighlightedIndex(-1);
                      }}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-border-soft transition hover:bg-surface-subtle disabled:opacity-30"
                    >
                      <ChevronRight aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </nav>
                )}
              </div>
            </div>
          </>
        )}
      </section>
      {preview && (
        <LoanQuickDrawer
          key={preview.id}
          loan={preview}
          onClose={() => setPreview(null)}
          returnFocus={previewTrigger}
          onQuickCollect={(loanId) => setQuickCollectLoanId(loanId)}
        />
      )}
      <QuickCollectLoanModal
        open={Boolean(quickCollectLoanId)}
        loanId={quickCollectLoanId}
        advancedHref={
          quickCollectLoanId
            ? `/prestamos/cobrar?loanId=${encodeURIComponent(quickCollectLoanId)}`
            : undefined
        }
        onClose={() => setQuickCollectLoanId(null)}
        onPaymentRecorded={() => {
          retry();
          summary.retry();
        }}
      />
      <LoansImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          retry();
          summary.retry();
        }}
      />
    </div>
  );
}
