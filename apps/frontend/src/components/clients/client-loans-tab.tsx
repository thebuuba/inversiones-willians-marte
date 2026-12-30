'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import {
  DEFAULT_UPCOMING_WINDOW_DAYS,
  getLoanCollectionStatus,
  getUpcomingInstallmentInfo,
} from '@/components/loans/loan-detail.helpers';
import { QuickCollectLoanModal } from '@/components/loans/quick-collect-loan-modal';
import { deleteLoan } from '@/lib/api/loans';
import { getLoanStatusBadgeClass } from '@/lib/loan-status-visuals';
import { formatMonthlyInterestRate, getLoanFrequencyLabel, getLoanTypeLabel } from '@/lib/loan-type';
import { usePermissions } from '@/lib/use-permissions';
import {
  getLoanInstallmentsDisplay,
  getLoanPortfolioBarColors,
  getLoanPortfolioVisual,
  isRenewalEligible,
  isSettledClientLoan,
  partitionClientLoans,
  type LoanPortfolioVisual,
} from './client-detail.helpers';
import { fmtDate } from './client-history-notes';
import type { LoanSummary } from '@inversiones/shared';
import {
  Banknote,
  Check,
  ChevronDown,
  CreditCard,
  Eye,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';

function LoanStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex min-h-6 w-fit items-center justify-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${getLoanStatusBadgeClass(status)}`}
    >
      {status === 'Pagado' ? 'Saldado' : status}
    </span>
  );
}

type Installment = NonNullable<LoanSummary['schedule']>[number];

function isUnpaid(row: Installment) {
  return row.status !== 'PAID' && row.status !== 'CANCELLED';
}

export function isOpen(loan: LoanSummary) {
  return (loan.status === 'ACTIVE' || loan.status === 'OVERDUE') && Number(loan.balance) > 0;
}

function loanLabel(loan: LoanSummary) {
  if (loan.status === 'PAID') return 'Pagado';
  if (loan.status === 'RESTRUCTURED') return 'Reestructurado';
  if (loan.status === 'WRITTEN_OFF') return 'Castigado';
  const label = getLoanCollectionStatus(loan);
  return loan.status === 'OVERDUE' && label !== 'Vencido' ? 'Atrasado' : label;
}

function isLate(loan: LoanSummary) {
  return ['Atrasado', 'Vencido'].includes(loanLabel(loan));
}

// Match the client list's scoring rules, using calendar dates for installments.
export function punctualityScore(loans: LoanSummary[]) {
  if (!loans.length) return null;
  if (loans.every((loan) => loan.status === 'PAID')) return 95;
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const open = loans.filter(isOpen);
  const lateCount = open.filter(isLate).length;
  let days = 0;
  for (const loan of open) {
    for (const row of loan.schedule ?? []) {
      if (!isUnpaid(row)) continue;
      const due = Date.parse(row.dueDate.slice(0, 10));
      if (Number.isFinite(due)) days = Math.max(days, (today - due) / 86_400_000);
    }
  }
  return Math.max(20, 94 - days * 2 - (lateCount > 1 ? 8 : 0) - (lateCount && !days ? 15 : 0));
}

function scheduleDate(date: string) {
  return fmtDate(date.slice(0, 10) + 'T12:00:00').replace(/ de /g, ' ');
}

export const LOAN_TABLE_GRID =
  'grid-cols-1 gap-2 lg:grid-cols-[minmax(160px,1.5fr)_minmax(96px,0.85fr)_minmax(118px,0.95fr)_minmax(96px,0.9fr)_minmax(80px,0.72fr)_minmax(96px,0.9fr)_minmax(58px,0.52fr)_minmax(84px,0.75fr)_minmax(82px,0.74fr)_minmax(132px,auto)] lg:items-center lg:gap-2.5';

function PortfolioColorPill({
  visual,
  compact = false,
}: {
  visual: LoanPortfolioVisual;
  compact?: boolean;
}) {
  const accent = visual.accentHex;
  return (
    <span
      title={visual.name}
      className={`inline-flex min-w-0 max-w-full overflow-hidden items-center gap-1.5 rounded-full font-semibold ${
        compact ? 'px-2 py-0.5 text-xs' : 'min-h-5 px-2 py-0.5 text-xs'
      } ${
        accent
          ? 'border'
          : 'bg-surface-subtle text-text-secondary dark:bg-white/8 dark:text-text-secondary'
      }`}
      style={
        accent
          ? {
              backgroundColor: `${accent}18`,
              borderColor: `${accent}38`,
              color: accent,
            }
          : undefined
      }
    >
      <span
        aria-hidden="true"
        className={`size-1.5 shrink-0 rounded-full ${accent ? '' : 'bg-primary'}`}
        style={accent ? { backgroundColor: accent } : undefined}
      />
      <span className="truncate">{visual.name}</span>
    </span>
  );
}

function InstallmentPreview({
  loan,
  portfolioVisual,
}: {
  loan: LoanSummary;
  portfolioVisual: LoanPortfolioVisual;
}) {
  const [showAll, setShowAll] = useState(false);
  const rows = loan.schedule ?? [];
  if (!rows.length) {
    return (
      <div className="border-t border-border-soft/70 bg-page/40 px-5 py-3 text-xs text-text-muted">
        Sin cuotas programadas.
      </div>
    );
  }
  const next = rows.findIndex(isUnpaid);
  const start = Math.max(0, Math.min(rows.length - 5, next < 0 ? rows.length - 5 : next - 1));
  const visibleRows = showAll ? rows : rows.slice(start, start + 5);
  const baseIndex = showAll ? 0 : start;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const accent = portfolioVisual.accentHex;

  return (
    <div
      className="border-t border-border-soft/70 bg-page/45 px-4 py-3 sm:px-5 dark:bg-white/[0.02]"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="overflow-hidden rounded-2xl border border-border-soft/80 bg-card">
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b border-border-soft/70 px-3.5 py-2"
          style={accent ? { backgroundColor: `${accent}0D` } : undefined}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
            <span
              aria-hidden="true"
              className={`size-2 shrink-0 rounded-full ${accent ? '' : 'bg-primary'}`}
              style={accent ? { backgroundColor: accent } : undefined}
            />
            <span>Tabla de cuotas</span>
            <span className="text-text-muted">·</span>
            <span className="font-bold" style={accent ? { color: accent } : undefined}>
              {portfolioVisual.name}
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            {rows.length > 5 ? (
              <button
                type="button"
                onClick={() => setShowAll((current) => !current)}
                className="text-primary transition hover:underline"
              >
                {showAll ? 'Ver resumen' : `Ver las ${rows.length} cuotas`}
              </button>
            ) : null}
            <Link
              href={`/prestamos/${loan.id}`}
              className="text-text-muted transition hover:text-primary"
            >
              Abrir préstamo →
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table
            aria-label={`Cuotas del préstamo #${loan.loanNumber} (${portfolioVisual.name})`}
            className="w-full border-collapse text-left text-xs tabular-nums"
          >
            <thead>
              <tr className="border-b border-border-soft/60 text-xs font-bold uppercase tracking-wider text-text-muted">
                <th className="py-1.5 pl-3.5 pr-2 font-semibold">#</th>
                <th className="px-2 py-1.5 font-semibold">Fecha</th>
                <th className="px-2 py-1.5 text-right font-semibold">Cuota</th>
                <th className="py-1.5 pl-2 pr-3.5 text-right font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-soft/60">
              {visibleRows.map((row, index) => {
                const rowIndex = baseIndex + index;
                const number = rowIndex + 1;
                const paid = row.status === 'PAID';
                const isNext = rowIndex === next;
                const rowDueDate = new Date(row.dueDate.slice(0, 10) + 'T00:00:00');
                const daysUntilDue = Math.round(
                  (rowDueDate.getTime() - today.getTime()) / 86_400_000,
                );
                const overdue =
                  isOpen(loan) &&
                  isUnpaid(row) &&
                  (row.status === 'OVERDUE' || daysUntilDue < 0);
                const upcoming =
                  isOpen(loan) &&
                  isUnpaid(row) &&
                  !overdue &&
                  row.status !== 'PARTIAL' &&
                  daysUntilDue >= 1 &&
                  daysUntilDue <= DEFAULT_UPCOMING_WINDOW_DAYS;
                const dueToday =
                  isOpen(loan) &&
                  isUnpaid(row) &&
                  !overdue &&
                  row.status !== 'PARTIAL' &&
                  daysUntilDue === 0;
                const label = paid
                  ? 'Pagada'
                  : row.status === 'CANCELLED'
                    ? 'Cancelada'
                    : overdue
                      ? row.status === 'PARTIAL'
                        ? 'Parcial vencida'
                        : 'Vencida'
                      : row.status === 'PARTIAL'
                        ? 'Parcial'
                        : upcoming
                          ? 'Próximo'
                          : dueToday
                            ? 'Pendiente'
                            : 'A tiempo';

                return (
                  <tr
                    key={number}
                    className={
                      overdue
                        ? 'bg-rose-500/[0.06]'
                        : upcoming
                          ? 'bg-sky-500/[0.06]'
                          : isNext && !accent
                            ? 'bg-primary-soft/35'
                            : undefined
                    }
                    style={
                      !overdue && !upcoming && isNext && accent
                        ? { backgroundColor: `${accent}0D` }
                        : undefined
                    }
                  >
                    <td className="py-1.5 pl-3.5 pr-2">
                      <span
                        className={`inline-flex size-5 items-center justify-center rounded-full text-xs font-bold ${
                          paid
                            ? 'bg-emerald-500 text-white'
                            : overdue
                              ? 'bg-rose-500/15 text-state-danger'
                              : upcoming
                                ? 'bg-sky-500/15 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300'
                                : isNext && !accent
                                  ? 'bg-primary-soft text-primary'
                                  : !isNext
                                    ? 'bg-surface-subtle text-text-muted'
                                    : ''
                        }`}
                        style={
                          !paid && !overdue && !upcoming && isNext && accent
                            ? { backgroundColor: `${accent}22`, color: accent }
                            : undefined
                        }
                      >
                        {paid ? <Check aria-hidden="true" className="size-3" /> : number}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 font-medium text-text-primary">
                      {scheduleDate(row.dueDate)}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <ScaledMoney
                        value={Number(row.amount)}
                        decimals={2}
                        className="text-xs font-bold text-text-primary"
                      />
                    </td>
                    <td className="py-1.5 pl-2 pr-3.5 text-right">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                          paid
                            ? 'bg-state-success-bg text-state-success'
                            : overdue
                              ? 'bg-state-danger-bg text-state-danger'
                              : row.status === 'PARTIAL'
                                ? 'bg-state-warning-bg text-state-warning'
                                : upcoming
                                  ? 'bg-sky-500/12 text-sky-700 ring-1 ring-inset ring-sky-600/25 dark:bg-sky-400/15 dark:text-sky-300 dark:ring-sky-400/30'
                                  : dueToday
                                    ? 'bg-state-info-bg text-state-info'
                                    : isNext && !accent
                                      ? 'bg-primary-soft text-primary'
                                      : !isNext
                                        ? 'bg-surface-subtle text-text-muted'
                                        : ''
                        }`}
                        style={
                          !paid &&
                          !overdue &&
                          row.status !== 'PARTIAL' &&
                          !upcoming &&
                          !dueToday &&
                          isNext &&
                          accent
                            ? { backgroundColor: `${accent}1E`, color: accent }
                            : undefined
                        }
                      >
                        {label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function LoanTableRow({
  loan,
  onDelete,
  onError,
  onQuickCollect,
  clientPunctualityScore,
  hasCard,
  payrollDay,
  canCollect,
  canEditLoan,
  canDeleteLoan,
}: {
  loan: LoanSummary;
  onDelete: (loanId: string) => void;
  onError: (msg: string) => void;
  onQuickCollect: (loanId: string) => void;
  clientPunctualityScore: number | null;
  hasCard?: boolean;
  payrollDay?: string | null;
  canCollect: boolean;
  canEditLoan: boolean;
  canDeleteLoan: boolean;
}) {
  const router = useRouter();
  const [showSchedule, setShowSchedule] = useState(false);
  const statusLabel = loanLabel(loan);
  const loanDateLabel = loan.startDate ? scheduleDate(loan.startDate) : '—';
  const loanTypeLabel = getLoanTypeLabel(loan.interestType, Number(loan.interestRate ?? 0));
  const loanFrequencyLabel = getLoanFrequencyLabel(loan.paymentFreq);
  const portfolioVisual = getLoanPortfolioVisual(loan.portfolio);
  const isSettled = isSettledClientLoan(loan);
  const barColors = isSettled ? null : getLoanPortfolioBarColors(portfolioVisual);
  const scheduleRows = loan.schedule ?? [];
  const installmentsDisplay = getLoanInstallmentsDisplay(loan);
  const collectible = isOpen(loan);
  const upcomingInfo = collectible ? getUpcomingInstallmentInfo(loan) : null;
  const isUpcoming = statusLabel === 'Próximo' || upcomingInfo !== null;
  const cardCustodyTitle = payrollDay
    ? payrollDay === '15_30'
      ? 'Cliente con tarjeta en custodia · Nómina 15 y 30'
      : `Cliente con tarjeta en custodia · Nómina día ${payrollDay}`
    : 'Cliente con tarjeta en custodia';
  const totalAmountNum = Number(loan.totalAmount || 0);
  const balanceNum = Number(loan.balance || 0);
  const progressPct =
    totalAmountNum > 0
      ? Math.max(
          0,
          Math.min(100, Math.round(((totalAmountNum - balanceNum) / totalAmountNum) * 100)),
        )
      : loan.status === 'PAID'
        ? 100
        : 0;
  const renewalEligible = isRenewalEligible({
    isOpen: collectible,
    isLate: isLate(loan),
    progressPct,
    punctualityScore: clientPunctualityScore,
  });
  const [deletingLoan, setDeletingLoan] = useState(false);

  const handleDelete = async () => {
    if (
      !window.confirm(`¿Eliminar préstamo #${loan.loanNumber}? Esta acción no se puede deshacer.`)
    )
      return;
    setDeletingLoan(true);
    try {
      await deleteLoan(loan.id);
      onDelete(loan.id);
    } catch {
      setDeletingLoan(false);
      onError('No se pudo eliminar el préstamo. Inténtalo de nuevo.');
    }
  };

  return (
    <div
      className={`w-full border-b transition ${
        isSettled
          ? 'border-border-soft bg-surface-subtle/90 dark:bg-surface-subtle/60'
          : barColors
            ? 'hover:brightness-[0.98] dark:hover:brightness-110'
            : 'border-border-soft bg-card'
      }`}
      style={
        barColors
          ? {
              backgroundColor: barColors.backgroundColor,
              borderColor: barColors.borderColor,
            }
          : undefined
      }
    >
      <div
        aria-label={`Abrir préstamo #${loan.loanNumber}`}
        className={`${LOAN_TABLE_GRID} grid cursor-pointer px-5 py-2 transition sm:px-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
          isSettled
            ? 'hover:bg-surface-muted-ui/70'
            : barColors
              ? ''
              : 'hover:bg-surface-subtle/50'
        }`}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('a, button, [role="menuitem"]')) return;
          router.push(`/prestamos/${loan.id}`);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
          router.push(`/prestamos/${loan.id}`);
        }}
        role="link"
        tabIndex={0}
        title="Clic para abrir el préstamo"
      >
        {/* 1. Préstamo */}
        <div className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap">
          <span
            className={`shrink-0 font-mono text-sm font-bold ${isSettled ? 'text-text-secondary' : barColors ? '' : 'text-text-primary'}`}
            style={barColors ? { color: barColors.accentColor } : undefined}
          >
            #{loan.loanNumber}
          </span>
          {!portfolioVisual.isGeneral ? <PortfolioColorPill visual={portfolioVisual} /> : null}
          {renewalEligible ? (
            <span className="inline-flex shrink-0 items-center rounded-full bg-violet-500/12 px-2 py-0.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
              Renovable
            </span>
          ) : null}
        </div>

        {/* 2. Fecha */}
        <div className="flex items-center justify-between gap-2 lg:block">
          <span className="text-xs font-semibold text-text-muted lg:hidden">Fecha</span>
          <span className="block whitespace-nowrap text-xs font-medium text-text-secondary tabular-nums">
            {loanDateLabel}
          </span>
        </div>

        {/* 3. Estado */}
        <div className="flex items-center justify-between gap-2 lg:justify-start">
          <span className="text-xs font-semibold text-text-muted lg:hidden">Estado</span>
          <div className="flex flex-col items-end gap-0.5 lg:items-start">
            <span className="inline-flex items-center gap-1.5">
              <LoanStatusBadge status={statusLabel} />
              {isUpcoming && hasCard ? (
                <span title={cardCustodyTitle} className="inline-flex shrink-0 items-center">
                  <CreditCard
                    className="size-3.5 text-sky-600 dark:text-sky-400"
                    aria-label="Cliente con tarjeta"
                  />
                </span>
              ) : null}
            </span>
            {upcomingInfo ? (
              <span className="leading-tight text-[11px] font-medium text-sky-700 dark:text-sky-300 tabular-nums">
                {scheduleDate(upcomingInfo.dueDate)} · RD${' '}
                {upcomingInfo.amount.toLocaleString('es-DO', {
                  minimumFractionDigits: Number.isInteger(upcomingInfo.amount) ? 0 : 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            ) : null}
          </div>
        </div>

        {/* 3. Saldo */}
        <div className="flex items-center justify-between gap-2 lg:block lg:text-right">
          <span className="text-xs font-semibold text-text-muted lg:hidden">Saldo</span>
          {collectible && balanceNum > 0 ? (
            <ScaledMoney
              value={balanceNum}
              decimals={0}
              className="whitespace-nowrap text-sm font-extrabold text-text-primary tabular-nums"
            />
          ) : (
            <span className="whitespace-nowrap text-xs font-medium text-text-muted">Saldado</span>
          )}
        </div>

        {/* 4. Cuotas */}
        <div className="flex items-center justify-between gap-2 lg:flex lg:items-center lg:justify-center">
          <span className="text-xs font-semibold text-text-muted lg:hidden">Cuotas</span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-bold text-text-primary tabular-nums">
            <span>{installmentsDisplay.label}</span>
            {installmentsDisplay.overdueCount > 0 ? (
              <span
                title={`${installmentsDisplay.overdueCount} ${installmentsDisplay.overdueCount === 1 ? 'cuota en atraso' : 'cuotas en atraso'}`}
                aria-label={`${installmentsDisplay.overdueCount} ${installmentsDisplay.overdueCount === 1 ? 'cuota en atraso' : 'cuotas en atraso'}`}
                className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none tabular-nums ${
                  statusLabel === 'Vencido'
                    ? 'bg-rose-700 text-white dark:bg-rose-600'
                    : 'bg-amber-300 text-amber-950 ring-1 ring-inset ring-amber-400/80 dark:bg-amber-400 dark:text-amber-950'
                }`}
              >
                -{installmentsDisplay.overdueCount}
              </span>
            ) : null}
          </span>
        </div>

        {/* 5. Capital */}
        <div className="flex items-center justify-between gap-2 lg:block lg:text-right">
          <span className="text-xs font-semibold text-text-muted lg:hidden">Capital</span>
          <ScaledMoney
            value={Number(loan.principal || 0)}
            decimals={0}
            className="whitespace-nowrap text-sm font-semibold text-text-secondary tabular-nums"
          />
        </div>

        {/* 6. Tasa */}
        <div className="flex items-center justify-between gap-2 lg:block lg:pl-2">
          <span className="text-xs font-semibold text-text-muted lg:hidden">Tasa</span>
          <span className="block whitespace-nowrap text-xs font-medium text-text-secondary tabular-nums">
            {formatMonthlyInterestRate(loan.interestRate, loan.paymentFreq)}
          </span>
        </div>

        {/* 7. Frecuencia */}
        <div className="flex items-center justify-between gap-2 lg:block">
          <span className="text-xs font-semibold text-text-muted lg:hidden">Frecuencia</span>
          <span className="block truncate whitespace-nowrap text-xs font-medium text-text-secondary">
            {loanFrequencyLabel}
          </span>
        </div>

        {/* 8. Tipo */}
        <div className="flex items-center justify-between gap-2 lg:block">
          <span className="text-xs font-semibold text-text-muted lg:hidden">Tipo</span>
          <span className="block truncate whitespace-nowrap text-xs font-medium text-text-secondary">
            {loanTypeLabel}
          </span>
        </div>

        {/* 9. Acciones */}
        <div className="flex items-center justify-end gap-1.5">
          {canCollect && collectible ? (
            <button
              type="button"
              onClick={() => onQuickCollect(loan.id)}
              className="inline-flex h-7 items-center rounded-full bg-primary-soft px-3.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
            >
              Cobrar
            </button>
          ) : null}
          {scheduleRows.length > 0 ? (
            <button
              type="button"
              aria-expanded={showSchedule}
              aria-label={
                showSchedule
                  ? `Ocultar cuotas del préstamo #${loan.loanNumber}`
                  : `Ver cuotas del préstamo #${loan.loanNumber}`
              }
              title={showSchedule ? 'Ocultar cuotas' : 'Ver cuotas'}
              onClick={() => setShowSchedule((current) => !current)}
              className={`flex size-7 items-center justify-center rounded-full transition ${
                showSchedule
                  ? 'bg-primary-soft text-primary'
                  : 'bg-surface-subtle/70 text-text-muted hover:bg-surface-subtle hover:text-text-primary'
              }`}
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showSchedule ? 'rotate-180' : ''}`}
              />
            </button>
          ) : null}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label={`Opciones del préstamo #${loan.loanNumber}`}
                className="flex size-7 items-center justify-center rounded-full bg-surface-subtle/70 text-text-muted transition hover:bg-surface-subtle hover:text-text-primary"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={4}
                className="z-50 min-w-44 overflow-hidden rounded-[20px] border border-border-soft bg-card p-1.5 shadow-modal"
              >
                <DropdownMenu.Item asChild>
                  <Link
                    href={`/prestamos/${loan.id}`}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Abrir detalle
                  </Link>
                </DropdownMenu.Item>
                {canCollect && collectible && (
                  <DropdownMenu.Item asChild>
                    <Link
                      href={`/prestamos/cobrar?loanId=${loan.id}`}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                    >
                      <Banknote className="h-3.5 w-3.5" />
                      Cobro avanzado
                    </Link>
                  </DropdownMenu.Item>
                )}
                {canEditLoan && (
                  <DropdownMenu.Item asChild>
                    <Link
                      href={`/prestamos/${loan.id}/editar`}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar préstamo
                    </Link>
                  </DropdownMenu.Item>
                )}
                {canDeleteLoan && (
                  <>
                    <DropdownMenu.Separator className="mx-2 my-1 border-t border-border-soft" />
                    <DropdownMenu.Item
                      disabled={deletingLoan}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-state-danger outline-none hover:bg-state-danger-bg"
                      onSelect={(event) => {
                        event.preventDefault();
                        if (deletingLoan) return;
                        void handleDelete();
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {deletingLoan ? 'Eliminando...' : 'Eliminar'}
                    </DropdownMenu.Item>
                  </>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>

      {showSchedule ? (
        <InstallmentPreview loan={loan} portfolioVisual={portfolioVisual} />
      ) : null}
    </div>
  );
}

export function ClientLoansTab({
  clientId,
  loans,
  onDeleteLoan,
  onError,
  onPaymentRecorded,
  clientPunctualityScore,
  hasCard,
  payrollDay,
}: {
  clientId: number;
  loans: LoanSummary[];
  onDeleteLoan: (loanId: string) => void;
  onError: (msg: string) => void;
  onPaymentRecorded?: () => void | Promise<void>;
  clientPunctualityScore: number | null;
  hasCard?: boolean;
  payrollDay?: string | null;
}) {
  const { can, canAny } = usePermissions();
  const canCreateLoan = can('loans.create');
  const canCollect = can('payments.create');
  const canEditLoan = canAny(['loans.edit', 'loans.editConditions']);
  const canDeleteLoan = can('loans.delete');
  const [showSettledLoans, setShowSettledLoans] = useState(false);
  const [quickCollectLoanId, setQuickCollectLoanId] = useState<string | null>(null);

  const { activeLoans: activeVisibleLoans, settledLoans: settledVisibleLoans } = useMemo(
    () => partitionClientLoans(loans),
    [loans],
  );

  return (
    <div className="flex flex-1 flex-col">
      {loans.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
          <Banknote className="h-8 w-8 text-text-muted" />
          <p className="mt-3 text-sm font-semibold text-text-primary">Sin préstamos registrados</p>
          <p className="mt-1 text-xs text-text-secondary">
            Crea el primer préstamo de este cliente para iniciar su historial.
          </p>
          {canCreateLoan && (
            <Link
              href={`/prestamos/nuevo?cliente=${clientId}`}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-text-inverse"
            >
              <Plus className="h-3.5 w-3.5" />
              Crear préstamo
            </Link>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-1 flex-col overflow-x-auto">
            <div className="flex min-h-full flex-1 flex-col lg:min-w-[1060px]">
              {activeVisibleLoans.length > 0 || showSettledLoans ? (
                <div
                  className={`hidden border-b border-border-soft bg-page/50 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-text-muted sm:px-6 lg:grid ${LOAN_TABLE_GRID}`}
                >
                  <span>Préstamo</span>
                  <span>Fecha</span>
                  <span>Estado</span>
                  <span className="text-right">Saldo</span>
                  <span className="text-center">Cuotas</span>
                  <span className="text-right">Capital</span>
                  <span className="lg:pl-2">Tasa</span>
                  <span>Frecuencia</span>
                  <span>Tipo</span>
                  <span className="text-right">Acciones</span>
                </div>
              ) : null}

              <div className="flex flex-1 flex-col">
                {activeVisibleLoans.length > 0 ? (
                  activeVisibleLoans.map((loan) => (
                    <LoanTableRow
                      key={loan.id}
                      loan={loan}
                      onDelete={onDeleteLoan}
                      onError={onError}
                      onQuickCollect={setQuickCollectLoanId}
                      clientPunctualityScore={clientPunctualityScore}
                      hasCard={hasCard}
                      payrollDay={payrollDay}
                      canCollect={canCollect}
                      canEditLoan={canEditLoan}
                      canDeleteLoan={canDeleteLoan}
                    />
                  ))
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
                    <p className="text-sm font-semibold text-text-primary">Sin préstamos activos</p>
                    <p className="mt-1 text-xs text-text-secondary">
                      Este cliente tiene {settledVisibleLoans.length}{' '}
                      {settledVisibleLoans.length === 1 ? 'préstamo saldado' : 'préstamos saldados'}{' '}
                      en el historial.
                    </p>
                    {canCreateLoan && (
                      <Link
                        href={`/prestamos/nuevo?cliente=${clientId}`}
                        className="mt-4 inline-flex h-9 items-center rounded-full bg-primary px-4 text-xs font-semibold text-text-inverse"
                      >
                        + Crear préstamo
                      </Link>
                    )}
                  </div>
                )}
              </div>

              {settledVisibleLoans.length > 0 ? (
                <div className="mt-auto border-t border-border-soft">
                  <div className="flex items-center justify-between bg-page/40 px-5 py-2.5 sm:px-6">
                    <button
                      type="button"
                      aria-expanded={showSettledLoans}
                      onClick={() => setShowSettledLoans((current) => !current)}
                      className="inline-flex items-center gap-2 rounded-full bg-surface-subtle px-3.5 py-1.5 text-xs font-semibold text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
                    >
                      <ChevronDown
                        aria-hidden="true"
                        className={`size-3.5 transition-transform ${showSettledLoans ? 'rotate-180' : ''}`}
                      />
                      <span>
                        {showSettledLoans
                          ? `Ocultar saldados (${settledVisibleLoans.length})`
                          : `Mostrar saldados (${settledVisibleLoans.length})`}
                      </span>
                    </button>
                  </div>
                  {showSettledLoans ? (
                    <div className="border-t border-border-soft">
                      {settledVisibleLoans.map((loan) => (
                        <LoanTableRow
                          key={loan.id}
                          loan={loan}
                          onDelete={onDeleteLoan}
                          onError={onError}
                          onQuickCollect={setQuickCollectLoanId}
                          clientPunctualityScore={clientPunctualityScore}
                          hasCard={hasCard}
                          payrollDay={payrollDay}
                          canCollect={canCollect}
                          canEditLoan={canEditLoan}
                          canDeleteLoan={canDeleteLoan}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </>
      )}

      <QuickCollectLoanModal
        open={Boolean(quickCollectLoanId)}
        loanId={quickCollectLoanId}
        advancedHref={quickCollectLoanId ? `/prestamos/cobrar?loanId=${quickCollectLoanId}` : undefined}
        onClose={() => setQuickCollectLoanId(null)}
        onPaymentRecorded={onPaymentRecorded}
      />
    </div>
  );
}
