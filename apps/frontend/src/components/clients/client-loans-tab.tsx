'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import {
  DEFAULT_UPCOMING_WINDOW_DAYS,
  getLoanCollectionStatus,
  getUpcomingInstallmentInfo,
} from '@/components/loans/loan-detail.helpers';
import { deleteLoan } from '@/lib/api/loans';
import { getLoanStatusBadgeClass } from '@/lib/loan-status-visuals';
import { formatMonthlyInterestRate, getLoanFrequencyLabel, getLoanTypeLabel } from '@/lib/loan-type';
import { usePermissions } from '@/lib/use-permissions';
import {
  getLoanInstallmentsDisplay,
  getLoanPortfolioVisual,
  isRenewalEligible,
  isSettledClientLoan,
  partitionClientLoans,
  type LoanPortfolioVisual,
} from './client-detail.helpers';
import { fmtDate } from './client-history-notes';
import type { LoanSummary } from '@inversiones/shared';
import {
  ArrowUpRight,
  Banknote,
  Check,
  ChevronDown,
  CreditCard,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';

type LoanFilter = 'active' | 'settled' | 'all';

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

function getSemanticBarClass(isSettled: boolean, statusLabel: string) {
  if (isSettled) return 'bg-sky-500';
  if (statusLabel === 'Vencido') return 'bg-rose-500';
  if (statusLabel === 'Atrasado') return 'bg-amber-500';
  if (statusLabel === 'Próximo') return 'bg-sky-500';
  return 'bg-action-primary';
}

function getSemanticIconTileClass(isSettled: boolean, statusLabel: string) {
  if (isSettled || statusLabel === 'Próximo') {
    return 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300';
  }
  if (statusLabel === 'Vencido') {
    return 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300';
  }
  if (statusLabel === 'Atrasado') {
    return 'bg-amber-500/14 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300';
  }
  return 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300';
}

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
        className={`size-1.5 shrink-0 rounded-full ${accent ? '' : 'bg-action-primary'}`}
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
              className={`size-2 shrink-0 rounded-full ${accent ? '' : 'bg-action-primary'}`}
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

function LoanCard({
  loan,
  onRequestDelete,
  clientPunctualityScore,
  hasCard,
  payrollDay,
  canCollect,
  canEditLoan,
  canDeleteLoan,
  deletingLoan,
}: {
  loan: LoanSummary;
  onRequestDelete: (loan: LoanSummary) => void;
  clientPunctualityScore: number | null;
  hasCard?: boolean;
  payrollDay?: string | null;
  canCollect: boolean;
  canEditLoan: boolean;
  canDeleteLoan: boolean;
  deletingLoan: boolean;
}) {
  const router = useRouter();
  const [showSchedule, setShowSchedule] = useState(false);
  const statusLabel = loanLabel(loan);
  const loanDateLabel = loan.startDate ? scheduleDate(loan.startDate) : '—';
  const loanTypeLabel = getLoanTypeLabel(loan.interestType, Number(loan.interestRate ?? 0));
  const loanFrequencyLabel = getLoanFrequencyLabel(loan.paymentFreq);
  const portfolioVisual = getLoanPortfolioVisual(loan.portfolio);
  const isSettled = isSettledClientLoan(loan);
  const usePortfolioAccent = !isSettled && !portfolioVisual.isGeneral && Boolean(portfolioVisual.accentHex);
  const accentHex = usePortfolioAccent ? portfolioVisual.accentHex : null;
  const semanticBarClass = getSemanticBarClass(isSettled, statusLabel);
  const semanticIconTileClass = getSemanticIconTileClass(isSettled, statusLabel);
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

  return (
    <li
      className={`group relative overflow-hidden rounded-panel border border-border-soft/60 ${
        isSettled ? 'bg-card/90' : 'bg-card'
      } shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-action-primary/40 hover:shadow-lg dark:ring-1 dark:ring-white/5 motion-reduce:transform-none`}
    >
      {/* Left Vertical Accent Bar */}
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 w-1.5 transition-all duration-200 group-hover:w-2.5 ${
          accentHex ? '' : semanticBarClass
        }`}
        style={accentHex ? { backgroundColor: accentHex } : undefined}
      />

      {/* Clickable Card Main Row */}
      <div
        role="link"
        tabIndex={0}
        aria-label={`Abrir préstamo #${loan.loanNumber}`}
        title="Clic para abrir el préstamo"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('a, button, [role="menuitem"]')) return;
          router.push(`/prestamos/${loan.id}`);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
          router.push(`/prestamos/${loan.id}`);
        }}
        className="grid cursor-pointer grid-cols-2 items-center gap-x-4 gap-y-3 py-3.5 pr-4 pl-6 md:grid-cols-4 xl:grid-cols-[minmax(215px,1.55fr)_minmax(108px,0.78fr)_minmax(150px,1.05fr)_minmax(112px,0.82fr)_minmax(130px,0.95fr)_auto] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
      >
        {/* Col 1 — Identity */}
        <div className="col-span-2 flex min-w-0 items-center gap-3 md:col-span-4 xl:col-span-1">
          <div
            aria-hidden="true"
            className={`flex size-11 shrink-0 items-center justify-center rounded-2xl transition-transform duration-200 group-hover:-rotate-6 ${
              accentHex ? '' : semanticIconTileClass
            }`}
            style={
              accentHex
                ? {
                    backgroundColor: `${accentHex}24`,
                    color: accentHex,
                  }
                : undefined
            }
          >
            <Banknote className="size-5" aria-hidden="true" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`font-mono text-sm font-extrabold ${
                  isSettled
                    ? 'text-text-secondary'
                    : accentHex
                      ? ''
                      : 'text-text-primary'
                }`}
                style={accentHex ? { color: accentHex } : undefined}
              >
                #{loan.loanNumber}
              </span>
              {!portfolioVisual.isGeneral ? <PortfolioColorPill visual={portfolioVisual} /> : null}
              {renewalEligible ? (
                <span className="inline-flex shrink-0 items-center rounded-full bg-violet-500/12 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                  Renovable
                </span>
              ) : null}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-text-muted tabular-nums">
              <span className="whitespace-nowrap">{loanDateLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">{loanFrequencyLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">
                {formatMonthlyInterestRate(loan.interestRate, loan.paymentFreq)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">{loanTypeLabel}</span>
            </div>
          </div>
        </div>

        {/* Col 2 — Capital */}
        <div>
          <p className="text-[11px] font-medium text-text-muted">Capital</p>
          <ScaledMoney
            value={Number(loan.principal || 0)}
            decimals={0}
            className="mt-0.5 block whitespace-nowrap text-[15px] font-bold text-text-primary tabular-nums"
          />
        </div>

        {/* Col 3 — Cuotas & Progress */}
        <div className="col-span-2 md:col-span-2 xl:col-span-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-text-primary tabular-nums">
              <span>
                {installmentsDisplay.label}{' '}
                <span className="font-normal text-text-muted">cuotas</span>
              </span>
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
            {!installmentsDisplay.isIndefinite ? (
              <span className="font-bold text-text-secondary tabular-nums">{progressPct}%</span>
            ) : null}
          </div>
          <div className="mt-1.5">
            {!installmentsDisplay.isIndefinite ? (
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted-ui">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    accentHex ? '' : semanticBarClass
                  }`}
                  style={{
                    width: `${progressPct}%`,
                    backgroundImage:
                      'repeating-linear-gradient(45deg, rgba(255,255,255,0.18) 0 2px, transparent 2px 7px)',
                    ...(accentHex ? { backgroundColor: accentHex } : {}),
                  }}
                />
              </div>
            ) : (
              <p className="text-[11px] font-medium text-text-muted">
                Plazo abierto · {loanTypeLabel}
              </p>
            )}
          </div>
        </div>

        {/* Col 4 — Saldo / Total pagado */}
        <div>
          <p className="text-[11px] font-medium text-text-muted">
            {collectible && balanceNum > 0 ? 'Saldo' : 'Total pagado'}
          </p>
          {collectible && balanceNum > 0 ? (
            <ScaledMoney
              value={balanceNum}
              decimals={0}
              className="mt-0.5 block whitespace-nowrap text-[15px] font-extrabold text-text-primary tabular-nums"
            />
          ) : totalAmountNum > 0 ? (
            <ScaledMoney
              value={totalAmountNum}
              decimals={0}
              className="mt-0.5 block whitespace-nowrap text-[15px] font-bold text-text-secondary tabular-nums"
            />
          ) : (
            <span className="mt-0.5 block whitespace-nowrap text-xs font-semibold text-text-muted">
              Saldado
            </span>
          )}
        </div>

        {/* Col 5 — Estado & Próxima cuota */}
        <div>
          <div className="flex items-center gap-1.5">
            <LoanStatusBadge status={statusLabel} />
            {isUpcoming && hasCard ? (
              <span title={cardCustodyTitle} className="inline-flex shrink-0 items-center">
                <CreditCard
                  className="size-3.5 text-sky-600 dark:text-sky-400"
                  aria-label="Cliente con tarjeta"
                />
              </span>
            ) : null}
          </div>
          {upcomingInfo ? (
            <span className="mt-1 block text-[11px] font-medium text-sky-700 dark:text-sky-300 tabular-nums">
              {scheduleDate(upcomingInfo.dueDate)} · RD${' '}
              {upcomingInfo.amount.toLocaleString('es-DO', {
                minimumFractionDigits: Number.isInteger(upcomingInfo.amount) ? 0 : 2,
                maximumFractionDigits: 2,
              })}
            </span>
          ) : null}
        </div>

        {/* Col 6 — Acciones */}
        <div className="col-span-2 flex items-center justify-end gap-1.5 md:col-span-4 xl:col-span-1">
          {canCollect && collectible ? (
            <Link
              href={`/prestamos/cobrar?loanId=${encodeURIComponent(loan.id)}`}
              className="inline-flex h-8 items-center rounded-full bg-primary-soft px-3.5 text-xs font-bold text-primary transition hover:bg-action-primary hover:text-action-foreground"
            >
              Cobrar
            </Link>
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
              className={`flex size-8 items-center justify-center rounded-full transition ${
                showSchedule
                  ? 'bg-primary-soft text-primary'
                  : 'bg-surface-subtle/70 text-text-muted hover:bg-surface-subtle hover:text-text-primary'
              }`}
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform ${showSchedule ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          ) : null}
          {(canEditLoan || canDeleteLoan) ? (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  aria-label={`Opciones del préstamo #${loan.loanNumber}`}
                  className="flex size-8 items-center justify-center rounded-full bg-surface-subtle/70 text-text-muted transition hover:bg-surface-subtle hover:text-text-primary"
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={4}
                  className="z-50 min-w-44 overflow-hidden rounded-[20px] border border-border-soft bg-card p-1.5 shadow-modal"
                >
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
                  {canEditLoan && canDeleteLoan && (
                    <DropdownMenu.Separator className="mx-2 my-1 border-t border-border-soft" />
                  )}
                  {canDeleteLoan && (
                    <DropdownMenu.Item
                      disabled={deletingLoan}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-state-danger outline-none hover:bg-state-danger-bg"
                      onSelect={(event) => {
                        event.preventDefault();
                        if (deletingLoan) return;
                        onRequestDelete(loan);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {deletingLoan ? 'Eliminando...' : 'Eliminar'}
                    </DropdownMenu.Item>
                  )}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          ) : null}

          <Link
            href={`/prestamos/${loan.id}`}
            aria-label={`Ir al préstamo #${loan.loanNumber}`}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-action-primary text-action-foreground shadow-sm shadow-emerald-500/25 transition-transform duration-200 hover:bg-action-primary-hover group-hover:scale-105"
          >
            <ArrowUpRight
              className="size-4 transition-transform duration-200 group-hover:rotate-45"
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>

      {showSchedule ? (
        <InstallmentPreview loan={loan} portfolioVisual={portfolioVisual} />
      ) : null}
    </li>
  );
}

export function ClientLoansTab({
  clientId,
  loans,
  onDeleteLoan,
  onError,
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

  const { activeLoans: activeVisibleLoans, settledLoans: settledVisibleLoans } = useMemo(
    () => partitionClientLoans(loans),
    [loans],
  );

  const [filter, setFilter] = useState<LoanFilter>(() =>
    partitionClientLoans(loans).activeLoans.length > 0 ? 'active' : 'all',
  );
  const [loanToDelete, setLoanToDelete] = useState<LoanSummary | null>(null);
  const [deletingLoanId, setDeletingLoanId] = useState<string | null>(null);

  const filteredLoans = useMemo(() => {
    if (filter === 'active') return activeVisibleLoans;
    if (filter === 'settled') return settledVisibleLoans;
    return [...activeVisibleLoans, ...settledVisibleLoans];
  }, [activeVisibleLoans, settledVisibleLoans, filter]);

  const handleConfirmDelete = async () => {
    if (!loanToDelete || deletingLoanId) return;
    const target = loanToDelete;
    setDeletingLoanId(target.id);
    try {
      await deleteLoan(target.id);
      setLoanToDelete(null);
      onDeleteLoan(target.id);
    } catch {
      onError('No se pudo eliminar el préstamo. Inténtalo de nuevo.');
    } finally {
      setDeletingLoanId(null);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4">
      {loans.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-panel border border-dashed border-border-soft bg-page/40 px-6 py-14 text-center">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
            <Banknote className="size-6" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-semibold text-text-primary">Sin préstamos registrados</p>
          <p className="mt-1 text-xs text-text-secondary">
            Crea el primer préstamo de este cliente para iniciar su historial.
          </p>
          {canCreateLoan && (
            <Link
              href={`/prestamos/nuevo?cliente=${clientId}`}
              className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-4 text-xs font-semibold text-action-foreground transition hover:bg-action-primary-hover"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Crear préstamo
            </Link>
          )}
        </div>
      ) : (
        <>
          {/* Top Filter Pills Bar */}
          <div
            role="group"
            aria-label="Filtrar préstamos"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              aria-pressed={filter === 'active'}
              onClick={() => setFilter('active')}
              className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                filter === 'active'
                  ? 'border-text-primary bg-text-primary text-card'
                  : 'border-border-soft bg-card text-text-secondary hover:text-text-primary'
              }`}
            >
              Activos{activeVisibleLoans.length > 0 ? ` (${activeVisibleLoans.length})` : ''}
            </button>
            <button
              type="button"
              aria-pressed={filter === 'settled'}
              onClick={() => setFilter('settled')}
              className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                filter === 'settled'
                  ? 'border-text-primary bg-text-primary text-card'
                  : 'border-border-soft bg-card text-text-secondary hover:text-text-primary'
              }`}
            >
              Saldados{settledVisibleLoans.length > 0 ? ` (${settledVisibleLoans.length})` : ''}
            </button>
            <button
              type="button"
              aria-pressed={filter === 'all'}
              onClick={() => setFilter('all')}
              className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                filter === 'all'
                  ? 'border-text-primary bg-text-primary text-card'
                  : 'border-border-soft bg-card text-text-secondary hover:text-text-primary'
              }`}
            >
              Todos ({loans.length})
            </button>
          </div>

          {/* Floating Loan Cards */}
          {filteredLoans.length > 0 ? (
            <ul className="space-y-3">
              {filteredLoans.map((loan) => (
                <LoanCard
                  key={loan.id}
                  loan={loan}
                  onRequestDelete={setLoanToDelete}
                  clientPunctualityScore={clientPunctualityScore}
                  hasCard={hasCard}
                  payrollDay={payrollDay}
                  canCollect={canCollect}
                  canEditLoan={canEditLoan}
                  canDeleteLoan={canDeleteLoan}
                  deletingLoan={deletingLoanId === loan.id}
                />
              ))}
            </ul>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-panel border border-dashed border-border-soft bg-page/40 px-6 py-10 text-center">
              <p className="text-sm font-semibold text-text-primary">
                {filter === 'active' ? 'Sin préstamos activos' : 'Sin préstamos saldados'}
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                {filter === 'active'
                  ? `Este cliente tiene ${settledVisibleLoans.length} ${
                      settledVisibleLoans.length === 1 ? 'préstamo saldado' : 'préstamos saldados'
                    } en el historial.`
                  : 'Este cliente aún no tiene préstamos saldados.'}
              </p>
              {filter === 'active' && settledVisibleLoans.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setFilter('settled')}
                  className="mt-3 rounded-full border border-border-soft bg-card px-4 py-1.5 text-xs font-semibold text-text-secondary transition hover:text-text-primary"
                >
                  Ver saldados ({settledVisibleLoans.length})
                </button>
              ) : null}
            </div>
          )}

          {/* Bottom Dashed New Loan CTA */}
          {canCreateLoan && (
            <Link
              href={`/prestamos/nuevo?cliente=${clientId}`}
              className="group flex w-full items-center justify-center gap-3 rounded-panel border-2 border-dashed border-action-primary/40 bg-transparent p-3.5 text-sm font-bold text-primary transition-all outline-none hover:border-action-primary hover:bg-primary-soft/60 focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-action-primary text-action-foreground transition-transform duration-300 group-hover:rotate-90">
                <Plus className="size-4" aria-hidden="true" />
              </span>
              <span>Nuevo préstamo</span>
            </Link>
          )}
        </>
      )}

      {/* Delete Loan Confirmation Dialog */}
      <Dialog.Root
        open={Boolean(loanToDelete)}
        onOpenChange={(open) => {
          if (!open && !deletingLoanId) setLoanToDelete(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-panel border border-border-soft bg-card p-6 shadow-modal outline-none">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-state-danger-bg text-state-danger">
                  <Trash2 className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <Dialog.Title className="text-base font-bold text-text-primary">
                    Eliminar préstamo #{loanToDelete?.loanNumber}
                  </Dialog.Title>
                  <Dialog.Description className="mt-0.5 text-xs text-text-secondary">
                    Esta acción no se puede deshacer.
                  </Dialog.Description>
                </div>
              </div>
              <Dialog.Close
                disabled={Boolean(deletingLoanId)}
                aria-label="Cerrar"
                className="flex size-8 items-center justify-center rounded-full text-text-muted transition hover:bg-surface-subtle hover:text-text-primary disabled:opacity-50"
              >
                <X className="size-4" aria-hidden="true" />
              </Dialog.Close>
            </div>

            <p className="mt-4 text-sm text-text-secondary">
              ¿Seguro que deseas eliminar el préstamo{' '}
              <span className="font-mono font-bold text-text-primary">
                #{loanToDelete?.loanNumber}
              </span>{' '}
              y sus datos asociados?
            </p>

            <div className="mt-6 flex items-center justify-end gap-2">
              <Dialog.Close
                disabled={Boolean(deletingLoanId)}
                className="inline-flex h-9 items-center rounded-full border border-border-soft bg-card px-4 text-xs font-semibold text-text-secondary transition hover:text-text-primary disabled:opacity-50"
              >
                Cancelar
              </Dialog.Close>
              <button
                type="button"
                disabled={Boolean(deletingLoanId)}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-rose-600 px-4 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                {deletingLoanId ? 'Eliminando...' : 'Eliminar préstamo'}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
