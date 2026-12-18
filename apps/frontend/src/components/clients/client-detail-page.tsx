'use client';

import {
  invalidateAfterClientMutation,
  invalidateAfterLoanMutation,
  invalidateAfterPayrollMutation,
} from '@/lib/cache-invalidation';

import { PagePanelSkeleton, SkeletonBone, TableRowSkeleton } from '@/components/ui/polymet-skeleton';

import { getPunctualityMeta } from '@/components/ui/punctuality-ring';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import Link from 'next/link';
import Image from 'next/image';
import QRCode from 'qrcode';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  addClientCard,
  deleteClient,
  getClient,
  removeClientCard,
  updateClient,
  updateClientCard,
} from '@/lib/api/clients';
import {
  getDocuments,
  createDocument,
  createDocumentCaptureSession,
  closeDocumentCaptureSession,
  deleteDocument,
  renameDocument,
  downloadDocument,
  viewDocument,
} from '@/lib/api/documents';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { appendDocumentUploadFiles } from '@/lib/document-image-processing';
import { getLoanStatusBadgeClass } from '@/lib/loan-status-visuals';
import { formatMonthlyInterestRate } from '@/lib/loan-type';
import { buildMobileCaptureUrl } from '@/lib/mobile-capture-url';
import {
  getClientLoanStats,
  getLoanCollectionStatus,
} from '@/components/loans/loan-detail.helpers';
import { deleteLoan } from '@/lib/api/loans';
import { InteractionModal } from '@/components/loans/collection-management-panel';
import { invalidateCachePrefix, useClientCache } from '@/lib/use-client-cache';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import { parseClientNotes, type ClientNote } from './client-notes';
import { CardPinRevealModal } from './card-pin-reveal-modal';
import { PAYROLL_BANKS, PAYROLL_DAY_OPTIONS } from '@/components/payroll/payroll.helpers';
import {
  buildClientProfileGroups,
  formatClientCedula,
  formatClientPhone,
  formatFileSizeCompact,
  getClientPrimaryPortfolio,
  getLoanPortfolioVisual,
  isRenewalEligible,
  type LoanPortfolioVisual,
} from './client-detail.helpers';
import type {
  ClientCardSummary,
  ClientDetail,
  LoanSummary,
  DocumentItem,
  ApiResponse,
  UpdateClientCardDto,
} from '@inversiones/shared';
import {
  ArrowLeft,
  Banknote,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CreditCard,
  Download,
  Eye,
  FileText,
  KeyRound,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  PhoneCall,
  Plus,
  QrCode,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react';

const tabs = ['Préstamos', 'Tarjetas', 'Documentos', 'Notas', 'Historial', 'Perfil'] as const;
type ClientTab = (typeof tabs)[number];

const fmtDate = (s: string | Date) =>
  new Date(s).toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' });
const fmtLong = (s: string | Date) =>
  new Date(s).toLocaleDateString('es-DO', { dateStyle: 'long' });

function formatWaPhone(phone: string | null | undefined) {
  const digits = phone?.replace(/\D/g, '') ?? '';
  if (digits.length < 10) return null;
  return digits.length === 10 ? `1${digits}` : digits;
}

function getInitials(firstName: string, lastName: string) {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase() || 'CL';
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/18 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs">
      <span className={`size-1.5 rounded-full ${active ? 'bg-emerald-200' : 'bg-white/60'}`} />
      {active ? 'Activo' : 'Inactivo'}
    </span>
  );
}

function LoanStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex min-h-6 w-fit items-center justify-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${getLoanStatusBadgeClass(status)}`}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {status === 'Pagado' ? 'Terminado' : status}
    </span>
  );
}

type Installment = NonNullable<LoanSummary['schedule']>[number];

function isUnpaid(row: Installment) {
  return row.status !== 'PAID' && row.status !== 'CANCELLED';
}

function isOpen(loan: LoanSummary) {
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
function punctualityScore(loans: LoanSummary[]) {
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

const LOAN_TABLE_GRID =
  'grid-cols-1 gap-2.5 lg:grid-cols-[minmax(130px,1.05fr)_minmax(115px,0.95fr)_minmax(72px,0.65fr)_minmax(96px,0.8fr)_minmax(76px,0.65fr)_minmax(110px,0.85fr)_minmax(150px,auto)] lg:items-center lg:gap-4';

const PAYMENT_FREQUENCY_LABELS: Record<string, string> = {
  MONTHLY: 'Mensual',
  BIWEEKLY: 'Quincenal',
  WEEKLY: 'Semanal',
  DAILY: 'Diario',
  QUARTERLY: 'Trimestral',
};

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
      className={`inline-flex w-fit items-center gap-1.5 rounded-full font-semibold ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'min-h-5 px-2 py-0.5 text-[11px]'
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
          <div className="flex items-center gap-2 text-[11px] font-semibold text-text-secondary">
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
          <div className="flex items-center gap-3 text-[11px] font-semibold">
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
              <tr className="border-b border-border-soft/60 text-[10px] font-bold uppercase tracking-wider text-text-muted">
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
                const overdue =
                  isOpen(loan) &&
                  isUnpaid(row) &&
                  (row.status === 'OVERDUE' ||
                    new Date(row.dueDate.slice(0, 10) + 'T00:00:00') < today);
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
                        : isNext
                          ? 'Próxima'
                          : 'Pendiente';

                return (
                  <tr
                    key={number}
                    className={
                      overdue
                        ? 'bg-rose-500/[0.06]'
                        : isNext && !accent
                          ? 'bg-primary-soft/35'
                          : undefined
                    }
                    style={
                      !overdue && isNext && accent ? { backgroundColor: `${accent}0D` } : undefined
                    }
                  >
                    <td className="py-1.5 pl-3.5 pr-2">
                      <span
                        className={`inline-flex size-5 items-center justify-center rounded-full text-[10px] font-bold ${
                          paid
                            ? 'bg-emerald-500 text-white'
                            : overdue
                              ? 'bg-rose-500/15 text-state-danger'
                              : isNext && !accent
                                ? 'bg-primary-soft text-primary'
                                : !isNext
                                  ? 'bg-surface-subtle text-text-muted'
                                  : ''
                        }`}
                        style={
                          !paid && !overdue && isNext && accent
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
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          paid
                            ? 'bg-state-success-bg text-state-success'
                            : overdue
                              ? 'bg-state-danger-bg text-state-danger'
                              : row.status === 'PARTIAL'
                                ? 'bg-state-warning-bg text-state-warning'
                                : isNext && !accent
                                  ? 'bg-primary-soft text-primary'
                                  : !isNext
                                    ? 'bg-surface-subtle text-text-muted'
                                    : ''
                        }`}
                        style={
                          !paid && !overdue && row.status !== 'PARTIAL' && isNext && accent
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
  clientPunctualityScore,
}: {
  loan: LoanSummary;
  onDelete: (loanId: string) => void;
  onError: (msg: string) => void;
  clientPunctualityScore: number | null;
}) {
  const router = useRouter();
  const [showSchedule, setShowSchedule] = useState(false);
  const statusLabel = loanLabel(loan);
  const frequencyLabel = PAYMENT_FREQUENCY_LABELS[loan.paymentFreq] ?? loan.paymentFreq;
  const portfolioVisual = getLoanPortfolioVisual(loan.portfolio);
  const scheduleRows = loan.schedule ?? [];
  const paidInstallments = scheduleRows.filter((row) => row.status === 'PAID').length;
  const collectible = isOpen(loan);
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
    <div className="transition">
      <div
        aria-label={`Abrir préstamo #${loan.loanNumber}`}
        className={`${LOAN_TABLE_GRID} grid cursor-pointer px-4 py-3.5 transition hover:bg-surface-subtle/35 sm:px-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary`}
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
        <div className="flex min-w-0 items-center gap-2 whitespace-nowrap">
          <span className="font-mono text-sm font-extrabold text-text-primary">
            #{loan.loanNumber}
          </span>
          {!portfolioVisual.isGeneral ? <PortfolioColorPill visual={portfolioVisual} /> : null}
          {renewalEligible ? (
            <span className="inline-flex items-center rounded-full bg-violet-500/12 px-2 py-0.5 text-[10px] font-semibold text-violet-700 dark:text-violet-300">
              Renovable
            </span>
          ) : null}
        </div>

        {/* 2. Capital */}
        <div className="flex items-center justify-between gap-2 lg:block lg:text-left">
          <span className="text-[11px] font-semibold text-text-muted lg:hidden">Capital</span>
          <ScaledMoney
            value={Number(loan.principal || 0)}
            decimals={0}
            className="text-xs font-bold text-text-primary tabular-nums"
          />
        </div>

        {/* 3. Tasa */}
        <div className="flex items-center justify-between gap-2 lg:block lg:text-left">
          <span className="text-[11px] font-semibold text-text-muted lg:hidden">Tasa</span>
          <span className="text-xs font-bold text-text-primary tabular-nums">
            {formatMonthlyInterestRate(loan.interestRate, loan.paymentFreq)}
          </span>
        </div>

        {/* 4. Frecuencia */}
        <div className="flex items-center justify-between gap-2 lg:block lg:text-left">
          <span className="text-[11px] font-semibold text-text-muted lg:hidden">Frecuencia</span>
          <span className="text-xs font-medium text-text-secondary">{frequencyLabel}</span>
        </div>

        {/* 5. Cuotas */}
        <div className="flex items-center justify-between gap-2 lg:block lg:text-left">
          <span className="text-[11px] font-semibold text-text-muted lg:hidden">Cuotas</span>
          <span className="text-xs font-bold text-text-primary tabular-nums">
            {paidInstallments}/{loan.term}
          </span>
        </div>

        {/* 5. Estado */}
        <div className="flex items-center lg:justify-start">
          <LoanStatusBadge status={statusLabel} />
        </div>

        {/* 8. Acciones */}
        <div className="flex items-center justify-end gap-1.5">
          {collectible ? (
            <Link
              href={`/prestamos/cobrar?loanId=${loan.id}`}
              className="inline-flex h-8 items-center rounded-full bg-primary-soft px-3.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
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
              />
            </button>
          ) : null}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label={`Opciones del préstamo #${loan.loanNumber}`}
                className="flex size-8 items-center justify-center rounded-full bg-surface-subtle/70 text-text-muted transition hover:bg-surface-subtle hover:text-text-primary"
              >
                <MoreHorizontal className="h-4 w-4" />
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
                <DropdownMenu.Item asChild>
                  <Link
                    href={`/prestamos/cobrar?loanId=${loan.id}`}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    Registrar cobro
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item asChild>
                  <Link
                    href={`/prestamos/${loan.id}/editar`}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar préstamo
                  </Link>
                </DropdownMenu.Item>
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

function ClientLoansTab({
  clientId,
  loans,
  onDeleteLoan,
  onError,
  clientPunctualityScore,
}: {
  clientId: number;
  loans: LoanSummary[];
  onDeleteLoan: (loanId: string) => void;
  onError: (msg: string) => void;
  clientPunctualityScore: number | null;
}) {
  const [selectedPortfolio, setSelectedPortfolio] = useState<string>('ALL');

  const portfolioGroups = useMemo(() => {
    const map = new Map<string, { visual: LoanPortfolioVisual; count: number }>();
    for (const loan of loans) {
      const visual = getLoanPortfolioVisual(loan.portfolio);
      const existing = map.get(visual.key);
      if (existing) existing.count += 1;
      else map.set(visual.key, { visual, count: 1 });
    }
    return [...map.values()];
  }, [loans]);

  const activePortfolioFilter =
    selectedPortfolio === 'ALL' ||
    portfolioGroups.some((group) => group.visual.key === selectedPortfolio)
      ? selectedPortfolio
      : 'ALL';

  const visibleLoans = useMemo(() => {
    if (activePortfolioFilter === 'ALL') return loans;
    return loans.filter(
      (loan) => getLoanPortfolioVisual(loan.portfolio).key === activePortfolioFilter,
    );
  }, [activePortfolioFilter, loans]);

  return (
    <div>
      {loans.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <Banknote className="h-8 w-8 text-text-muted" />
          <p className="mt-3 text-sm font-semibold text-text-primary">Sin préstamos registrados</p>
          <p className="mt-1 text-xs text-text-secondary">
            Crea el primer préstamo de este cliente para iniciar su historial.
          </p>
          <Link
            href={`/prestamos/nuevo?cliente=${clientId}`}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-text-inverse"
          >
            <Plus className="h-3.5 w-3.5" />
            Crear préstamo
          </Link>
        </div>
      ) : (
        <>
          {portfolioGroups.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-border-soft px-5 py-3">
              <button
                type="button"
                onClick={() => setSelectedPortfolio('ALL')}
                className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold transition ${
                  activePortfolioFilter === 'ALL'
                    ? 'bg-primary text-text-inverse'
                    : 'bg-surface-subtle text-text-secondary hover:text-text-primary'
                }`}
              >
                Todas
                <span className="tabular-nums opacity-80">{loans.length}</span>
              </button>
              {portfolioGroups.map(({ visual, count }) => {
                const selected = activePortfolioFilter === visual.key;
                const accent = visual.accentHex;
                return (
                  <button
                    key={visual.key}
                    type="button"
                    onClick={() => setSelectedPortfolio(visual.key)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition ${
                      selected
                        ? accent
                          ? 'text-white'
                          : 'border-primary bg-primary text-text-inverse'
                        : 'border-border-soft bg-card text-text-secondary hover:text-text-primary'
                    }`}
                    style={
                      accent
                        ? selected
                          ? { backgroundColor: accent, borderColor: accent }
                          : {
                              borderColor: `${accent}45`,
                              backgroundColor: `${accent}12`,
                              color: accent,
                            }
                        : undefined
                    }
                  >
                    <span
                      aria-hidden="true"
                      className={`size-2 rounded-full ${selected ? 'bg-white' : accent ? '' : 'bg-primary'}`}
                      style={!selected && accent ? { backgroundColor: accent } : undefined}
                    />
                    {visual.name}
                    <span className="tabular-nums opacity-80">{count}</span>
                  </button>
                );
              })}
            </div>
          ) : null}

          <div
            className={`hidden border-b border-border-soft bg-page/50 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-text-muted sm:px-5 lg:grid ${LOAN_TABLE_GRID}`}
          >
            <span>Préstamo</span>
            <span>Capital</span>
            <span>Tasa</span>
            <span>Frecuencia</span>
            <span>Cuotas</span>
            <span>Estado</span>
            <span className="text-right">Acciones</span>
          </div>

          <div className="divide-y divide-border-soft">
            {visibleLoans.map((loan) => (
              <LoanTableRow
                key={loan.id}
                loan={loan}
                onDelete={onDeleteLoan}
                onError={onError}
                clientPunctualityScore={clientPunctualityScore}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const documentTypeLabels: Record<string, string> = {
  cedula: 'Cédula',
  recibo: 'Recibo',
  acto_notarial: 'Acto notarial',
  otro: 'Otro',
  general: 'General',
};

const processingStatusLabels: Record<
  string,
  { label: string; className: string; icon: typeof CircleCheck }
> = {
  processed: {
    label: 'Procesado',
    className: 'bg-state-success-bg text-state-success',
    icon: CircleCheck,
  },
  needs_review: {
    label: 'Revisar',
    className: 'bg-state-warning-bg text-state-warning',
    icon: CircleAlert,
  },
  failed: {
    label: 'Fallo',
    className: 'bg-state-danger-bg text-state-danger',
    icon: CircleAlert,
  },
  not_applicable: {
    label: 'No aplica',
    className: 'bg-state-neutral-bg text-text-muted',
    icon: CircleAlert,
  },
  pending: {
    label: 'Pendiente',
    className: 'bg-state-info-bg text-state-info',
    icon: CircleAlert,
  },
};

function DocumentCard({
  doc,
  onDelete,
  onRename,
}: {
  doc: DocumentItem;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => Promise<void>;
}) {
  const typeKey = doc.documentType ?? doc.category ?? 'otro';
  const iconClass =
    typeKey === 'cedula' || doc.mimeType?.startsWith('image/')
      ? 'bg-blue-500/10 text-state-info'
      : typeKey === 'acto_notarial' || doc.mimeType === 'application/pdf'
        ? 'bg-rose-500/10 text-state-danger'
        : 'bg-primary-soft text-primary';
  const status = doc.processingStatus ? processingStatusLabels[doc.processingStatus] : null;
  const StatusIcon = status?.icon;
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(doc.name);
  const [savingName, setSavingName] = useState(false);
  const [renameError, setRenameError] = useState('');
  const [fileError, setFileError] = useState('');

  async function openDocument() {
    setFileError('');
    try {
      await viewDocument(doc.id);
    } catch {
      setFileError(
        'El archivo no está disponible. Puedes eliminar este registro y subirlo otra vez.',
      );
    }
  }

  async function saveDocument() {
    setFileError('');
    try {
      await downloadDocument(doc.id, doc.name);
    } catch {
      setFileError(
        'El archivo no está disponible. Puedes eliminar este registro y subirlo otra vez.',
      );
    }
  }

  async function saveName() {
    const name = draftName.trim();
    if (!name || name === doc.name) {
      setDraftName(doc.name);
      setEditing(false);
      return;
    }
    setSavingName(true);
    setRenameError('');
    try {
      await onRename(doc.id, name);
      setEditing(false);
    } catch {
      setRenameError('No se pudo cambiar el nombre.');
    } finally {
      setSavingName(false);
    }
  }

  return (
    <div
      className={`flex min-w-0 cursor-pointer flex-col justify-between gap-3 rounded-2xl p-3 transition hover:brightness-95 ${iconClass}`}
      onClick={() => {
        if (doc.fileUrl) void openDocument();
      }}
    >
      <div className="min-w-0 space-y-2">
        <div
          className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${iconClass}`}
        >
          <FileText className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          {editing ? (
            <div
              className="flex min-w-0 flex-wrap items-center gap-1"
              onClick={(event) => event.stopPropagation()}
            >
              <input
                aria-label="Nuevo nombre del documento"
                autoFocus
                className="h-9 w-full min-w-0 rounded-xl border border-primary bg-card px-3 text-sm font-semibold text-text-primary outline-none ring-2 ring-primary-soft"
                disabled={savingName}
                maxLength={160}
                onChange={(event) => setDraftName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void saveName();
                  if (event.key === 'Escape') {
                    setDraftName(doc.name);
                    setEditing(false);
                    setRenameError('');
                  }
                }}
                value={draftName}
              />
              <button
                aria-label="Guardar nombre"
                className="grid size-9 place-items-center rounded-full bg-primary text-text-inverse transition hover:opacity-90 disabled:opacity-50"
                disabled={savingName || !draftName.trim()}
                onClick={() => void saveName()}
                type="button"
              >
                {savingName ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
              </button>
              <button
                aria-label="Cancelar cambio de nombre"
                className="grid size-9 place-items-center rounded-full border border-border-strong-ui text-text-muted transition hover:bg-surface-subtle"
                disabled={savingName}
                onClick={() => {
                  setDraftName(doc.name);
                  setEditing(false);
                  setRenameError('');
                }}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <p
              title={doc.name}
              className="line-clamp-2 text-xs font-bold text-text-primary [overflow-wrap:anywhere]"
            >
              {doc.name}
            </p>
          )}
          {renameError ? (
            <p className="mt-1 text-xs font-semibold text-state-danger">{renameError}</p>
          ) : null}
          {fileError ? (
            <p className="mt-1 text-xs font-semibold text-state-danger">{fileError}</p>
          ) : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">
              {documentTypeLabels[typeKey] ?? typeKey}
            </span>
            {status && StatusIcon ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.className}`}
              >
                <StatusIcon className="h-3 w-3" />
                {status.label}
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-[10px] text-text-muted tabular-nums">
            {[formatFileSizeCompact(doc.fileSize), fmtDate(doc.createdAt)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between text-text-muted">
        {!editing ? (
          <button
            aria-label={`Cambiar nombre de ${doc.name}`}
            className="rounded-full p-1.5 transition hover:bg-surface-muted-ui hover:text-text-primary"
            onClick={(event) => {
              event.stopPropagation();
              setDraftName(doc.name);
              setEditing(true);
              setRenameError('');
            }}
            type="button"
          >
            <Pencil className="h-4 w-4" />
          </button>
        ) : null}
        {doc.fileUrl && (
          <button
            aria-label={`Ver ${doc.name}`}
            className="rounded-full p-1.5 transition hover:bg-surface-muted-ui hover:text-text-primary"
            onClick={(e) => {
              e.stopPropagation();
              void openDocument();
            }}
            type="button"
          >
            <Eye className="h-4 w-4" />
          </button>
        )}
        {doc.fileUrl && (
          <button
            aria-label={`Descargar ${doc.name}`}
            className="rounded-full p-1.5 transition hover:bg-surface-muted-ui hover:text-text-primary"
            onClick={(e) => {
              e.stopPropagation();
              void saveDocument();
            }}
            type="button"
          >
            <Download className="h-4 w-4" />
          </button>
        )}
        <button
          aria-label={`Eliminar ${doc.name}`}
          className="rounded-full p-1.5 transition hover:bg-state-danger-bg hover:text-state-danger"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(doc.id);
          }}
          type="button"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function UploadModal({
  open,
  clientId,
  documentsCount,
  onClose,
  onUpload,
  uploading,
}: {
  open: boolean;
  clientId: number;
  documentsCount: number;
  onClose: () => void;
  onUpload: (file: File, name: string) => Promise<boolean>;
  uploading: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [captureUrl, setCaptureUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [captureToken, setCaptureToken] = useState('');
  const [captureLimitLabel, setCaptureLimitLabel] = useState('');
  const [creatingCaptureSession, setCreatingCaptureSession] = useState(false);
  const [captureError, setCaptureError] = useState('');
  const [captureInitialCount, setCaptureInitialCount] = useState<number | null>(null);
  const captureReceived =
    open &&
    Boolean(qrDataUrl) &&
    captureInitialCount != null &&
    documentsCount > captureInitialCount;

  const resetForm = useCallback(() => {
    setFile(null);
    setName('');
    setCaptureUrl('');
    setQrDataUrl('');
    setCaptureToken('');
    setCaptureLimitLabel('');
    setCaptureError('');
    setCaptureInitialCount(null);
  }, []);

  const closeModal = useCallback(() => {
    if (captureToken) {
      closeDocumentCaptureSession(captureToken).catch((error) => {
        console.error('Error al cerrar sesion de captura movil:', error);
      });
    }
    resetForm();
    onClose();
  }, [captureToken, onClose, resetForm]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) {
      setFile(f);
      setName(f.name.replace(/\.[^/.]+$/, ''));
    }
  }

  async function handleSubmit() {
    if (!file) return;
    if (await onUpload(file, name || file.name)) closeModal();
    else
      setCaptureError(
        'No se pudo subir el archivo. Verifica que no exceda 10 MB e inténtalo de nuevo.',
      );
  }

  async function handleCreateCaptureSession() {
    setCreatingCaptureSession(true);
    setCaptureError('');
    try {
      if (captureToken) {
        await closeDocumentCaptureSession(captureToken).catch((error) => {
          console.error('Error al cerrar sesion de captura movil anterior:', error);
        });
      }
      const session = await createDocumentCaptureSession(clientId);
      const nextCaptureUrl = await buildMobileCaptureUrl(
        `/captura-documento/${encodeURIComponent(session.token)}`,
      );
      const nextQrDataUrl = await QRCode.toDataURL(nextCaptureUrl, {
        margin: 1,
        width: 240,
        color: {
          dark: getComputedStyle(document.documentElement).getPropertyValue('--brand-600').trim(),
        },
      });
      setCaptureUrl(nextCaptureUrl);
      setQrDataUrl(nextQrDataUrl);
      setCaptureToken(session.token);
      setCaptureLimitLabel(
        session.maxUploads
          ? `${session.uploadCount ?? 0}/${session.maxUploads} documentos permitidos`
          : '',
      );
      setCaptureInitialCount(documentsCount);
    } catch (error) {
      console.error('Error al crear sesion de captura movil:', error);
      setCaptureError('No se pudo generar el QR. Intenta de nuevo.');
    } finally {
      setCreatingCaptureSession(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
      onClick={closeModal}
    >
      <div
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[20px] border border-border-soft bg-card p-6 shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-text-primary">Subir documento</h3>
            <p className="mt-0.5 text-xs text-text-secondary">
              Selecciona un archivo o captura desde tu teléfono con QR.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={closeModal}
            className="flex size-9 items-center justify-center rounded-full bg-surface-subtle text-text-secondary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 rounded-2xl border border-primary-border bg-primary-soft p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-text-primary">Capturar con teléfono</p>
              <p className="mt-0.5 text-xs text-text-secondary">
                Genera un QR para tomar la foto desde el celular.
              </p>
            </div>
            <button
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-text-inverse transition hover:opacity-90 disabled:opacity-50"
              disabled={creatingCaptureSession}
              onClick={handleCreateCaptureSession}
              title="Generar QR de captura"
              type="button"
            >
              {creatingCaptureSession ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <QrCode className="h-4 w-4" />
              )}
            </button>
          </div>

          {qrDataUrl ? (
            <div className="mt-3 flex flex-col items-center rounded-xl bg-card p-4 text-center">
              <Image
                alt="QR para capturar documento con el teléfono"
                className="h-44 w-44"
                height={176}
                src={qrDataUrl}
                unoptimized
                width={176}
              />
              <p className="mt-3 text-xs font-medium text-text-secondary">
                {captureReceived
                  ? 'Documento recibido. Puedes subir otro desde el teléfono.'
                  : 'Escanea este QR con el teléfono.'}
              </p>
              {captureLimitLabel ? (
                <p className="mt-1 text-xs font-medium text-text-muted">{captureLimitLabel}</p>
              ) : null}
              <p className="mt-1 break-all text-[11px] text-text-muted">{captureUrl}</p>
            </div>
          ) : null}

          {captureError ? (
            <p className="mt-3 text-xs font-semibold text-state-danger">{captureError}</p>
          ) : null}
        </div>

        <div className="mb-4">
          <label className="mb-1.5 block text-xs font-semibold text-text-secondary">Archivo</label>
          <label className="flex h-24 cursor-pointer items-center justify-center rounded-2xl border-2 border-dashed border-border-strong-ui bg-surface-subtle px-4 text-center text-xs text-text-secondary transition hover:border-primary hover:bg-primary-soft/40">
            {file ? (
              <span className="font-semibold text-text-primary">{file.name}</span>
            ) : (
              <span>Haz clic para seleccionar un archivo (máx. 10 MB)</span>
            )}
            <input
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
              className="hidden"
              onChange={handleFileChange}
              type="file"
            />
          </label>
        </div>

        <div className="mb-5">
          <label className="mb-1.5 block text-xs font-semibold text-text-secondary">
            Nombre <span className="text-text-muted">(opcional)</span>
          </label>
          <input
            className="h-10 w-full rounded-xl border border-border-soft bg-surface-subtle px-3.5 text-sm text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary focus:ring-2 focus:ring-primary-soft"
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre del documento"
            value={name}
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            className="h-9 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
            disabled={uploading}
            onClick={closeModal}
            type="button"
          >
            Cancelar
          </button>
          <button
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-semibold text-text-inverse transition hover:opacity-90 disabled:opacity-50"
            disabled={!file || uploading}
            onClick={handleSubmit}
            type="button"
          >
            {uploading ? 'Subiendo...' : 'Subir'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ClientDocumentsTab({ clientId, onCountChange }: {
  clientId: number;
  onCountChange: (count: number | null) => void;
}) {
  const {
    data,
    loading,
    error,
    retry: refreshDocuments,
  } = useClientCache(
    `client-documents:${clientId}`,
    () => getDocuments(clientId),
    30_000,
    'No se pudieron cargar los documentos.',
  );
  const documents = data ?? [];
  useEffect(() => {
    onCountChange(data?.length ?? null);
  }, [data, onCountChange]);
  const [actionError, setActionError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    if (!showModal || loading) return;
    const timeout = window.setTimeout(refreshDocuments, 3000);
    return () => window.clearTimeout(timeout);
  }, [loading, refreshDocuments, showModal]);

  async function handleUpload(file: File, name: string) {
    setActionError('');
    setUploading(true);
    try {
      const fd = new FormData();
      await appendDocumentUploadFiles(fd, file);
      fd.append('name', name);
      fd.append('clientId', String(clientId));
      await createDocument(fd);
      refreshDocuments();
      return true;
    } catch {
      return false;
    } finally {
      setUploading(false);
    }
  }

  function handleDelete(id: string) {
    if (!window.confirm('¿Eliminar este documento?')) return;
    setActionError('');
    deleteDocument(id)
      .then(refreshDocuments)
      .catch(() => setActionError('No se pudo eliminar el documento.'));
  }

  async function handleRename(id: string, name: string) {
    await renameDocument(id, name);
    refreshDocuments();
  }

  return (
    <div className="space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-bold text-text-primary">Documentos del cliente</h2>
        <button
          aria-label="Subir documento"
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
          onClick={() => setShowModal(true)}
          type="button"
        >
          <Upload className="size-4" /> Subir documento
        </button>
      </div>
      {actionError && (
        <p role="alert" className="mb-3 text-xs text-state-danger">
          {actionError}
        </p>
      )}
      {error && <LoadError message={error} retry={refreshDocuments} />}
      <UploadModal
        open={showModal}
        clientId={clientId}
        documentsCount={documents.length}
        onClose={() => setShowModal(false)}
        onUpload={handleUpload}
        uploading={uploading}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {loading && !data ? (
          <div
            aria-label="Cargando documentos"
            role="status"
            className="col-span-full flex h-32 items-center gap-4 rounded-2xl bg-card p-4"
          >
            <SkeletonBone className="h-16 w-12 rounded-xl" />
            <div className="flex-1 space-y-3">
              <SkeletonBone className="h-3.5 w-40 max-w-full" />
              <SkeletonBone className="h-3 w-24 max-w-full" />
            </div>
          </div>
        ) : !data ? null : documents.length === 0 ? (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="col-span-full rounded-2xl border-2 border-dashed border-primary-border bg-primary-soft/40 px-3 py-6 text-center transition hover:border-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-primary"
          >
            <Upload className="mx-auto h-7 w-7 text-primary" />
            <span className="mt-2 block text-sm font-bold text-primary">
              Subir primer documento
            </span>
            <span className="mt-1 block text-xs text-text-secondary">
              Sube la cédula, pagarés o fotos desde el celular con QR.
            </span>
          </button>
        ) : (
          documents.map((doc) => (
            <DocumentCard key={doc.id} doc={doc} onDelete={handleDelete} onRename={handleRename} />
          ))
        )}
      </div>
    </div>
  );
}

function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-state-danger-bg p-4 text-xs font-semibold text-state-danger"
    >
      {message}
      <button
        type="button"
        className="h-9 rounded-full bg-card px-3 text-text-primary shadow-soft"
        onClick={retry}
      >
        Reintentar
      </button>
    </div>
  );
}

const historyDots: Record<string, string> = {
  Pago: 'bg-state-success-dot',
  Cliente: 'bg-state-info-dot',
  Préstamo: 'bg-primary',
  Nota: 'bg-state-warning-dot',
  Documento: 'bg-state-neutral-dot',
};

function ClientHistoryTab({ clientId }: { clientId: number }) {
  const {
    data: events,
    loading,
    error,
    retry,
  } = useClientCache(
    `client-history:${clientId}`,
    async () =>
      (await api.get<ApiResponse<ClientHistoryEntryRaw[]>>(`/audit/client/${clientId}/history`))
        .data.data,
    30_000,
    'No se pudo cargar el historial.',
  );
  return (
    <div className="p-6">
      {error && <LoadError message={error} retry={retry} />}
      {loading && !events ? (
        <div
          aria-label="Cargando historial"
          role="status"
          className="h-40 overflow-hidden rounded-2xl bg-card"
        >
          <TableRowSkeleton rows={2} />
        </div>
      ) : events?.length ? (
        <ol className="ml-1 space-y-6 border-l border-border-soft pl-6">
          {events.map((event, index) => (
            <li
              key={`${event.id}-${index}`}
              className="relative text-xs text-text-secondary [overflow-wrap:anywhere]"
            >
              <span
                className={`absolute -left-[29.5px] top-1 size-2.5 rounded-full ring-4 ring-card ${historyDots[event.type] ?? 'bg-state-neutral-dot'}`}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  {event.type}{' '}
                  {event.amount != null && (
                    <ScaledMoney
                      value={Number(event.amount)}
                      decimals={2}
                      className="ml-2 font-bold text-primary"
                    />
                  )}
                </span>
                <time dateTime={event.createdAt}>{fmtDate(event.createdAt)}</time>
              </div>
              <h3 className="mt-1 text-sm font-bold text-text-primary">{event.title}</h3>
              {event.detail && <p className="mt-1">{event.detail}</p>}
              <p className="mt-1 text-text-muted">{event.author}</p>
            </li>
          ))}
        </ol>
      ) : (
        !error && (
          <p className="py-8 text-center text-sm text-text-secondary">
            Sin actividad registrada para este cliente.
          </p>
        )
      )}
    </div>
  );
}

function ClientNotesBody({
  client,
  onNotesChange,
}: {
  client: ClientDetail;
  onNotesChange: (notes: string) => void;
}) {
  const { user } = useAuth();
  const notes = useMemo(() => parseClientNotes(client.notes), [client.notes]);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function edit(note?: ClientNote) {
    setError('');
    setDraft(note?.text ?? '');
    setEditing(note?.id ?? 'new');
  }

  async function persistNotes(updated: ClientNote[]) {
    if (saving) return;
    setSaving(true);
    setError('');
    const serialized = JSON.stringify(updated);
    try {
      await updateClient(client.id, { notes: serialized });
      onNotesChange(serialized);
      setEditing(null);
      setDraft('');
    } catch {
      setError('No se pudieron guardar los cambios. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  function saveNote() {
    const text = draft.trim();
    if (!text || editing == null) return;
    if (editing === 'new') {
      const id = Math.max(0, ...notes.map((note) => note.id)) + 1;
      void persistNotes([
        ...notes,
        { id, text, author: user?.name ?? 'Sistema', date: fmtLong(new Date()) },
      ]);
    } else {
      void persistNotes(notes.map((note) => (note.id === editing ? { ...note, text } : note)));
    }
  }

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-bold text-text-primary">Notas internas</h2>
        <button
          type="button"
          disabled={saving || typeof editing === 'number'}
          aria-expanded={editing === 'new'}
          aria-label={editing === 'new' ? 'Cancelar nota' : 'Nueva nota'}
          onClick={() => (editing === 'new' ? setEditing(null) : edit())}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-soft px-4 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse disabled:opacity-50"
        >
          {editing === 'new' ? <X className="size-4" /> : <Plus className="size-4" />}
          {editing === 'new' ? 'Cancelar nota' : 'Nueva nota'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-state-danger">
          {error}
        </p>
      )}
      {editing != null && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            saveNote();
          }}
        >
          <textarea
            autoFocus
            aria-label="Nota interna"
            placeholder="Escribe una nota…"
            value={draft}
            disabled={saving}
            onChange={(event) => setDraft(event.target.value)}
            className="min-h-24 w-full rounded-xl border border-border-strong-ui bg-surface-subtle p-3 text-sm focus:border-primary"
          />
          <div className="mt-2 flex justify-end gap-2 text-xs font-bold">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setEditing(null);
                setError('');
              }}
              className="h-9 rounded-full border border-border-soft px-3 text-text-secondary transition hover:bg-surface-subtle disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              disabled={saving || !draft.trim()}
              className="h-9 rounded-full bg-primary px-3 text-text-inverse transition hover:bg-primary-hover disabled:opacity-50"
            >
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
      {!notes.length && editing == null && (
        <p className="text-xs text-text-muted">Sin notas registradas. Usa + para agregar una.</p>
      )}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {notes.map((note) => (
          <article
            key={note.id}
            className="rounded-2xl border border-amber-400/25 bg-amber-400/10 p-3.5 [overflow-wrap:anywhere]"
          >
            <div className="flex items-start gap-2">
              <FileText className="mt-0.5 size-4 shrink-0 text-state-warning" />
              <p className="min-w-0 whitespace-pre-wrap text-[13px] font-medium leading-relaxed">
                {note.text}
              </p>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-text-secondary">
              <span className="text-[11px]">
                {[note.author, note.date].filter(Boolean).join(' · ')}
              </span>
              <div className="flex shrink-0">
                <button
                  type="button"
                  aria-label="Editar nota"
                  disabled={saving || editing != null}
                  className="rounded-full p-2 hover:bg-card hover:text-primary disabled:opacity-50"
                  onClick={() => edit(note)}
                >
                  <Pencil className="size-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Eliminar nota"
                  disabled={saving || editing != null}
                  className="rounded-full p-2 hover:bg-state-danger-bg hover:text-state-danger disabled:opacity-50"
                  onClick={() => {
                    if (window.confirm('¿Eliminar esta nota?'))
                      void persistNotes(notes.filter((item) => item.id !== note.id));
                  }}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function ClientInfoGrid({ clientData }: { clientData: ClientDetail }) {
  const groups = buildClientProfileGroups(clientData);

  return (
    <div className="divide-y divide-border-soft px-5 sm:px-6">
      {groups.map((group) => (
        <section key={group.title} className="py-5">
          <h2 className="text-[15px] font-bold tracking-tight text-text-primary">{group.title}</h2>
          <dl className="mt-3 grid grid-cols-1 gap-x-5 sm:grid-cols-2 lg:grid-cols-3">
            {group.items.map((item) => (
              <div
                key={item.label}
                className="min-w-0 border-b border-border-soft py-3 [overflow-wrap:anywhere]"
              >
                <dt className="text-xs text-text-muted">{item.label}</dt>
                <dd className="mt-1 text-sm font-semibold text-text-primary">{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

function ClientCardsPanel({
  client,
  onClientChange,
  embedded = false,
}: {
  client: ClientDetail;
  onClientChange: (patch: Partial<ClientDetail>) => void;
  embedded?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [bank, setBank] = useState<string>(PAYROLL_BANKS[0]);
  const [last4, setLast4] = useState('');
  const [label, setLabel] = useState('');
  const [storageLocation, setStorageLocation] = useState('');
  const [pin, setPin] = useState('');
  const [inCustody, setInCustody] = useState(true);
  const [savingCard, setSavingCard] = useState(false);
  const [savingDay, setSavingDay] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editStorageLocation, setEditStorageLocation] = useState('');
  const [editPin, setEditPin] = useState('');
  const [editClearPin, setEditClearPin] = useState(false);
  const [savingEditId, setSavingEditId] = useState<string | null>(null);
  const [revealCard, setRevealCard] = useState<ClientCardSummary | null>(null);
  const [error, setError] = useState('');

  const cards = (client.cards ?? []).filter((card) => card.active !== false);
  const payrollDay = client.payrollDay ?? '';

  async function handleAddCard(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const digits = last4.replace(/\D/g, '');
    const cleanPin = pin.replace(/\D/g, '');
    if (digits.length !== 4) {
      setError('Escribe los últimos 4 dígitos de la tarjeta.');
      return;
    }
    if (cleanPin && (cleanPin.length < 4 || cleanPin.length > 6)) {
      setError('El PIN de la tarjeta debe tener entre 4 y 6 dígitos.');
      return;
    }
    setSavingCard(true);
    setError('');
    try {
      const card = await addClientCard(client.id, {
        bank,
        last4: digits,
        label: label.trim() || undefined,
        storageLocation: storageLocation.trim() || undefined,
        inCustody,
        pin: cleanPin || undefined,
      });
      onClientChange({ cards: [...(client.cards ?? []), card] });
      invalidateAfterClientMutation(client.id);
      invalidateAfterPayrollMutation();
      setLast4('');
      setLabel('');
      setStorageLocation('');
      setPin('');
      setInCustody(true);
      setAdding(false);
    } catch {
      setError('No se pudo agregar la tarjeta. Revisa los datos e inténtalo de nuevo.');
    } finally {
      setSavingCard(false);
    }
  }

  function cancelEdit() {
    setEditingCardId(null);
    setEditStorageLocation('');
    setEditPin('');
    setEditClearPin(false);
  }

  function toggleEdit(card: ClientCardSummary) {
    if (editingCardId === card.id) {
      cancelEdit();
      return;
    }
    setEditingCardId(card.id);
    setEditStorageLocation(card.storageLocation ?? '');
    setEditPin('');
    setEditClearPin(false);
    setConfirmRemoveId(null);
    setError('');
  }

  async function handleSaveEdit(
    event: React.FormEvent<HTMLFormElement>,
    card: ClientCardSummary,
  ) {
    event.preventDefault();
    if (savingEditId) return;
    const cleanPin = editPin.replace(/\D/g, '');
    if (!editClearPin && cleanPin && (cleanPin.length < 4 || cleanPin.length > 6)) {
      setError('El PIN de la tarjeta debe tener entre 4 y 6 dígitos.');
      return;
    }
    const patch: UpdateClientCardDto = {
      storageLocation: editStorageLocation.trim() || null,
    };
    if (editClearPin) patch.pin = null;
    else if (cleanPin) patch.pin = cleanPin;
    setSavingEditId(card.id);
    setError('');
    try {
      const updated = await updateClientCard(client.id, card.id, patch);
      onClientChange({
        cards: (client.cards ?? []).map((item) => (item.id === card.id ? updated : item)),
      });
      invalidateAfterClientMutation(client.id);
      invalidateAfterPayrollMutation();
      cancelEdit();
    } catch {
      setError('No se pudo actualizar la tarjeta. Inténtalo de nuevo.');
    } finally {
      setSavingEditId(null);
    }
  }

  async function handleRemoveCard(cardId: string) {
    setRemovingId(cardId);
    setError('');
    try {
      await removeClientCard(client.id, cardId);
      onClientChange({ cards: (client.cards ?? []).filter((card) => card.id !== cardId) });
      invalidateAfterClientMutation(client.id);
      invalidateAfterPayrollMutation();
      setConfirmRemoveId(null);
    } catch {
      setError('No se pudo quitar la tarjeta. Inténtalo de nuevo.');
    } finally {
      setRemovingId(null);
    }
  }

  async function handlePayrollDayChange(value: string) {
    setSavingDay(true);
    setError('');
    try {
      await updateClient(client.id, { payrollDay: value || null });
      onClientChange({ payrollDay: value || null });
      invalidateAfterClientMutation(client.id);
      invalidateAfterPayrollMutation();
    } catch {
      setError('No se pudo guardar el día de nómina.');
    } finally {
      setSavingDay(false);
    }
  }

  return (
    <section
      aria-label="Tarjetas de cobro"
      className={
        embedded
          ? 'p-6'
          : 'rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <CreditCard className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
              Tarjetas de cobro
            </h2>
            <p className="mt-0.5 text-xs text-text-muted">
              Solo se guardan los últimos 4 dígitos. El PIN se guarda cifrado y solo puede verse con
              el PIN especial del personal.
            </p>
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
          <span className="whitespace-nowrap">Día de nómina</span>
          <select
            aria-label="Día de nómina"
            className="h-9 rounded-full border border-border-soft bg-surface-subtle px-3 text-xs font-semibold text-text-primary outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-primary/15 disabled:opacity-60"
            disabled={savingDay}
            onChange={(event) => void handlePayrollDayChange(event.target.value)}
            value={payrollDay}
          >
            {PAYROLL_DAY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-xs font-semibold text-state-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-4 space-y-2.5">
        {cards.length === 0 ? (
          <span className="block text-xs text-text-muted">Sin tarjetas registradas.</span>
        ) : (
          cards.map((card) => {
            const isEditing = editingCardId === card.id;
            return (
              <div
                key={card.id}
                className="rounded-2xl border border-border-soft bg-surface-subtle/60 p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-text-primary tabular-nums">
                    <CreditCard className="size-3.5 text-text-muted" aria-hidden="true" />
                    {card.bank} · •••• {card.last4}
                  </span>
                  {card.label ? (
                    <span className="text-[10px] font-semibold text-text-muted">{card.label}</span>
                  ) : null}
                  {card.storageLocation ? (
                    <span className="rounded-full bg-state-info-bg px-2 py-0.5 text-[10px] font-semibold text-state-info">
                      {card.storageLocation}
                    </span>
                  ) : null}
                  {card.inCustody ? (
                    <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary">
                      En custodia
                    </span>
                  ) : null}
                  {card.hasPin ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-state-success-bg px-2 py-0.5 text-[10px] font-semibold text-state-success">
                      <KeyRound className="size-3" aria-hidden="true" />
                      PIN guardado
                    </span>
                  ) : null}
                  <div className="ml-auto flex items-center gap-1">
                    {card.hasPin ? (
                      <button
                        type="button"
                        onClick={() => {
                          setRevealCard(card);
                          setError('');
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-[11px] font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
                      >
                        <KeyRound className="size-3.5" aria-hidden="true" />
                        Ver PIN
                      </button>
                    ) : null}
                    <button
                      type="button"
                      aria-expanded={isEditing}
                      aria-label={`Editar tarjeta ${card.bank} terminada en ${card.last4}`}
                      onClick={() => toggleEdit(card)}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[11px] font-bold transition ${
                        isEditing
                          ? 'bg-primary text-text-inverse'
                          : 'bg-surface-subtle text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      {isEditing ? 'Cerrar' : 'Editar'}
                    </button>
                    {confirmRemoveId === card.id ? (
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          className="rounded-full bg-state-danger-bg px-2.5 py-1 text-[10px] font-bold text-state-danger transition hover:bg-state-danger hover:text-text-inverse disabled:opacity-60"
                          disabled={removingId === card.id}
                          onClick={() => void handleRemoveCard(card.id)}
                        >
                          {removingId === card.id ? 'Quitando…' : 'Quitar'}
                        </button>
                        <button
                          type="button"
                          aria-label="Cancelar quitar tarjeta"
                          className="rounded-full bg-card p-1.5 text-text-muted transition hover:text-text-primary"
                          onClick={() => setConfirmRemoveId(null)}
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Quitar tarjeta ${card.bank} terminada en ${card.last4}`}
                        className="rounded-full p-1.5 text-text-muted transition hover:bg-state-danger-bg hover:text-state-danger"
                        onClick={() => setConfirmRemoveId(card.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {isEditing ? (
                  <form
                    className="mt-3 grid gap-3 border-t border-border-soft pt-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:items-end"
                    onSubmit={(event) => void handleSaveEdit(event, card)}
                  >
                    <label className="space-y-1.5 text-xs font-semibold text-text-secondary">
                      <span>Ubicación / Sobre</span>
                      <input
                        aria-label="Ubicación o sobre de la tarjeta"
                        className="h-10 w-full rounded-xl border border-border-soft bg-card px-3 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:ring-2 focus:ring-primary/15"
                        maxLength={60}
                        onChange={(event) => setEditStorageLocation(event.target.value)}
                        placeholder="Sobre #24"
                        value={editStorageLocation}
                      />
                    </label>
                    <div className="space-y-1.5">
                      <label className="block space-y-1.5 text-xs font-semibold text-text-secondary">
                        <span>
                          {card.hasPin
                            ? 'Nuevo PIN (opcional)'
                            : 'PIN de la tarjeta (4 a 6 dígitos)'}
                        </span>
                        <input
                          aria-label="PIN de la tarjeta"
                          autoComplete="new-password"
                          className="h-10 w-full rounded-xl border border-border-soft bg-card px-3 font-mono text-sm font-bold tracking-[0.3em] text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:ring-2 focus:ring-primary/15 disabled:opacity-50"
                          disabled={editClearPin}
                          inputMode="numeric"
                          maxLength={6}
                          onChange={(event) =>
                            setEditPin(event.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          pattern="[0-9]*"
                          placeholder={card.hasPin ? 'Dejar vacío para conservar' : 'Opcional'}
                          type="password"
                          value={editPin}
                        />
                      </label>
                      {card.hasPin ? (
                        <label className="flex items-center gap-2 text-[11px] font-semibold text-text-secondary">
                          <input
                            checked={editClearPin}
                            className="size-3.5 rounded border-border-soft accent-primary"
                            onChange={(event) => {
                              setEditClearPin(event.target.checked);
                              if (event.target.checked) setEditPin('');
                            }}
                            type="checkbox"
                          />
                          Quitar PIN guardado
                        </label>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        className="inline-flex h-10 items-center rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
                        disabled={savingEditId === card.id}
                        onClick={cancelEdit}
                      >
                        Cancelar
                      </button>
                      <button
                        className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-text-inverse transition hover:bg-primary-hover disabled:opacity-60"
                        disabled={savingEditId === card.id}
                        type="submit"
                      >
                        {savingEditId === card.id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Check className="size-3.5" />
                        )}
                        Guardar
                      </button>
                    </div>
                  </form>
                ) : null}
              </div>
            );
          })
        )}
        <button
          type="button"
          aria-expanded={adding}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-[11px] font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
          onClick={() => {
            setAdding((current) => !current);
            setError('');
          }}
        >
          {adding ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
          {adding ? 'Cancelar' : 'Agregar tarjeta'}
        </button>
      </div>

      {adding ? (
        <form
          className="mt-4 space-y-3 rounded-2xl border border-border-soft bg-surface-subtle/40 p-4"
          onSubmit={(event) => void handleAddCard(event)}
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1.5 text-xs font-semibold text-text-secondary">
              <span>Banco</span>
              <select
                aria-label="Banco de la tarjeta"
                className="h-10 w-full rounded-xl border border-border-soft bg-card px-3 text-sm font-medium text-text-primary outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-primary/15"
                onChange={(event) => setBank(event.target.value)}
                value={bank}
              >
                {PAYROLL_BANKS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-text-secondary">
              <span>Últimos 4</span>
              <input
                aria-label="Últimos 4 dígitos de la tarjeta"
                autoComplete="off"
                className="h-10 w-full rounded-xl border border-border-soft bg-card px-3 font-mono text-sm font-bold tracking-[0.2em] text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:ring-2 focus:ring-primary/15"
                inputMode="numeric"
                maxLength={4}
                onChange={(event) => setLast4(event.target.value.replace(/\D/g, '').slice(0, 4))}
                pattern="[0-9]*"
                placeholder="4821"
                value={last4}
              />
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-text-secondary">
              <span>Etiqueta (opcional)</span>
              <input
                aria-label="Etiqueta de la tarjeta"
                className="h-10 w-full rounded-xl border border-border-soft bg-card px-3 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:ring-2 focus:ring-primary/15"
                maxLength={40}
                onChange={(event) => setLabel(event.target.value)}
                placeholder="Nómina"
                value={label}
              />
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-text-secondary">
              <span>Ubicación / Sobre (opcional)</span>
              <input
                aria-label="Ubicación o sobre de la tarjeta"
                className="h-10 w-full rounded-xl border border-border-soft bg-card px-3 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:ring-2 focus:ring-primary/15"
                maxLength={60}
                onChange={(event) => setStorageLocation(event.target.value)}
                placeholder="Sobre #24"
                value={storageLocation}
              />
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-text-secondary">
              <span>PIN de la tarjeta (opcional, 4 a 6 dígitos)</span>
              <input
                aria-label="PIN de la tarjeta"
                autoComplete="new-password"
                className="h-10 w-full rounded-xl border border-border-soft bg-card px-3 font-mono text-sm font-bold tracking-[0.3em] text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:ring-2 focus:ring-primary/15"
                inputMode="numeric"
                maxLength={6}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                pattern="[0-9]*"
                placeholder="••••"
                type="password"
                value={pin}
              />
            </label>
          </div>
          <p className="text-[11px] font-medium text-text-muted">
            El PIN se guarda cifrado y solo puede verse con el PIN especial del personal.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
              <input
                checked={inCustody}
                className="size-4 rounded border-border-soft accent-primary"
                onChange={(event) => setInCustody(event.target.checked)}
                type="checkbox"
              />
              En custodia
            </label>
            <button
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-text-inverse transition hover:bg-primary-hover disabled:opacity-60"
              disabled={savingCard || last4.length !== 4}
              type="submit"
            >
              {savingCard ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
              Guardar
            </button>
          </div>
        </form>
      ) : null}

      <CardPinRevealModal
        open={Boolean(revealCard)}
        clientId={client.id}
        clientName={`${client.firstName} ${client.lastName}`.trim()}
        card={revealCard}
        onClose={() => setRevealCard(null)}
      />
    </section>
  );
}

export function ClientDetailPage({ clientId }: { clientId: number }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<ClientTab>('Préstamos');
  const cachedInitialClient = readClientCache<ClientDetail>(`client:${clientId}`);
  const [clientData, setClientData] = useState<ClientDetail | null>(
    cachedInitialClient?.data ?? null,
  );
  const [loading, setLoading] = useState(!cachedInitialClient);
  const [attempt, setAttempt] = useState(0);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [actionError, setActionError] = useState('');
  const deletingClientRef = useRef(false);
  const [documentCounts, setDocumentCounts] = useState<{
    clientId: number;
    count: number | null;
  } | null>(null);
  const updateDocumentsCount = useCallback(
    (count: number | null) => setDocumentCounts({ clientId, count }),
    [clientId],
  );

  useEffect(() => {
    let cancelled = false;
    const cached = readClientCache<ClientDetail>(`client:${clientId}`);
    queueMicrotask(() => {
      if (!cancelled) {
        if (cached) {
          setClientData(cached.data);
          setLoading(false);
        } else {
          setLoading(true);
        }
      }
    });
    if (cached && !cached.stale) {
      return () => {
        cancelled = true;
      };
    }
    fetchClientCache(`client:${clientId}`, () => getClient(clientId), 30_000)
      .then((data) => {
        if (!cancelled) setClientData(data);
      })
      .catch(() => {
        if (!cancelled && !cached) setClientData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, attempt]);

  const activeClient = clientData?.id === clientId ? clientData : (readClientCache<ClientDetail>(`client:${clientId}`)?.data ?? null);

  if (!activeClient && (loading || (clientData && clientData.id !== clientId))) {
    return (
      <PagePanelSkeleton variant="detail" tone="client" label="Cargando perfil del cliente" />
    );
  }

  if (!activeClient) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center bg-page px-4 text-center font-sans">
        <UserRound className="h-10 w-10 text-text-muted" />
        <p className="mt-3 text-base font-bold text-text-primary">No se pudo cargar el cliente</p>
        <p className="mt-1 text-xs text-text-secondary">
          Es posible que el registro haya sido eliminado o no tengas permisos para verlo.
        </p>
        <button
          type="button"
          className="mt-3 h-9 rounded-full bg-card px-4 text-sm font-bold text-primary shadow-soft"
          onClick={() => {
            setLoading(true);
            setAttempt((value) => value + 1);
          }}
        >
          Reintentar
        </button>
        <Link
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-xs font-semibold text-text-inverse"
          href="/clientes"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a clientes
        </Link>
      </div>
    );
  }

  const fullName = `${activeClient.firstName} ${activeClient.lastName}`.trim();
  const collectibleLoans = activeClient.loans.filter(isOpen);
  const activeLoans = collectibleLoans.length;
  const { totalPaid, totalBalance } = getClientLoanStats(activeClient.loans);
  const totalContract = totalPaid + totalBalance;
  const recoveryPct =
    totalContract > 0
      ? Math.max(0, Math.min(100, Math.round((totalPaid / totalContract) * 100)))
      : 0;
  const paidLoansCount = activeClient.loans.filter((loan) => loan.status === 'PAID').length;
  const clientPunctualityScore = punctualityScore(activeClient.loans);
  const punctualityMeta = getPunctualityMeta(clientPunctualityScore);
  const since = new Date(activeClient.createdAt)
    .toLocaleDateString('es-DO', { month: 'short', year: 'numeric' })
    .replace(' de ', ' ');
  const refreshHistory = () => {
    invalidateCachePrefix(`client-history:${clientId}`);
    setHistoryVersion((value) => value + 1);
  };
  const firstActiveLoan = collectibleLoans[0];
  const waPhone = formatWaPhone(activeClient.phone);
  const primaryPortfolio = getClientPrimaryPortfolio(activeClient.loans);
  const notesCount = parseClientNotes(activeClient.notes).length;
  const documentsCount = documentCounts?.clientId === activeClient.id ? documentCounts.count : null;

  const handleDeleteLoan = (loanId: string) => {
    invalidateAfterLoanMutation({ clientId });
    refreshHistory();
    invalidateCachePrefix('clients:');
    invalidateCachePrefix('client:');
    setClientData((current) =>
      current ? { ...current, loans: current.loans.filter((l) => l.id !== loanId) } : current,
    );
  };

  const handleClientPatch = (patch: Partial<ClientDetail>) => {
    setClientData((current) => (current ? { ...current, ...patch } : current));
  };

  const handleDeleteClient = async () => {
    if (deletingClientRef.current) return;
    if (
      !window.confirm('¿Estás seguro de eliminar este cliente? Esta acción no se puede deshacer.')
    )
      return;
    deletingClientRef.current = true;
    setDeleting(true);
    setActionError('');
    try {
      await deleteClient(clientId);
      invalidateAfterClientMutation(clientId);
      invalidateCachePrefix('clients:');
      invalidateCachePrefix('client:');
      router.push('/clientes');
    } catch {
      setDeleting(false);
      setActionError('No se pudo eliminar el cliente. Inténtalo de nuevo.');
    } finally {
      deletingClientRef.current = false;
    }
  };

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 font-sans text-text-primary tabular-nums sm:px-6 xl:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/clientes" className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted transition hover:text-primary">
          <ArrowLeft className="size-3.5" /> Clientes
        </Link>
      </div>

      {actionError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
        >
          <span>{actionError}</span>
          <button type="button" aria-label="Cerrar error" onClick={() => setActionError('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <header className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 size-56 rounded-full bg-white/10" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 right-24 size-44 rounded-full bg-white/8" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            {activeClient.photo ? (
              <div
                aria-label={fullName}
                className="size-16 shrink-0 rounded-[22px] bg-white/18 bg-cover bg-center ring-2 ring-white/25"
                role="img"
                style={{ backgroundImage: `url(${activeClient.photo})` }}
              />
            ) : (
              <div className="flex size-16 shrink-0 items-center justify-center rounded-[22px] bg-white/18 text-lg font-extrabold text-white ring-2 ring-white/25">
                {getInitials(activeClient.firstName, activeClient.lastName)}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-white [overflow-wrap:anywhere]">{fullName}</h1>
                <StatusBadge active={activeClient.active} />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/80">
                {!activeClient.identification?.trim() && !activeClient.phone?.trim() ? (
                  <Link href={`/clientes/${clientId}/editar`} className="font-medium hover:text-white hover:underline">
                    Completar teléfono o cédula →
                  </Link>
                ) : (
                  <>
                    {activeClient.identification?.trim() ? <span>{formatClientCedula(activeClient.identification)} ·</span> : null}
                    {activeClient.phone?.trim() ? (
                      <><a href={`tel:${activeClient.phone}`} className="font-medium hover:text-white">{formatClientPhone(activeClient.phone)}</a><span aria-hidden="true">·</span></>
                    ) : null}
                    {activeClient.city?.trim() || activeClient.address?.trim() ? (
                      <span className="max-w-full truncate sm:max-w-56" title={activeClient.city?.trim() || activeClient.address?.trim()}>{activeClient.city?.trim() || activeClient.address?.trim()} ·</span>
                    ) : null}
                  </>
                )}
                <span>Cliente desde {since}</span>
              </div>
              {((activeClient.cards?.length ?? 0) > 0 || activeClient.payrollDay) && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {(activeClient.cards ?? []).map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setActiveTab('Tarjetas')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs transition hover:bg-white/25"
                    >
                      <CreditCard className="size-3" aria-hidden="true" />
                      <span>{card.bank}</span>
                      <span className="tabular-nums">•••• {card.last4}</span>
                      {card.storageLocation ? (
                        <span className="text-white/80">· {card.storageLocation}</span>
                      ) : null}
                    </button>
                  ))}
                  {activeClient.payrollDay ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab('Tarjetas')}
                      className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs transition hover:bg-white/25"
                    >
                      {activeClient.payrollDay === '15_30'
                        ? 'Nómina 15 y 30'
                        : `Nómina día ${activeClient.payrollDay}`}
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            {waPhone && (
              <a
                href={`https://wa.me/${waPhone}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-full bg-white/15 px-3.5 text-white backdrop-blur-xs transition hover:bg-white/25"
              >
                <MessageCircle className="size-4" /> WhatsApp
              </a>
            )}
            <button type="button" onClick={() => setContactOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-full bg-white/15 px-3.5 text-white backdrop-blur-xs transition hover:bg-white/25">
              <PhoneCall className="size-4" /> Contactar
            </button>
            <Link
              href={`/prestamos/nuevo?cliente=${clientId}`}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/15 px-4 text-white backdrop-blur-xs transition hover:bg-white/25"
            >
              <Plus className="size-4" /> Préstamo
            </Link>
            <Link
              href={
                firstActiveLoan
                  ? `/prestamos/cobrar?loanId=${firstActiveLoan.id}`
                  : `/prestamos/nuevo?cliente=${clientId}`
              }
              className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 font-bold text-primary shadow-soft transition hover:bg-white/95 dark:text-teal-800"
            >
              <Banknote className="size-4" /> Registrar cobro
            </Link>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  aria-label="Más acciones"
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-xs transition hover:bg-white/25"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={6}
                  className="z-50 min-w-48 overflow-hidden rounded-[20px] border border-border-soft bg-card p-1.5 shadow-modal"
                >
                  <DropdownMenu.Item asChild>
                    <Link
                      href={`/clientes/${clientId}/editar`}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar cliente
                    </Link>
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                    onSelect={() => setContactOpen(true)}
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    Contactar cliente
                  </DropdownMenu.Item>
                  {firstActiveLoan && (
                    <DropdownMenu.Item asChild>
                      <Link
                        href={`/prestamos/${firstActiveLoan.id}/editar`}
                        className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        Editar préstamo
                      </Link>
                    </DropdownMenu.Item>
                  )}
                  <DropdownMenu.Separator className="mx-2 my-1 border-t border-border-soft" />
                  <DropdownMenu.Item
                    disabled={deleting}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-state-danger outline-none hover:bg-state-danger-bg"
                    onSelect={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      if (deleting) return;
                      void handleDeleteClient();
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {deleting ? 'Eliminando...' : 'Eliminar cliente'}
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </div>
        <div className="relative z-10 mt-7 grid grid-cols-2 gap-4 border-t border-white/15 pt-5 sm:grid-cols-4">
          <div className="min-w-0">
            <p className="text-xs text-white/80">Saldo pendiente</p>
            <ScaledMoney value={totalBalance} decimals={Number.isInteger(totalBalance) ? 0 : 2} className="mt-1 block text-2xl font-extrabold text-white" prefixClassName="text-white/75" />
            <p className="mt-1 text-xs text-white/80">{activeLoans} activos · {paidLoansCount} saldados</p>
          </div>
          <div className="min-w-0">
            <p className="text-xs text-white/80">Total pagado</p>
            <ScaledMoney value={totalPaid} decimals={0} className="mt-1 block text-2xl font-extrabold text-emerald-200" prefixClassName="text-emerald-200/75" />
            <p className="mt-1 text-xs text-white/80">{recoveryPct}% recuperado</p>
          </div>
          <div className="min-w-0">
            <p className="text-xs text-white/80">Cartera</p>
            <p className="mt-1 text-xl font-bold text-white [overflow-wrap:anywhere]">{primaryPortfolio}</p>
          </div>
          <div className="min-w-0">
            <p className="text-xs text-white/80">Puntualidad</p>
            <span className="mt-2 inline-flex flex-wrap items-center gap-1 rounded-full bg-white/18 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-xs">
              {clientPunctualityScore ?? '—'}/100 · {punctualityMeta.label}
            </span>
          </div>
        </div>
      </header>

      <section aria-label="Expediente del cliente" className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft px-6 py-4">
          <div role="group" aria-label="Secciones del cliente" className="inline-flex flex-wrap items-center gap-1 rounded-full bg-surface-subtle/90 p-1">
            {tabs.map((tab) => {
              const count =
                tab === 'Préstamos' ? activeClient.loans.length
                  : tab === 'Tarjetas' ? (activeClient.cards?.length ?? 0)
                    : tab === 'Documentos' ? documentsCount
                      : tab === 'Notas' ? notesCount
                        : null;
              return (
                <button
                  type="button"
                  key={tab}
                  aria-pressed={activeTab === tab}
                  onClick={() => setActiveTab(tab)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition ${activeTab === tab ? 'bg-primary text-text-inverse shadow-action' : 'text-text-secondary hover:text-text-primary'}`}
                >
                  {tab}
                  {count != null ? (
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${activeTab === tab ? 'bg-white/20 text-text-inverse' : 'bg-surface-muted-ui text-text-muted'}`}>
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {activeTab === 'Préstamos' ? (
            <span className="text-xs font-medium text-text-muted tabular-nums">{activeLoans} {activeLoans === 1 ? 'préstamo activo' : 'préstamos activos'}</span>
          ) : activeTab === 'Tarjetas' ? (
            <span className="text-xs font-medium text-text-muted">Bóveda cifrada · Solo últimos 4 dígitos</span>
          ) : activeTab === 'Perfil' ? (
            <Link href={`/clientes/${clientId}/editar`} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse">
              <Pencil className="size-3.5" /> Editar perfil
            </Link>
          ) : activeTab === 'Documentos' ? (
            <span className="text-xs font-medium text-text-muted">Bóveda digital · QR disponible</span>
          ) : activeTab === 'Notas' ? (
            <span className="text-xs font-medium text-text-muted">Visible solo para el equipo</span>
          ) : null}
        </div>
        {activeTab === 'Préstamos' ? (
          <ClientLoansTab
            clientId={activeClient.id}
            loans={activeClient.loans}
            onDeleteLoan={handleDeleteLoan}
            onError={setActionError}
            clientPunctualityScore={clientPunctualityScore}
          />
        ) : null}
        {activeTab === 'Tarjetas' ? (
          <ClientCardsPanel client={activeClient} onClientChange={handleClientPatch} embedded />
        ) : null}
        <div hidden={activeTab !== 'Documentos'}>
          <ClientDocumentsTab key={`docs-${activeClient.id}`} clientId={activeClient.id} onCountChange={updateDocumentsCount} />
        </div>
        <div hidden={activeTab !== 'Notas'}>
          <ClientNotesBody
            key={`notes-${activeClient.id}`}
            client={activeClient}
            onNotesChange={(notes) => {
              invalidateAfterClientMutation(clientId);
              invalidateCachePrefix('client:');
              invalidateCachePrefix('clients:');
              refreshHistory();
              setClientData((current) => (current ? { ...current, notes } : current));
            }}
          />
        </div>
        {activeTab === 'Historial' ? <ClientHistoryTab key={historyVersion} clientId={activeClient.id} /> : null}
        {activeTab === 'Perfil' ? <ClientInfoGrid clientData={activeClient} /> : null}
      </section>

      {contactOpen ? (
        <InteractionModal
          altPhone={activeClient.altPhone}
          clientId={activeClient.id}
          clientName={fullName}
          phone={activeClient.phone}
          onClose={() => setContactOpen(false)}
          onSaved={refreshHistory}
        />
      ) : null}
    </div>
  );
}

interface ClientHistoryEntryRaw {
  id: string;
  type: string;
  title: string;
  detail?: string;
  amount?: number;
  author: string;
  createdAt: string;
}
