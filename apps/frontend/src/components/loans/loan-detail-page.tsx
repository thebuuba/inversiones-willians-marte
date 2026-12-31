'use client';

import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';
import { toast } from '@/lib/toast';

import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  ArchiveX,
  AlertTriangle,
  ArrowLeft,
  Calculator,
  CalendarDays,
  ChevronDown,
  FileSignature,
  FolderOpen,
  MessageCircle,
  Pencil,
  PlusCircle,
  Phone,
  PhoneCall,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserRound,
  Wallet,
} from 'lucide-react';
import type { LoanReceipt } from '@inversiones/shared';
import {
  addLoanCapital,
  generateLoanReceipt,
  getLoan,
  type LoanDetail,
  type LoanDetailPayment,
  type LoanCapitalAdditionResult,
} from '@/lib/api/loans';
import { formatLoanCode, formatLoanDisbursementReceiptCode, formatLoanPaymentReceiptCode, getLoanPaymentSequence } from '@/lib/codes';
import { usePermissions } from '@/lib/use-permissions';
import {
  fetchClientCache,
  invalidateClientCache,
  readClientCache,
  writeClientCache,
} from '@/lib/client-cache';
import { useCacheRevalidationVersion } from '@/lib/use-client-cache';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { formatDop } from '@/lib/currency';
import {
  formatMonthlyInterestRate,
  getLoanTypeLabel,
} from '@/lib/loan-type';
import { getLoanStatusBadgeClass } from '@/lib/loan-status-visuals';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { polymetInputClass, polymetTextareaClass } from '@/components/ui/polymet-form-primitives';
import { actionMotionClass, buttonVariants, roundActionClass, roundActionTones } from '@/components/ui/visual-system';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import {
  getLoanDetailTotals,
  getLoanCollectionStatus,
  getScheduleDisplayStatus,
  getScheduleRemaining,
} from './loan-detail.helpers';
import { CollectionManagementPanel } from './collection-management-panel';
import { LoanCollateralsCard } from './loan-collaterals-card';
import { LoanDisbursementReceiptModal } from './loan-disbursement-receipt-modal';
import { LoanCapitalReceiptModal } from './loan-capital-receipt-modal';
import { LoanLegalDocumentsModal } from './loan-legal-documents-modal';
import { LoanPaymentReceiptModal } from './loan-payment-receipt-modal';
import { EditPaymentReceiptModal } from './edit-payment-receipt-modal';
import { LoanVoidPaymentModal } from './loan-void-payment-modal';
import { LoanWriteOffModal } from './loan-write-off-modal';
import { LoanPortfolioTab } from './loan-portfolio-tab';
import { LoanPayoffModal } from './loan-payoff-panel';
import {
  buildReminderWhatsApp,
  loadWhatsAppSettings,
  openWhatsAppLink,
} from '@/lib/whatsapp-smart';

const fmt = (value: number | string) => formatDop(value, { decimals: 2, space: true });
const fmtDate = (value: string) =>
  new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
const empty = '—';
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const roundInstallmentToHundred = (value: number) =>
  Number.isFinite(value) && value > 0 ? Math.round(value / 100) * 100 : 0;
const paymentPeriods: Record<string, number> = {
  DAILY: 360,
  WEEKLY: 52,
  BIWEEKLY: 26,
  MONTHLY: 12,
  QUARTERLY: 4,
};
const canvasClass =
  'min-h-screen w-full bg-page px-4 pb-10 pt-2 font-sans text-text-primary tabular-nums sm:px-6 xl:px-8';
const outlinePill =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-border-soft bg-card px-3.5 py-2 text-xs font-semibold text-text-primary shadow-soft transition hover:border-primary hover:text-primary disabled:opacity-50';
const primaryPill =
  `inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold shadow-md shadow-emerald-500/25 disabled:opacity-50 ${buttonVariants.primary}`;
const softPill =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-full bg-primary-soft px-3.5 py-2 text-xs font-semibold text-primary transition hover:bg-primary-border disabled:opacity-50';

type LoanTab = 'Cuotas' | 'Recibos' | 'Cartera' | 'Cobranza' | 'Garantias';
type LoanWithRevision = LoanDetail & { updatedAt?: string };
const loanTabs: Array<{ label: LoanTab; title: string; icon: typeof CalendarDays }> = [
  { label: 'Cuotas', title: 'Cuotas', icon: CalendarDays },
  { label: 'Recibos', title: 'Recibos y pagos', icon: ReceiptText },
  { label: 'Cartera', title: 'Cartera', icon: FolderOpen },
  { label: 'Cobranza', title: 'Cobranza', icon: PhoneCall },
  { label: 'Garantias', title: 'Garantías', icon: ShieldCheck },
];
const loanStatuses = [
  { value: 'ACTIVE', label: 'Activo' },
  { value: 'PAID', label: 'Pagado' },
  { value: 'OVERDUE', label: 'Vencido' },
  { value: 'RESTRUCTURED', label: 'Reestructurado' },
  { value: 'WRITTEN_OFF', label: 'Castigado' },
];
const paymentMethodLabels: Record<string, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  BANK_TRANSFER: 'Transferencia',
  DEPOSIT: 'Depósito',
  BANK_DEPOSIT: 'Depósito',
  CARD: 'Tarjeta',
  CREDIT_CARD: 'Tarjeta',
  Tarjeta: 'Tarjeta',
  CHECK: 'Cheque',
  CHEQUE: 'Cheque',
  OTHER: 'Otro',
};
const formatPaymentMethod = (method?: string | null) => {
  const key = method?.trim();
  if (!key) return empty;
  return paymentMethodLabels[key] ?? paymentMethodLabels[key.toUpperCase()] ?? key;
};

function HeaderIconTooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="group relative inline-flex">
      {children}
      <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white opacity-0 shadow-md group-hover:opacity-100 group-focus-within:opacity-100 dark:bg-slate-100 dark:text-slate-900">
        {label}
      </span>
    </span>
  );
}

function StatusBadge({
  status,
  dueDate,
  graceDays = 7,
  frosted = false,
  compact = false,
}: {
  status: string;
  dueDate?: string;
  graceDays?: number;
  frosted?: boolean;
  compact?: boolean;
}) {
  const label = dueDate
    ? getScheduleDisplayStatus(status, dueDate, new Date(), graceDays)
    : (loanStatuses.find((item) => item.value === status)?.label ??
      (
        { PARTIAL: 'Parcial', PENDING: 'Pendiente', CANCELLED: 'Cancelado' } as Record<
          string,
          string
        >
      )[status] ??
      status);
  return (
    <span
      className={`inline-flex rounded-full font-semibold ${compact ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'} ${frosted ? 'bg-white/18 text-white backdrop-blur-xs' : getLoanStatusBadgeClass(label)}`}
    >
      {label}
    </span>
  );
}

export function LoanDetailPage({ loanId }: { loanId: string }) {
  return <LoanDetailWorkspace key={loanId} loanId={loanId} />;
}

function LoanDetailWorkspace({ loanId }: { loanId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const from = searchParams.get('from');
  const fromPortfolioId = searchParams.get('portfolioId');
  const isFromPayroll = from === 'nomina';
  const isFromPortfolio = from === 'cartera';
  const collectParams = new URLSearchParams({ loanId });
  if (from) collectParams.set('from', from);
  if (fromPortfolioId) collectParams.set('portfolioId', fromPortfolioId);
  const collectHref = `/prestamos/cobrar?${collectParams.toString()}`;
  const { can, canAny } = usePermissions();
  const canCollect = can('payments.create');
  const canEditLoan = canAny(['loans.edit', 'loans.editConditions']);
  const canEditConditions = can('loans.editConditions');
  const canAddCapitalPermission = can('loans.addCapital');
  const canEditPayments = can('payments.edit');
  const canVoidPayments = can('payments.void');
  const canWriteOffLoans = can('loans.writeOff');
  const cachedInitialLoan = readClientCache<LoanWithRevision>(`loan:${loanId}`);
  const [loan, setLoan] = useState<LoanWithRevision | null>(cachedInitialLoan?.data ?? null);
  const [loading, setLoading] = useState(!cachedInitialLoan);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loanRevision, setLoanRevision] = useState(0);
  const cacheVersion = useCacheRevalidationVersion(`loan:${loanId}`);
  const [payoffDate, setPayoffDate] = useState(today);
  const [payoffOpen, setPayoffOpen] = useState(false);
  const [capitalAmount, setCapitalAmount] = useState('');
  const [capitalDate, setCapitalDate] = useState(today);
  const [capitalNotes, setCapitalNotes] = useState('');
  const [capitalError, setCapitalError] = useState<string | null>(null);
  const [capitalSaving, setCapitalSaving] = useState(false);
  const [capitalSaved, setCapitalSaved] = useState(false);
  const capitalSubmitting = useRef(false);
  const capitalAmountRef = useRef<HTMLInputElement>(null);
  const [agreementOpen, setAgreementOpen] = useState(searchParams.get('agreement') === '1');
  const [activeTab, setActiveTab] = useState<LoanTab>(
    searchParams.get('agreement') === '1' ? 'Cobranza' : 'Cuotas',
  );
  const [openReceipt, setOpenReceipt] = useState<LoanReceipt | null>(null);
  const [openCapitalReceipt, setOpenCapitalReceipt] =
    useState<LoanCapitalAdditionResult | null>(null);
  const [receiptSaving, setReceiptSaving] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const receiptSubmitting = useRef(false);
  const [viewingPayment, setViewingPayment] = useState<LoanDetailPayment | null>(null);
  const [editingPayment, setEditingPayment] = useState<LoanDetailPayment | null>(null);
  const [voidingPayment, setVoidingPayment] = useState<LoanDetailPayment | null>(null);
  const [legalDocsOpen, setLegalDocsOpen] = useState(false);
  const [writeOffOpen, setWriteOffOpen] = useState(false);
  const [scheduleFilter, setScheduleFilter] = useState<'Todas' | 'Pagadas' | 'Pendientes'>('Todas');
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void loadWhatsAppSettings().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const handleOutside = (event: PointerEvent | MouseEvent) => {
      if (!actionsMenuRef.current?.contains(event.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActionsMenuOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [actionsMenuOpen]);

  const loadLoan = useCallback(async () => {
    try {
      invalidateClientCache(`loan:${loanId}`);
      const nextLoan = await getLoan(loanId);
      writeClientCache(`loan:${loanId}`, nextLoan, 30_000);
      setLoan(nextLoan);
      setLoadError(null);
      setLoanRevision((value) => value + 1);
    } catch (cause) {
      setLoadError('No se pudo actualizar el detalle del préstamo.');
      throw cause;
    } finally {
      setLoading(false);
    }
  }, [loanId]);

  useEffect(() => {
    let active = true;
    const cached = readClientCache<LoanDetail>(`loan:${loanId}`);
    if (cached && !cached.stale) return;
    fetchClientCache(`loan:${loanId}`, () => getLoan(loanId), 30_000)
      .then((nextLoan) => {
        if (active) {
          setLoan(nextLoan);
          setLoadError(null);
        }
      })
      .catch(() => {
        if (active) setLoadError('No se pudo cargar el detalle del préstamo.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loanId, cacheVersion]);

  useEffect(() => {
    const syncTab = () => {
      const tab =
        window.location.hash === '#calendario-cuotas'
          ? 'Cuotas'
          : window.location.hash === '#recibos-pagos'
            ? 'Recibos'
            : null;
      if (tab) setActiveTab(tab);
    };
    const timer = window.setTimeout(() => {
      if (searchParams.get('agreement') === '1') {
        setActiveTab('Cobranza');
        setAgreementOpen(true);
      } else {
        syncTab();
      }
    }, 0);
    window.addEventListener('hashchange', syncTab);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('hashchange', syncTab);
    };
  }, [searchParams]);

  const totals = useMemo(
    () =>
      loan
        ? getLoanDetailTotals({
            principal: Number(loan.principal),
            balance: Number(loan.balance),
            totalAmount: Number(loan.totalAmount),
            term: loan.term,
            payments: loan.payments.map((payment) => ({ amount: Number(payment.amount) })),
            schedule: loan.schedule,
          })
        : null,
    [loan],
  );
  async function handleAddCapital(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loan || capitalSubmitting.current) return;
    const amount = Number(capitalAmount);
    if (!capitalSaved && (!Number.isFinite(amount) || amount <= 0 || !capitalDate)) {
      setCapitalError('Ingresa un monto válido y una fecha efectiva.');
      return;
    }
    if (!capitalSaved && loan.startDate && capitalDate < loan.startDate.slice(0, 10)) {
      setCapitalError(
        `La fecha efectiva no puede ser anterior al inicio del préstamo (${fmtDate(loan.startDate)}).`,
      );
      return;
    }
    capitalSubmitting.current = true;
    setCapitalSaving(true);
    setCapitalError(null);
    let persisted = capitalSaved;
    try {
      let createdMovement: LoanCapitalAdditionResult | null = null;
      if (!capitalSaved) {
        createdMovement = await addLoanCapital(loan.id, {
          amount,
          effectiveDate: capitalDate,
          notes: capitalNotes.trim() || undefined,
        });
        persisted = true;
        setCapitalSaved(true);
        invalidateAfterLoanMutation({ loanId: loan.id, clientId: loan.clientId, portfolioId: loan.portfolio?.id });
      }
      await loadLoan();
      setCapitalAmount('');
      setCapitalNotes('');
      setCapitalSaved(false);
      if (createdMovement) {
        const previousPrincipal =
          createdMovement.previousPrincipal ?? Number(loan.principal);
        setOpenCapitalReceipt({
          ...createdMovement,
          movementNumber:
            createdMovement.movementNumber ?? (loan.capitalMovements?.length ?? 0) + 1,
          previousPrincipal,
          newPrincipal: createdMovement.newPrincipal ?? previousPrincipal + amount,
          previousInstallment:
            createdMovement.previousInstallment ?? estimateInstallment(previousPrincipal),
          newInstallment:
            createdMovement.newInstallment ?? estimateInstallment(previousPrincipal + amount),
          preservedUnpaidCount:
            createdMovement.preservedUnpaidCount ?? priorUnpaidSchedules.length,
        });
        toast.success('Capital agregado correctamente.');
      }
    } catch {
      setCapitalError(
        persisted
          ? 'El capital se agregó, pero no se pudo actualizar la vista. Reintenta actualizar.'
          : 'No se pudo agregar capital a este préstamo.',
      );
    } finally {
      capitalSubmitting.current = false;
      setCapitalSaving(false);
    }
  }

  function focusAddCapital() {
    setActionsMenuOpen(false);
    setActiveTab('Recibos');
    window.requestAnimationFrame(() => {
      document.getElementById('add-capital-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      window.requestAnimationFrame(() => capitalAmountRef.current?.focus());
    });
  }

  async function handleReceipt() {
    if (!loan || receiptSubmitting.current) return;
    if (loan.receipt) {
      setOpenReceipt(loan.receipt);
      return;
    }
    receiptSubmitting.current = true;
    setReceiptSaving(true);
    setReceiptError(null);
    try {
      const receipt = await generateLoanReceipt(loan.id);
      setLoan((current) => (current ? { ...current, receipt } : current));
      invalidateClientCache(`loan:${loan.id}`);
      setOpenReceipt(receipt);
    } catch {
      setReceiptError('No se pudo generar el recibo. Inténtalo de nuevo.');
    } finally {
      receiptSubmitting.current = false;
      setReceiptSaving(false);
    }
  }

  function retryLoan() {
    void loadLoan().catch(() => undefined);
  }

  useShortcutAction(
    'new',
    () => {
      if (canCollect && loan && loan.status !== 'PAID') router.push(collectHref);
    },
    { enabled: Boolean(canCollect && loan && loan.status !== 'PAID') },
  );

  if (!loan && loading)
    return (
      <PagePanelSkeleton variant="detail" tone="client" label="Cargando préstamo" />
    );
  if (!loan || !totals)
    return (
      <main className={canvasClass}>
        <section className="rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
          <h1 className="text-2xl font-bold tracking-tight">Detalle del préstamo</h1>
          <p role="alert" className="mt-3 text-sm text-state-danger">
            {loadError ?? 'Préstamo no encontrado.'}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={retryLoan} className={primaryPill}>
              Reintentar
            </button>
            <Link href="/prestamos" className={outlinePill}>
              Volver a préstamos
            </Link>
          </div>
        </section>
      </main>
    );

  const clientName = `${loan.client.firstName} ${loan.client.lastName}`;
  const frequency =
    (
      {
        DAILY: 'Diario',
        WEEKLY: 'Semanal',
        BIWEEKLY: 'Quincenal',
        MONTHLY: 'Mensual',
        QUARTERLY: 'Trimestral',
      } as Record<string, string>
    )[loan.paymentFreq] ?? loan.paymentFreq;
  const interestType = getLoanTypeLabel(loan.interestType, loan.interestRate);
  const nextSchedule = [...loan.schedule]
    .filter((row) => row.status !== 'PAID' && row.status !== 'CANCELLED')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0] ?? null;
  const pendingLateFee = (loan.lateFees ?? [])
    .filter((fee) => !fee.paid)
    .reduce((sum, fee) => sum + Math.max(0, Number(fee.amount) - Number(fee.paidAmount ?? 0)), 0);
  const totalScheduled = loan.schedule.reduce((sum, row) => sum + Number(row.amount), 0);
  const addedCapital = (loan.capitalMovements ?? []).reduce(
    (sum, movement) => sum + Number(movement.amount),
    0,
  );
  const canAddCapital =
    canAddCapitalPermission &&
    loan.interestType === 'INDEFINITE' &&
    ['ACTIVE', 'OVERDUE'].includes(loan.status);
  const previousPrincipal = Number(loan.principal);
  const parsedAmount = Number(capitalAmount);
  const validParsedAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
  const nextPrincipal = previousPrincipal + validParsedAmount;
  const periodicRate =
    Number(loan.interestRate) / 100 / (paymentPeriods[loan.paymentFreq] ?? 12);
  const estimateInstallment = (principal: number) =>
    roundInstallmentToHundred(principal * periodicRate);
  const currentEstInstallment = estimateInstallment(previousPrincipal);
  const nextEstInstallment = estimateInstallment(nextPrincipal);
  const priorUnpaidSchedules = loan.schedule.filter(
    (row) =>
      ['PENDING', 'PARTIAL', 'OVERDUE'].includes(row.status) &&
      Boolean(capitalDate) &&
      row.dueDate.slice(0, 10) <= capitalDate,
  );
  const isBeforeStartDate = Boolean(
    capitalDate && loan.startDate && capitalDate < loan.startDate.slice(0, 10),
  );
  const lastMovementDate = (loan.capitalMovements ?? [])
    .map((movement) => movement.effectiveDate.slice(0, 10))
    .sort((a, b) => b.localeCompare(a))[0];
  const isBeforePreviousMovement = Boolean(
    lastMovementDate && capitalDate && capitalDate < lastMovementDate,
  );
  const originalPrincipal = Math.max(0, Number(loan.principal) - addedCapital);
  const sortedCapitalMovements = [...(loan.capitalMovements ?? [])].sort(
    (a, b) =>
      a.effectiveDate.localeCompare(b.effectiveDate) || a.createdAt.localeCompare(b.createdAt),
  );
  const capitalHistory: LoanCapitalAdditionResult[] = sortedCapitalMovements.map(
    (movement, index) => {
      const movementPreviousPrincipal =
        originalPrincipal +
        sortedCapitalMovements
          .slice(0, index)
          .reduce((sum, previousMovement) => sum + Number(previousMovement.amount), 0);
      const movementNewPrincipal = movementPreviousPrincipal + Number(movement.amount);
      return {
        ...movement,
        movementNumber: index + 1,
        previousPrincipal: movementPreviousPrincipal,
        newPrincipal: movementNewPrincipal,
        previousInstallment: estimateInstallment(movementPreviousPrincipal),
        newInstallment: estimateInstallment(movementNewPrincipal),
        preservedUnpaidCount: loan.schedule.filter(
          (row) =>
            ['PENDING', 'PARTIAL', 'OVERDUE'].includes(row.status) &&
            row.dueDate.slice(0, 10) <= movement.effectiveDate.slice(0, 10),
        ).length,
      };
    },
  );
  const latestCapitalDate = capitalHistory
    .map((movement) => movement.effectiveDate.slice(0, 10))
    .sort((a, b) => b.localeCompare(a))[0];
  const currentRegularAmount = Number(loan.totalAmount);
  const isHistoricalCapitalSchedule = (row: LoanDetail['schedule'][number]) =>
    Boolean(
      latestCapitalDate &&
        ['PENDING', 'PARTIAL', 'OVERDUE'].includes(row.status) &&
        row.dueDate.slice(0, 10) <= latestCapitalDate &&
        Number(row.amount) < currentRegularAmount,
    );
  const hasHistoricalCapitalSchedules = loan.schedule.some(isHistoricalCapitalSchedule);
  let whatsappPhone = loan.client.phone?.replace(/\D/g, '') ?? '';
  if (/^(809|829|849)\d{7}$/.test(whatsappPhone)) whatsappPhone = `1${whatsappPhone}`;
  if (whatsappPhone.startsWith('00')) whatsappPhone = whatsappPhone.slice(2);

  async function handleWhatsAppReminder() {
    if (!loan || !loan.client.phone) return;
    const todayIso = today();
    const overdueRows = loan.schedule.filter(
      (item) =>
        item.status !== 'PAID' &&
        item.status !== 'CANCELLED' &&
        (item.status === 'OVERDUE' || item.dueDate.slice(0, 10) < todayIso),
    );
    const oldestOverdue = [...overdueRows].sort((a, b) =>
      a.dueDate.localeCompare(b.dueDate),
    )[0];
    const overdueDays = oldestOverdue
      ? Math.max(
          1,
          Math.floor(
            (new Date(`${todayIso}T12:00:00`).getTime() -
              new Date(`${oldestOverdue.dueDate.slice(0, 10)}T12:00:00`).getTime()) /
              86_400_000,
          ),
        )
      : 0;
    const overdueTotal = overdueRows.reduce(
      (sum, row) =>
        sum + getScheduleRemaining(Number(row.amount), Number(row.paidAmount ?? 0)),
      0,
    );
    const reminderAmount =
      overdueTotal > 0
        ? overdueTotal + pendingLateFee
        : nextSchedule
          ? getScheduleRemaining(
              Number(nextSchedule.amount),
              Number(nextSchedule.paidAmount ?? 0),
            )
          : Number(loan.balance);
    try {
      const result = await buildReminderWhatsApp({
        phone: loan.client.phone,
        clientName,
        loanNumber: formatLoanCode(loan.loanNumber),
        amount: reminderAmount,
        balance: Number(loan.balance),
        dueDate: oldestOverdue?.dueDate ?? nextSchedule?.dueDate ?? loan.nextPaymentDate,
        overdueDays,
      });
      const fallbackUrl = whatsappPhone
        ? `https://wa.me/${whatsappPhone}?text=${encodeURIComponent(result.text)}`
        : null;
      const targetUrl = result.url ?? fallbackUrl;
      if (targetUrl && openWhatsAppLink(targetUrl)) return;
    } catch {
      // Fall back to direct wa.me link below if template building fails.
    }
    if (whatsappPhone) {
      openWhatsAppLink(`https://wa.me/${whatsappPhone}`);
    }
  }

  const principalPart = Number(loan.principal) || 0;
  const scheduledInterestPart = Math.max(0, totalScheduled - principalPart);
  const interestPart = loan.interestType === 'INDEFINITE' && scheduledInterestPart === 0
    ? loan.schedule.reduce((sum, row) => sum + Number(row.interestPart || 0), 0) || totalScheduled
    : scheduledInterestPart;
  const donutTotal = principalPart + interestPart;
  const circumference = 2 * Math.PI * 52;
  const conditionTiles = [
    { label: 'Capital', value: <ScaledMoney value={Number(loan.principal)} decimals={2} />, tone: 'bg-violet-50 dark:bg-violet-500/10' },
    { label: 'Cuota', value: nextSchedule ? fmt(nextSchedule.amount) : fmt(loan.totalAmount), tone: 'bg-emerald-50 dark:bg-emerald-500/10' },
    { label: 'Frecuencia', value: frequency, tone: 'bg-sky-50 dark:bg-sky-500/10' },
    { label: 'Interés mensual', value: formatMonthlyInterestRate(loan.interestRate, loan.paymentFreq), tone: 'bg-amber-50 dark:bg-amber-500/10' },
    { label: 'Desembolso', value: loan.startDate ? fmtDate(loan.startDate) : empty, tone: 'bg-violet-50 dark:bg-violet-500/10' },
    { label: 'Tipo', value: interestType, tone: 'bg-emerald-50 dark:bg-emerald-500/10' },
    { label: 'Cartera', value: loan.portfolio?.name ?? 'Sin cartera', tone: 'bg-sky-50 dark:bg-sky-500/10' },
    { label: 'Mora acumulada', value: pendingLateFee > 0 ? fmt(pendingLateFee) : 'Al día', tone: pendingLateFee > 0 ? 'bg-rose-50 dark:bg-rose-500/10' : 'bg-amber-50 dark:bg-amber-500/10' },
  ];
  const filteredSchedules = loan.schedule.filter((row) => scheduleFilter === 'Todas' || (scheduleFilter === 'Pagadas' ? row.status === 'PAID' : row.status !== 'PAID' && row.status !== 'CANCELLED'));

  const returnPortfolioId = fromPortfolioId || loan.portfolio?.id || null;

  return (
    <main className={canvasClass}>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link href={`/clientes/${loan.clientId}`} aria-label="Volver al cliente" className={`flex size-10 shrink-0 items-center justify-center rounded-full bg-card text-text-primary shadow-card hover:-translate-x-0.5 hover:bg-surface-subtle ${actionMotionClass}`}>
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
          <div className="min-w-0">
            {(isFromPayroll || (isFromPortfolio && returnPortfolioId)) && (
              <nav aria-label="Navegación del préstamo" className="mb-2 flex flex-wrap gap-2">
                {isFromPayroll && <Link href="/nomina" className={`${softPill} ${actionMotionClass}`}>Volver a nómina</Link>}
                {isFromPortfolio && returnPortfolioId && <Link href={`/carteras/${encodeURIComponent(returnPortfolioId)}`} className={`${softPill} ${actionMotionClass}`}>Volver a cartera</Link>}
              </nav>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Link href={`/clientes/${loan.clientId}`} className="font-semibold text-text-muted transition hover:text-primary">{clientName}</Link>
              {loan.portfolio?.id ? (
                <Link href={`/carteras/${encodeURIComponent(loan.portfolio.id)}`} aria-label={`Ver cartera: ${loan.portfolio.name}`} title="Ir a la cartera" className="inline-flex items-center rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-semibold text-violet-700 transition hover:bg-violet-200/80 dark:bg-violet-500/15 dark:text-violet-300">{loan.portfolio.name}</Link>
              ) : (
                <Link href={`/prestamos/${loan.id}/editar`} aria-label="Asignar cartera" title="Asignar cartera" className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-text-muted transition hover:bg-primary-soft hover:text-primary">Sin cartera</Link>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-[28px]">Préstamo <span className="font-normal text-text-muted">#{formatLoanCode(loan.loanNumber)}</span></h1>
              <StatusBadge status={['PAID', 'RESTRUCTURED', 'WRITTEN_OFF'].includes(loan.status) ? loan.status : getLoanCollectionStatus(loan, new Date(), loan.graceDays ?? 7)} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {loan.client.phone && <>
            <HeaderIconTooltip label="Llamar"><a href={`tel:${loan.client.phone}`} aria-label="Llamar" className={`${roundActionClass} ${roundActionTones.call}`}><Phone className="size-4" aria-hidden="true" /></a></HeaderIconTooltip>
            <HeaderIconTooltip label="WhatsApp"><button type="button" aria-label="WhatsApp" onClick={() => void handleWhatsAppReminder()} className={`${roundActionClass} ${roundActionTones.message}`}><MessageCircle className="size-4" aria-hidden="true" /></button></HeaderIconTooltip>
          </>}
          <HeaderIconTooltip label="Recibo de desembolso"><button type="button" aria-label="Recibo de desembolso" disabled={receiptSaving} onClick={() => void handleReceipt()} className={`${roundActionClass} ${roundActionTones.statement} disabled:opacity-50`}><ReceiptText className="size-4" aria-hidden="true" /></button></HeaderIconTooltip>
          <HeaderIconTooltip label="Documentos legales"><button type="button" aria-label="Documentos legales" onClick={() => setLegalDocsOpen(true)} className={`${roundActionClass} ${roundActionTones.credit}`}><FileSignature className="size-4" aria-hidden="true" /></button></HeaderIconTooltip>
          {canEditLoan && <HeaderIconTooltip label="Editar préstamo"><Link href={`/prestamos/${loan.id}/editar`} aria-label="Editar préstamo" className={`${roundActionClass} ${roundActionTones.edit}`}><Pencil className="size-4" aria-hidden="true" /></Link></HeaderIconTooltip>}
          <div ref={actionsMenuRef} className="relative z-30">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={actionsMenuOpen}
              onClick={() => setActionsMenuOpen((open) => !open)}
              className={`${outlinePill} h-11 ${actionMotionClass}`}
            >
              Acciones
              <ChevronDown
                className={`size-4 transition-transform ${actionsMenuOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {actionsMenuOpen && (
              <div
                role="menu"
                aria-label="Acciones del préstamo"
                className="absolute right-0 top-[calc(100%+8px)] z-40 w-60 rounded-[20px] border border-border-soft bg-card p-1.5 text-text-primary shadow-modal dark:ring-1 dark:ring-white/10"
              >
                {canCollect && loan.status !== 'PAID' && (
                  <Link
                    href={collectHref}
                    role="menuitem"
                    onClick={() => setActionsMenuOpen(false)}
                    className="flex w-full items-center gap-2.5 rounded-xl bg-primary-soft/70 px-3 py-2.5 text-left text-xs font-bold text-primary transition hover:bg-primary-soft"
                  >
                    <Wallet className="size-4 shrink-0" aria-hidden="true" />
                    Registrar pago
                    <ShortcutBadge keys={['N']} tone="soft" className="ml-auto" />
                  </Link>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    setPayoffOpen(true);
                  }}
                  className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-primary-soft hover:text-primary"
                >
                  <Calculator className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  Saldar / Cotizar
                </button>
                {canAddCapital && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={focusAddCapital}
                    className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-primary-soft hover:text-primary"
                  >
                    <PlusCircle className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    Sumar capital
                  </button>
                )}
                {canEditLoan && (
                  <Link
                    href={`/prestamos/${loan.id}/editar`}
                    role="menuitem"
                    onClick={() => setActionsMenuOpen(false)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-surface-subtle ${loan.status !== 'PAID' ? 'mt-0.5' : ''}`}
                  >
                    <Pencil className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                    Editar préstamo
                  </Link>
                )}
                <button
                  type="button"
                  role="menuitem"
                  disabled={receiptSaving}
                  onClick={() => {
                    setActionsMenuOpen(false);
                    void handleReceipt();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-surface-subtle disabled:opacity-50"
                >
                  <ReceiptText className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                  {receiptSaving ? 'Generando recibo…' : 'Ver recibo de desembolso'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    setLegalDocsOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
                >
                  <FileSignature className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                  Documentos legales
                </button>
                <Link
                  href={`/clientes/${loan.clientId}`}
                  role="menuitem"
                  onClick={() => setActionsMenuOpen(false)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
                >
                  <UserRound className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                  Ver perfil del cliente
                </Link>
                {loan.client.phone && (
                  <>
                    <div className="my-1 border-t border-border-soft" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        void handleWhatsAppReminder();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
                    >
                      <MessageCircle className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                      WhatsApp
                    </button>
                    <a
                      href={`tel:${loan.client.phone}`}
                      role="menuitem"
                      onClick={() => setActionsMenuOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
                    >
                      <Phone className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                      Llamar
                    </a>
                  </>
                )}
                {canWriteOffLoans && loan.status !== 'PAID' && (
                  <>
                    <div className="my-1 border-t border-border-soft" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        setWriteOffOpen(true);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition ${
                        loan.status === 'WRITTEN_OFF'
                          ? 'text-primary hover:bg-primary-soft'
                          : 'text-state-danger hover:bg-state-danger-bg'
                      }`}
                    >
                      {loan.status === 'WRITTEN_OFF' ? (
                        <>
                          <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
                          Reactivar préstamo
                        </>
                      ) : (
                        <>
                          <ArchiveX className="size-4 shrink-0" aria-hidden="true" />
                          Castigar préstamo
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {canCollect && loan.status !== 'PAID' && <Link href={collectHref} className={primaryPill}><Wallet className="size-4" aria-hidden="true" />Registrar pago<ShortcutBadge keys={['N']} /></Link>}
        </div>
      </header>

      {loadError && (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger"
        >
          <p>{loadError} Los datos visibles pueden estar desactualizados.</p>
          <button type="button" className={outlinePill} onClick={retryLoan}>
            Reintentar
          </button>
        </div>
      )}
      {receiptError && (
        <p
          role="alert"
          className="mb-6 rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger"
        >
          {receiptError}
        </p>
      )}

      <div aria-label="Resumen del préstamo" className="grid gap-4 lg:grid-cols-12">
        <section className="iwm-client-hero-gradient relative flex flex-col justify-between gap-6 overflow-hidden rounded-panel p-6 text-action-foreground shadow-card lg:col-span-5">
          <div aria-hidden="true" className="pointer-events-none absolute -top-20 -right-16 size-52 rounded-full border-[32px] border-white/10" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/15 to-transparent" />
          <div className="relative">
            <p className="text-sm font-medium text-white/85">Saldo pendiente</p>
            <ScaledMoney value={Number(loan.balance)} decimals={2} className="mt-1 block text-3xl font-extrabold tracking-tight text-white sm:text-4xl" prefixClassName="text-white/75" />
            <p className="mt-2 text-xs font-medium text-white/85">Pagado {fmt(totals.totalPaid)} de {fmt(totalScheduled || Number(loan.totalAmount))}</p>
          </div>
          <div className="relative" aria-labelledby="installment-progress-title">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold text-white">
              <span id="installment-progress-title">Progreso de cuotas · {totals.paidInstallments} de {totals.totalInstallments}</span>
              <span className="tabular-nums">{totals.progress}%</span>
            </div>
            {loan.schedule.length === 0 ? <p className="text-xs text-white/85">Este préstamo todavía no tiene cuotas programadas.</p> : loan.schedule.length <= 36 ? (
              <ol className="flex h-8 gap-[3px]" aria-label="Estado de cada cuota">
                {loan.schedule.map((item, index) => {
                  const status = getScheduleDisplayStatus(item.status, item.dueDate, new Date(), loan.graceDays ?? 7);
                  const isNext = item === nextSchedule && loan.status !== 'PAID';
                  const slotClass = item.status === 'PAID' ? 'bg-white' : item.status === 'CANCELLED' ? 'bg-white/10' : status === 'Atrasado' || item.status === 'OVERDUE' ? 'bg-rose-300' : isNext ? 'bg-amber-200 ring-1 ring-white/80' : item.status === 'PARTIAL' ? 'bg-amber-300' : 'bg-white/25';
                  return <li key={item.id} aria-current={isNext ? 'step' : undefined} aria-label={`Cuota ${index + 1}: ${status}${isNext ? ', próxima cuota' : ''}`} title={`Cuota ${index + 1} · ${fmtDate(item.dueDate)} · ${fmt(item.amount)} · ${status}`} className={`min-w-0 flex-1 rounded-full ${slotClass}`} />;
                })}
              </ol>
            ) : (
              <div role="progressbar" aria-label="Progreso de pago" aria-valuenow={totals.progress} aria-valuemin={0} aria-valuemax={100} className="h-3 overflow-hidden rounded-full bg-white/25"><div className="h-full rounded-full bg-white" style={{ width: `${totals.progress}%` }} /></div>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-full bg-white/15 px-4 py-2 text-xs font-semibold text-white">
              <span>{loan.status === 'PAID' ? 'Préstamo completamente saldado' : nextSchedule ? `Próxima cuota: ${fmt(getScheduleRemaining(Number(nextSchedule.amount), Number(nextSchedule.paidAmount ?? 0)))} · ${fmtDate(nextSchedule.dueDate)}` : 'Usa Saldar / Cotizar'}</span>
              {loan.status !== 'PAID' && <button type="button" onClick={() => setPayoffOpen(true)} className={`inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-white/30 ${actionMotionClass}`}><Calculator className="size-3" aria-hidden="true" />Saldar / Cotizar</button>}
            </div>
          </div>
        </section>
        <section className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 lg:col-span-4">
          <h2 className="text-base font-bold tracking-tight text-text-primary">Condiciones</h2>
          <p className="mt-1 text-xs text-text-muted">{loan.product.name}</p>
          <dl className="mt-3.5 grid grid-cols-2 gap-2">
            {conditionTiles.map(({ label, value, tone }) => <div key={label} className={`min-w-0 rounded-2xl p-3 ${tone}`}><dt className="text-[11px] font-medium text-text-muted">{label}</dt><dd className="mt-1 break-words text-xs font-bold text-text-primary">{value}</dd></div>)}
          </dl>
        </section>
        <section className="flex flex-col items-center justify-between gap-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 lg:col-span-3">
          <h2 className="self-start text-base font-bold tracking-tight text-text-primary">Capital e interés</h2>
          <div className="relative size-36">
            <svg viewBox="0 0 120 120" className="size-full -rotate-90" role="img" aria-label={`Capital ${fmt(principalPart)}, interés ${fmt(interestPart)}`}>
              <circle cx="60" cy="60" r="52" fill="none" strokeWidth="12" className="stroke-amber-400 dark:stroke-amber-500" />
              <circle cx="60" cy="60" r="52" fill="none" strokeWidth="12" className="stroke-action-primary" strokeDasharray={`${donutTotal > 0 ? principalPart / donutTotal * circumference : 0} ${circumference}`} />
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-xs text-text-muted">Total</span><ScaledMoney value={donutTotal} decimals={0} className="text-sm font-extrabold text-text-primary tabular-nums" /></div>
          </div>
          <dl className="w-full space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2"><dt className="flex items-center gap-2"><span className="size-2 rounded-full bg-action-primary" />Capital</dt><dd className="font-semibold">{fmt(principalPart)}</dd></div>
            <div className="flex flex-wrap items-center justify-between gap-2"><dt className="flex items-center gap-2"><span className="size-2 rounded-full bg-amber-400" />Interés</dt><dd className="font-semibold">{fmt(interestPart)}</dd></div>
          </dl>
        </section>
      </div>

      <section
        className="mt-5 flex min-w-0 flex-col gap-3.5"
        aria-label="Espacio de trabajo del préstamo"
      >
        <div className="min-w-0">
          <nav
            aria-label="Secciones del préstamo"
            className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-border-soft/60 bg-card p-1 shadow-card [scrollbar-width:none] [&::-webkit-scrollbar]:hidden dark:ring-1 dark:ring-white/5"
          >
            {loanTabs.map((tab) => {
              const Icon = tab.icon;
              const count =
                tab.label === 'Cuotas'
                  ? loan.schedule.length
                  : tab.label === 'Recibos'
                    ? loan.payments.length
                    : tab.label === 'Garantias'
                      ? loan.collaterals?.length ?? 0
                      : null;
              return (
                <button
                  key={tab.label}
                  type="button"
                  aria-pressed={activeTab === tab.label}
                  aria-controls="loan-workspace-content"
                  onClick={() => setActiveTab(tab.label)}
                  className={`inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-[13px] font-semibold transition ${activeTab === tab.label ? 'bg-action-primary text-action-foreground shadow-sm shadow-emerald-500/20' : 'text-text-primary hover:bg-surface-subtle'}`}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {tab.title}
                  {count !== null && (
                    <span className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums ${activeTab === tab.label ? 'bg-white text-primary dark:bg-white dark:text-emerald-700' : tab.label === 'Cuotas' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : tab.label === 'Recibos' ? 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' : 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'}`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div id="loan-workspace-content">
          {activeTab === 'Cuotas' && (
            <section id="calendario-cuotas" className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
                <div><h2 className="text-[15px] font-bold text-text-primary">Cuotas</h2><p className="mt-1 text-xs text-text-muted">{loan.schedule.length} cuotas · pago {frequency.toLowerCase()}</p></div>
                <div aria-label="Filtrar cuotas" className="inline-flex rounded-full bg-surface-subtle p-1">
                  {(['Todas', 'Pagadas', 'Pendientes'] as const).map((filter) => <button key={filter} type="button" aria-pressed={scheduleFilter === filter} onClick={() => setScheduleFilter(filter)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${actionMotionClass} ${scheduleFilter === filter ? 'bg-card text-text-primary shadow-soft' : 'text-text-muted hover:text-primary'}`}>{filter}</button>)}
                </div>
              </div>
              {loan.interestType === 'INDEFINITE' &&
                capitalHistory.length > 0 &&
                hasHistoricalCapitalSchedules && (
                  <p className="mx-6 mt-3 rounded-xl bg-state-info-bg px-4 py-2.5 text-xs font-medium text-state-info">
                    Las cuotas anteriores al {fmtDate(latestCapitalDate)} conservan el interés del
                    capital previo.
                  </p>
                )}
              {loan.schedule.length === 0 ? (
                <p className="px-6 py-10 text-center text-sm text-text-muted">
                  Este préstamo todavía no tiene cuotas programadas.
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full whitespace-nowrap text-left text-xs tabular-nums">
                    <thead className="border-y border-border-soft bg-surface-subtle/60 text-[11px] font-bold uppercase tracking-wider text-text-muted">
                      <tr>
                        {[
                          'Cuota',
                          'Vencimiento',
                          'Monto',
                          'Pagado',
                          'Pendiente',
                          'Estado',
                          'Acción',
                        ].map((label) => (
                          <th key={label} scope="col" className="px-4 py-2 font-semibold">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-soft">
                      {filteredSchedules.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-text-muted">No hay cuotas en este filtro.</td></tr>}
                      {filteredSchedules.map((row) => (
                        <tr key={row.id} className={`transition hover:bg-surface-subtle/50 ${row === nextSchedule ? 'bg-primary-soft/45' : getScheduleDisplayStatus(row.status, row.dueDate, new Date(), loan.graceDays ?? 7) === 'Atrasado' || row.status === 'OVERDUE' ? 'bg-rose-500/[0.04]' : ''}`}>
                          <td className="px-4 py-1.5 font-bold">#{loan.schedule.indexOf(row) + 1}</td>
                          <td className="px-4 py-1.5">{fmtDate(row.dueDate)}</td>
                          <td className="px-4 py-1.5">
                            <span>{fmt(row.amount)}</span>
                            {isHistoricalCapitalSchedule(row) && (
                              <span className="ml-2 inline-flex rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-text-muted">
                                Capital previo
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-1.5">{fmt(row.paidAmount ?? 0)}</td>
                          <td className="px-4 py-1.5 font-semibold">
                            {fmt(
                              getScheduleRemaining(Number(row.amount), Number(row.paidAmount ?? 0)),
                            )}
                          </td>
                          <td className="px-4 py-1.5">
                            <StatusBadge
                              status={row.status}
                              dueDate={row.dueDate}
                              graceDays={loan.graceDays ?? 7}
                              compact
                            />
                          </td>
                          <td className="px-4 py-1.5">
                            {canCollect &&
                            row.status !== 'PAID' &&
                            row.status !== 'CANCELLED' &&
                            loan.status !== 'PAID' ? (
                              <Link
                                href={collectHref}
                                className="inline-flex h-6 items-center justify-center rounded-full bg-primary-soft px-2.5 text-[11px] font-semibold text-primary transition hover:bg-action-primary-hover hover:text-action-foreground"
                              >
                                Cobrar
                              </Link>
                            ) : (
                              <span className="text-text-muted">{empty}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeTab === 'Recibos' && (
            <section id="recibos-pagos" className="scroll-mt-6 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2.5 text-[15px] font-bold">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <ReceiptText className="size-4" aria-hidden="true" />
                  </span>
                  Recibos y pagos
                  <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-bold text-text-secondary tabular-nums">
                    {loan.payments.length}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={handleReceipt}
                  disabled={receiptSaving}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-3.5 text-xs font-bold text-text-primary transition hover:border-primary/40 hover:bg-primary-soft hover:text-primary disabled:opacity-50"
                >
                  <ReceiptText className="size-3.5 shrink-0" aria-hidden="true" />
                  {receiptSaving
                    ? 'Generando…'
                    : loan.receipt
                      ? `Recibo de desembolso #${formatLoanDisbursementReceiptCode(loan.receipt.receiptNumber)}`
                      : 'Generar recibo de desembolso'}
                </button>
              </div>
              {(loan.interestType === 'INDEFINITE' || capitalHistory.length > 0) && (
                <div className="mb-4 rounded-2xl border border-border-soft bg-surface-subtle/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                      Desembolso y adiciones de capital
                    </p>
                    {canAddCapital && (
                      <button type="button" onClick={focusAddCapital} className={softPill}>
                        <PlusCircle className="size-3.5" aria-hidden="true" />
                        Sumar capital
                      </button>
                    )}
                  </div>
                  <div className="mt-2 divide-y divide-border-soft">
                    <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                      <div>
                        <p className="text-sm font-bold">Desembolso inicial</p>
                        <p className="mt-0.5 text-xs text-text-muted">
                          {fmtDate(loan.startDate)} · {fmt(originalPrincipal)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleReceipt}
                        disabled={receiptSaving}
                        className={outlinePill}
                      >
                        Ver recibo
                      </button>
                    </div>
                    {capitalHistory.map((movement) => (
                      <div
                        key={movement.id}
                        className="flex flex-wrap items-start justify-between gap-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold">
                            Adición #{movement.movementNumber}{' '}
                            <span className="text-primary">+{fmt(movement.amount)}</span>
                          </p>
                          <p className="mt-0.5 text-xs text-text-muted">
                            {fmtDate(movement.effectiveDate)} ·{' '}
                            {fmt(movement.previousPrincipal ?? 0)} →{' '}
                            {fmt(movement.newPrincipal ?? 0)}
                          </p>
                          {movement.notes && (
                            <p className="mt-1 whitespace-pre-wrap break-words text-xs text-text-secondary">
                              {movement.notes}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setOpenCapitalReceipt(movement)}
                            className={outlinePill}
                          >
                            Imprimir recibo
                          </button>
                          <button
                            type="button"
                            onClick={() => setOpenCapitalReceipt(movement)}
                            className={softPill}
                          >
                            Adición #{movement.movementNumber} · Ver recibo
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {loan.payments.length > 0 ? (
                <div className="overflow-x-auto rounded-2xl border border-border-soft/80">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-border-soft bg-surface-subtle/70 text-[11px] font-bold uppercase tracking-wider text-text-muted">
                      <tr>
                        <th scope="col" className="py-2.5 pl-4 pr-3">
                          Recibo
                        </th>
                        <th scope="col" className="px-3 py-2.5">
                          Fecha
                        </th>
                        <th scope="col" className="px-3 py-2.5">
                          Método
                        </th>
                        <th scope="col" className="hidden px-3 py-2.5 lg:table-cell">
                          Aplicación
                        </th>
                        <th scope="col" className="px-3 py-2.5 text-right">
                          Monto
                        </th>
                        <th scope="col" className="py-2.5 pl-3 pr-4 text-right">
                          <span className="sr-only">Acciones</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-soft bg-card">
                      {loan.payments.map((payment) => {
                        const receiptCode = formatLoanPaymentReceiptCode(
                          loan.loanNumber,
                          getLoanPaymentSequence(loan.payments, payment.id),
                          payment.id,
                        );
                        const breakdown = [
                          { type: 'PRINCIPAL', label: 'Cap.' },
                          { type: 'INTEREST', label: 'Int.' },
                          { type: 'PENALTY', label: 'Mora' },
                        ]
                          .map((item) => ({
                            ...item,
                            amount:
                              Math.round(
                                (payment.allocations ?? [])
                                  .filter((allocation) => allocation.type === item.type)
                                  .reduce((sum, allocation) => sum + Number(allocation.amount), 0) *
                                  100,
                              ) / 100,
                          }))
                          .filter((item) => item.amount > 0);
                        return (
                          <tr
                            key={payment.id}
                            className="transition hover:bg-surface-subtle/50"
                          >
                            <td className="whitespace-nowrap py-3 pl-4 pr-3">
                              <button
                                type="button"
                                onClick={() => setViewingPayment(payment)}
                                className="font-bold text-text-primary tabular-nums transition hover:text-primary"
                              >
                                #{receiptCode}
                              </button>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-text-secondary tabular-nums">
                              {fmtDate(payment.paymentDate)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              {payment.paymentMethod?.trim() ? (
                                <span className="inline-flex rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
                                  {formatPaymentMethod(payment.paymentMethod)}
                                </span>
                              ) : (
                                <span className="text-text-muted">{empty}</span>
                              )}
                            </td>
                            <td className="hidden whitespace-nowrap px-3 py-3 text-text-secondary tabular-nums lg:table-cell">
                              {breakdown.length > 0 ? (
                                <span className="inline-flex items-center gap-1.5">
                                  {breakdown.map((item, idx) => (
                                    <span
                                      key={item.type}
                                      className="inline-flex items-center gap-1.5"
                                    >
                                      {idx > 0 && (
                                        <span aria-hidden="true" className="text-text-muted">
                                          ·
                                        </span>
                                      )}
                                      <span
                                        className={
                                          item.type === 'PENALTY'
                                            ? 'font-semibold text-state-danger'
                                            : undefined
                                        }
                                      >
                                        {item.label}{' '}
                                        {formatDop(item.amount, {
                                          space: true,
                                          decimals: Number.isInteger(item.amount) ? 0 : 2,
                                        })}
                                      </span>
                                    </span>
                                  ))}
                                </span>
                              ) : (
                                <span className="text-text-muted">{empty}</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-right text-sm font-extrabold text-primary tabular-nums">
                              {fmt(payment.amount)}
                            </td>
                            <td className="whitespace-nowrap py-3 pl-3 pr-4 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setViewingPayment(payment)}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-bold text-primary transition hover:bg-action-primary-hover hover:text-action-foreground"
                                >
                                  Ver recibo
                                </button>
                                {canEditPayments && (
                                  <button
                                    type="button"
                                    onClick={() => setEditingPayment(payment)}
                                    title="Editar pago"
                                    aria-label={`Editar pago del recibo #${receiptCode}`}
                                    className="inline-flex size-8 items-center justify-center rounded-full border border-border-soft bg-card text-text-secondary transition hover:border-primary/40 hover:bg-primary-soft hover:text-primary"
                                  >
                                    <Pencil className="size-3.5" aria-hidden="true" />
                                  </button>
                                )}
                                {canVoidPayments && (
                                  <button
                                    type="button"
                                    onClick={() => setVoidingPayment(payment)}
                                    title="Eliminar recibo"
                                    aria-label={`Eliminar recibo #${receiptCode}`}
                                    className="inline-flex size-8 items-center justify-center rounded-full border border-border-soft bg-card text-text-secondary transition hover:border-state-danger/40 hover:bg-state-danger-bg hover:text-state-danger"
                                  >
                                    <Trash2 className="size-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-10 text-center">
                  <p className="text-sm text-text-muted">Todavía no hay pagos registrados.</p>
                  {loan.status !== 'PAID' && (
                    <Link
                      href={collectHref}
                      className={`${softPill} mt-4`}
                    >
                      + Registrar primer cobro
                    </Link>
                  )}
                </div>
              )}
              {(loan.voidedPayments?.length ?? 0) > 0 && (
                <section
                  aria-labelledby="voided-payments-heading"
                  className="mt-6 rounded-2xl border border-state-danger/20 bg-surface-subtle/60 p-4"
                >
                  <div className="mb-3 flex items-center gap-2">
                    <Trash2 className="size-4 text-state-danger" aria-hidden="true" />
                    <h3
                      id="voided-payments-heading"
                      className="text-xs font-bold uppercase tracking-wider text-text-primary"
                    >
                      Recibos eliminados
                    </h3>
                    <span className="rounded-full bg-state-danger-bg px-2 py-0.5 text-[11px] font-bold text-state-danger tabular-nums">
                      {loan.voidedPayments?.length ?? 0}
                    </span>
                  </div>
                  <ul className="divide-y divide-border-soft">
                    {(loan.voidedPayments ?? []).map((item) => {
                      const originalDateLabel = item.paymentDate ? fmtDate(item.paymentDate) : null;
                      const voidedDateLabel = fmtDate(item.voidedAt);
                      const trimmedReason = item.reason?.trim();
                      const showReason =
                        Boolean(trimmedReason) &&
                        trimmedReason !== 'Recibo eliminado' &&
                        trimmedReason !== 'Recibo eliminado por el usuario';
                      return (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex rounded-full bg-state-danger-bg px-2.5 py-0.5 text-[10.5px] font-semibold text-state-danger">
                                Eliminado
                              </span>
                              {item.paymentMethod?.trim() && (
                                <span className="inline-flex rounded-full bg-card px-2 py-0.5 text-[10.5px] font-medium text-text-secondary">
                                  {formatPaymentMethod(item.paymentMethod)}
                                </span>
                              )}
                              {item.reference?.trim() && (
                                <span className="text-text-muted tabular-nums">
                                  Ref. {item.reference.trim()}
                                </span>
                              )}
                            </div>
                            <p className="text-text-muted tabular-nums">
                              {originalDateLabel ? `Pago del ${originalDateLabel} · ` : ''}
                              Eliminado el {voidedDateLabel}
                              {item.voidedBy?.name ? ` por ${item.voidedBy.name}` : ''}
                            </p>
                            {showReason && (
                              <p className="text-text-secondary">{trimmedReason}</p>
                            )}
                          </div>
                          <span className="shrink-0 text-sm font-bold text-state-danger line-through tabular-nums">
                            {fmt(item.amount)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
              {canAddCapital && (
                <section
                  id="add-capital-section"
                  className="mt-6 scroll-mt-6 border-t border-border-soft pt-6"
                >
                  <h2 className="mb-4 flex items-center gap-3 text-[15px] font-bold">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                      <PlusCircle className="size-4" aria-hidden="true" />
                    </span>
                    Sumar capital al préstamo
                  </h2>
                  <form
                    onSubmit={handleAddCapital}
                    aria-busy={capitalSaving}
                    className="space-y-4"
                  >
                    <fieldset
                      disabled={capitalSaving || capitalSaved}
                      className="grid min-w-0 gap-4 disabled:opacity-60 sm:grid-cols-2"
                    >
                      <label className="block" htmlFor="capital-amount">
                        <span className="mb-2 block text-[13px] font-semibold text-text-secondary">
                          Monto de capital (RD$)
                        </span>
                        <input
                          id="capital-amount"
                          ref={capitalAmountRef}
                          className={polymetInputClass}
                          type="number"
                          inputMode="decimal"
                          min="0.01"
                          step="0.01"
                          required
                          value={capitalAmount}
                          onChange={(event) => setCapitalAmount(event.target.value)}
                        />
                      </label>
                      <div>
                        <span className="mb-2 block text-[13px] font-semibold text-text-secondary">
                          Fecha efectiva
                        </span>
                        <DatePickerInput
                          className={polymetInputClass}
                          value={capitalDate}
                          onChange={setCapitalDate}
                        />
                      </div>
                      <label className="block sm:col-span-2">
                        <span className="mb-2 block text-[13px] font-semibold text-text-secondary">
                          Notas de la adición
                        </span>
                        <textarea
                          className={polymetTextareaClass}
                          rows={2}
                          value={capitalNotes}
                          onChange={(event) => setCapitalNotes(event.target.value)}
                        />
                      </label>
                    </fieldset>
                    {validParsedAmount > 0 && (
                      <div className="rounded-2xl border border-primary-border bg-primary-soft px-4 py-3 text-sm text-text-primary">
                        <p className="font-bold text-primary">Impacto estimado</p>
                        <div className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
                          <p>
                            Capital: <strong>{fmt(previousPrincipal)}</strong> →{' '}
                            <strong>{fmt(nextPrincipal)}</strong>
                          </p>
                          <p>
                            Cuota regular: <strong>{fmt(currentEstInstallment)}</strong> →{' '}
                            <strong>{fmt(nextEstInstallment)}</strong>
                          </p>
                        </div>
                      </div>
                    )}
                    {isBeforeStartDate && (
                      <div
                        role="alert"
                        className="flex gap-2 rounded-2xl border border-state-danger/25 bg-state-danger-bg px-4 py-3 text-sm font-medium text-state-danger"
                      >
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <p>
                          La fecha efectiva no puede ser anterior al inicio del préstamo ({fmtDate(loan.startDate)}).
                        </p>
                      </div>
                    )}
                    {validParsedAmount > 0 && priorUnpaidSchedules.length > 0 && (
                      <div className="flex gap-2 rounded-2xl border border-state-warning/25 bg-state-warning-bg px-4 py-3 text-sm text-state-warning">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <p>
                          Aviso: Hay {priorUnpaidSchedules.length} cuota(s) sin pagar con fecha
                          igual o anterior al {fmtDate(capitalDate)}. Esas cuotas mantendrán su
                          interés anterior; el nuevo interés ({fmt(nextEstInstallment)}) aplicará
                          solo a partir de las cuotas posteriores a esa fecha.
                        </p>
                      </div>
                    )}
                    {isBeforePreviousMovement && (
                      <div className="flex gap-2 rounded-2xl border border-state-warning/25 bg-state-warning-bg px-4 py-3 text-sm text-state-warning">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <p>
                          Aviso: La fecha seleccionada es anterior a la última adición registrada
                          ({fmtDate(lastMovementDate)}). Verifica que la fecha sea correcta.
                        </p>
                      </div>
                    )}
                    {capitalError && (
                      <p
                        role="alert"
                        className="rounded-2xl bg-state-danger-bg px-4 py-3 text-sm text-state-danger"
                      >
                        {capitalError}
                      </p>
                    )}
                    <button
                      type="submit"
                      className={primaryPill}
                      disabled={capitalSaving || isBeforeStartDate}
                    >
                      {capitalSaving
                        ? 'Guardando…'
                        : capitalSaved
                          ? 'Reintentar actualizar'
                          : 'Agregar capital'}
                    </button>
                  </form>
                </section>
              )}
            </section>
          )}

          {activeTab === 'Cartera' && (
            <div className="rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
              <LoanPortfolioTab
                key={`${loan.id}:${loan.portfolio?.id ?? 'none'}:${loanRevision}`}
                loan={loan}
                isAdmin={canEditConditions}
                onSaved={loadLoan}
              />
            </div>
          )}

          {activeTab === 'Cobranza' && (
            <div className="rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
              <CollectionManagementPanel
                loanId={loan.id}
                phone={loan.client.phone}
                altPhone={loan.client.altPhone}
                agreementOpen={agreementOpen}
                onAgreementClose={() => setAgreementOpen(false)}
              />
            </div>
          )}

          {activeTab === 'Garantias' && (
            <div className="rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
              <LoanCollateralsCard loan={loan} onChanged={loadLoan} />
            </div>
          )}
        </div>
      </section>

      {openReceipt && (
        <LoanDisbursementReceiptModal
          receipt={openReceipt}
          installmentAmount={
            loan.schedule.length >= 2 &&
            loan.interestType !== 'INDEFINITE' &&
            Number(loan.schedule[0].principalPart) === 0 &&
            Number(loan.schedule[1].principalPart) > 0
              ? Number(loan.schedule[1].amount)
              : loan.schedule[0]
                ? Number(loan.schedule[0].amount)
                : totals.installment
          }
          interestType={loan.interestType}
          onClose={() => setOpenReceipt(null)}
        />
      )}
      {openCapitalReceipt && (
        <LoanCapitalReceiptModal
          movement={openCapitalReceipt}
          loanNumber={loan.loanNumber}
          clientName={clientName}
          clientIdentification={loan.client.identification}
          paymentFrequency={loan.paymentFreq}
          onClose={() => setOpenCapitalReceipt(null)}
        />
      )}
      <LoanPaymentReceiptModal
        paymentSequence={viewingPayment ? getLoanPaymentSequence(loan.payments, viewingPayment.id) : undefined}
        open={Boolean(viewingPayment)}
        payment={viewingPayment}
        onClose={() => setViewingPayment(null)}
        onEdit={(payment) => {
          setViewingPayment(null);
          setEditingPayment(payment);
        }}
        onDelete={
          canVoidPayments
            ? (payment) => {
                setViewingPayment(null);
                setVoidingPayment(payment);
              }
            : undefined
        }
        loanNumber={loan.loanNumber}
        clientName={clientName}
        clientIdentification={loan.client.identification}
        clientPhone={loan.client.phone}
        remainingBalance={Number(loan.balance)}
      />
      <EditPaymentReceiptModal
        open={Boolean(editingPayment)}
        payment={editingPayment}
        onClose={() => setEditingPayment(null)}
        loanNumber={loan.loanNumber}
        clientName={clientName}
        onSaved={async () => {
          invalidateAfterLoanMutation({ loanId: loan.id, clientId: loan.clientId, portfolioId: loan.portfolio?.id });
          await loadLoan();
        }}
      />
      <LoanLegalDocumentsModal
        open={legalDocsOpen}
        onClose={() => setLegalDocsOpen(false)}
        loan={loan}
      />
      <LoanVoidPaymentModal
        open={Boolean(voidingPayment)}
        onClose={() => setVoidingPayment(null)}
        payment={voidingPayment}
        paymentSequence={
          voidingPayment ? getLoanPaymentSequence(loan.payments, voidingPayment.id) : undefined
        }
        loanId={loan.id}
        loanNumber={loan.loanNumber}
        clientId={loan.clientId}
        clientName={clientName}
        portfolioId={loan.portfolio?.id}
        onVoided={loadLoan}
      />
      <LoanWriteOffModal
        open={writeOffOpen}
        onClose={() => setWriteOffOpen(false)}
        loan={loan}
        onCompleted={loadLoan}
      />
      <LoanPayoffModal
        key={`${loan.id}:${loanRevision}`}
        open={payoffOpen}
        onClose={() => setPayoffOpen(false)}
        loan={loan}
        payoffDate={payoffDate}
        onDateChange={setPayoffDate}
      />
    </main>
  );
}
