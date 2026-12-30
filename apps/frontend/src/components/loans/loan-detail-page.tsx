'use client';

import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';
import { toast } from '@/lib/toast';

import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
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
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import {
  getLoanDetailTotals,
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
import { QuickCollectLoanModal } from './quick-collect-loan-modal';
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
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:opacity-50';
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
  const [quickCollectOpen, setQuickCollectOpen] = useState(false);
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
      if (canCollect && loan && loan.status !== 'PAID') setQuickCollectOpen(true);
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
  const initials =
    `${loan.client.firstName.charAt(0)}${loan.client.lastName.charAt(0)}`.toUpperCase();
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
    .filter((row) => row.status !== 'PAID')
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

  const returnPortfolioId = fromPortfolioId || loan.portfolio?.id || null;

  return (
    <main className={canvasClass}>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <nav aria-label="Navegación del préstamo" className="flex flex-wrap items-center gap-2">
            <Link
              href={`/clientes/${loan.clientId}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary-hover"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Volver al cliente
            </Link>
            {isFromPayroll && (
              <Link
                href="/nomina"
                className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3.5 py-1.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                Volver a nómina
              </Link>
            )}
            {returnPortfolioId && (
              <Link
                href={`/carteras/${encodeURIComponent(returnPortfolioId)}`}
                title={
                  loan.portfolio?.name
                    ? `Volver a cartera: ${loan.portfolio.name}`
                    : 'Volver a cartera'
                }
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs transition ${
                  isFromPortfolio
                    ? 'bg-primary-soft font-bold text-primary hover:bg-primary hover:text-text-inverse'
                    : 'border border-border-soft bg-card font-semibold text-text-secondary hover:border-primary/40 hover:bg-primary-soft hover:text-primary'
                }`}
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                Volver a cartera
              </Link>
            )}
          </nav>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-card px-3 py-1 text-xs font-semibold shadow-soft">
              Préstamo #{formatLoanCode(loan.loanNumber)}
            </span>
            <span className="rounded-full bg-surface-subtle px-3 py-1 text-xs text-text-secondary">
              {loan.product.name} · {interestType}
            </span>
          </div>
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

      <section aria-label="Resumen del préstamo" className="iwm-client-hero-gradient relative z-20 rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-panel">
          <div className="absolute -right-12 -top-16 size-56 rounded-full bg-white/10" />
          <div className="absolute -bottom-20 right-24 size-44 rounded-full bg-white/8" />
        </div>
        <div className="relative z-20 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-14 shrink-0 items-center justify-center rounded-[20px] bg-white/18 text-base font-extrabold text-white ring-2 ring-white/25"
            >
              {initials}
            </span>
            <div className="min-w-0">
              <h1 className="[overflow-wrap:anywhere]">
                <Link href={`/clientes/${loan.clientId}`} className="text-2xl font-bold tracking-tight text-white hover:underline">
                  {clientName}
                </Link>
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusBadge status={loan.status} frosted />
                {loan.portfolio?.id ? (
                  <Link
                    href={`/carteras/${encodeURIComponent(loan.portfolio.id)}`}
                    className="rounded-full bg-white/18 px-3 py-1 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/25"
                    aria-label={`Ver cartera: ${loan.portfolio.name}`}
                    title="Ir a la cartera"
                  >
                    {loan.portfolio.name}
                  </Link>
                ) : (
                  <Link
                    href={`/prestamos/${loan.id}/editar`}
                    className="rounded-full bg-white/18 px-3 py-1 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/25"
                    aria-label="Asignar cartera"
                    title="Asignar cartera"
                  >
                    Sin cartera
                  </Link>
                )}
              </div>
              <p className="mt-2 break-words text-xs text-white/80">
                {[loan.client.identification, loan.client.phone, `Tasa ${formatMonthlyInterestRate(loan.interestRate, loan.paymentFreq)} mensual`, frequency].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
          <div ref={actionsMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={actionsMenuOpen}
              onClick={() => setActionsMenuOpen((open) => !open)}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-bold text-primary shadow-soft transition hover:bg-white/95 dark:text-teal-800"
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
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      setQuickCollectOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl bg-primary-soft/70 px-3 py-2.5 text-left text-xs font-bold text-primary transition hover:bg-primary-soft"
                  >
                    <Wallet className="size-4 shrink-0" aria-hidden="true" />
                    Registrar pago
                    <ShortcutBadge keys={['N']} tone="soft" className="ml-auto" />
                  </button>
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
        </div>
        <dl className="relative z-10 mt-7 grid grid-cols-2 gap-4 border-t border-white/15 pt-5 sm:grid-cols-4">
          <div className="min-w-0">
            <dt className="text-xs text-white/80">Balance pendiente</dt>
            <dd className="mt-1"><ScaledMoney value={Number(loan.balance)} decimals={2} className="text-2xl font-extrabold text-white" prefixClassName="text-white/75" /></dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-white/80">Próxima cuota</dt>
            <dd className="mt-1">
              {loan.status === 'PAID' ? (
                <span className="text-2xl font-extrabold text-emerald-200">Saldado</span>
              ) : nextSchedule ? (
                <ScaledMoney value={getScheduleRemaining(Number(nextSchedule.amount), Number(nextSchedule.paidAmount ?? 0))} decimals={2} className="text-2xl font-extrabold text-emerald-200" prefixClassName="text-emerald-200/75" />
              ) : (
                <span className="text-sm font-bold text-emerald-200">Sin cuota programada</span>
              )}
            </dd>
            <dd className="mt-1 text-xs text-white/80">
              {loan.status === 'PAID' ? 'Préstamo completamente saldado' : nextSchedule ? `Vence el ${fmtDate(nextSchedule.dueDate)}` : 'Usa Saldar / Cotizar'}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-white/80">Capital original</dt>
            <dd className="mt-1"><ScaledMoney value={Number(loan.principal)} decimals={2} className="text-2xl font-extrabold text-white" prefixClassName="text-white/75" /></dd>
            <dd className="mt-1 text-xs text-white/80">{totals.paidInstallments}/{totals.totalInstallments} cuotas</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-white/80">Mora acumulada</dt>
            <dd className="mt-1"><ScaledMoney value={pendingLateFee} decimals={2} className={`text-2xl font-extrabold ${pendingLateFee > 0 ? 'text-rose-200' : 'text-white/90'}`} prefixClassName="text-white/75" /></dd>
            <dd className="mt-1 text-xs text-white/80">{pendingLateFee > 0 ? 'Pendiente de cobro' : 'Al día'}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="installment-progress-title" className="mt-6 min-w-0 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-text-inverse shadow-action">
              <CalendarDays className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="installment-progress-title" className="text-[15px] font-bold">Progreso de cuotas</h2>
              <p className="mt-1 text-xs text-text-muted">{totals.paidInstallments} de {totals.totalInstallments} pagadas · {totals.progress}%</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setPayoffOpen(true)} className={softPill}>Saldar / Cotizar</button>
          </div>
        </div>
        <div className="mt-4">
          <div role="progressbar" aria-label="Progreso de pago" aria-valuenow={totals.progress} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-surface-subtle">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${totals.progress}%` }} />
          </div>
          <p className="mt-2 text-xs text-text-muted">{fmt(totals.totalPaid)} de {fmt(totalScheduled)} cobrado</p>
        </div>
        {loan.schedule.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-muted">Este préstamo todavía no tiene cuotas programadas.</p>
        ) : (
          <div className="mt-4 overflow-x-auto pb-2 focus-visible:rounded-xl" tabIndex={0} role="region" aria-label="Estado de cada cuota">
            <ol className="flex w-max min-w-full gap-2">
              {loan.schedule.map((item, index) => {
                const status = getScheduleDisplayStatus(item.status, item.dueDate, new Date(), loan.graceDays ?? 7);
                const isNext = item === nextSchedule && item.status !== 'CANCELLED' && loan.status !== 'PAID';
                const slotClass = item.status === 'PAID'
                  ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/25'
                  : item.status === 'CANCELLED'
                    ? 'bg-surface-subtle text-text-muted line-through'
                    : item.status === 'OVERDUE' || status === 'Vencido' || status === 'Atrasado'
                      ? 'bg-rose-500 text-white shadow-md shadow-rose-500/30'
                      : isNext
                        ? 'border-2 border-dashed border-amber-400 bg-amber-400/12 text-amber-700 dark:text-amber-300'
                        : item.status === 'PARTIAL'
                          ? 'bg-amber-400 text-amber-950'
                          : 'bg-surface-subtle text-text-muted';
                return (
                  <li
                    key={item.id}
                    aria-current={isNext ? 'step' : undefined}
                    aria-label={`Cuota ${index + 1}: ${status}${isNext ? ', próxima cuota' : ''}`}
                    title={`Cuota ${index + 1} · ${fmtDate(item.dueDate)} · ${fmt(item.amount)} · ${status}`}
                    className={`flex h-10 min-w-[44px] flex-1 items-center justify-center gap-1 rounded-xl px-2 text-xs font-bold ${slotClass}`}
                  >
                    {item.status === 'PAID' && <span aria-hidden="true">✓</span>}#{index + 1}
                  </li>
                );
              })}
            </ol>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs font-medium text-text-muted">
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full bg-emerald-500" />Pagada</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full bg-rose-500" />Vencida / Atrasada</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full border border-dashed border-amber-400" />Próxima cuota</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full bg-amber-400" />Parcial</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full bg-surface-muted-ui" />Pendiente</span>
        </div>
      </section>

      <section
        className="mt-6 min-w-0 overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5"
        aria-label="Espacio de trabajo del préstamo"
      >
        <div className="overflow-x-auto border-b border-border-soft px-5 py-4">
          <nav
            aria-label="Secciones del préstamo"
            className="flex w-max min-w-full gap-1 rounded-full bg-surface-subtle p-1 lg:min-w-0"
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
                  className={`inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition ${activeTab === tab.label ? 'bg-primary text-text-inverse shadow-action' : 'text-text-muted hover:text-primary'}`}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {tab.title}
                  {count !== null && (
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${activeTab === tab.label ? 'bg-white/20 text-text-inverse' : 'bg-primary-soft text-primary'}`}>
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
            <section id="calendario-cuotas" className="scroll-mt-6">
              <h2 className="px-5 pt-4 text-[15px] font-bold">Cuotas</h2>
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
                      {loan.schedule.map((row, index) => (
                        <tr key={row.id} className="transition hover:bg-surface-subtle/50">
                          <td className="px-4 py-1.5 font-bold">#{index + 1}</td>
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
                              <button
                                type="button"
                                onClick={() => setQuickCollectOpen(true)}
                                className="inline-flex h-6 items-center justify-center rounded-full bg-primary-soft px-2.5 text-[11px] font-semibold text-primary transition hover:bg-primary hover:text-text-inverse"
                              >
                                Cobrar
                              </button>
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
            <section id="recibos-pagos" className="scroll-mt-6 p-6">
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
                                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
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
            <div className="p-6">
              <LoanPortfolioTab
                key={`${loan.id}:${loan.portfolio?.id ?? 'none'}:${loanRevision}`}
                loan={loan}
                isAdmin={canEditConditions}
                onSaved={loadLoan}
              />
            </div>
          )}

          {activeTab === 'Cobranza' && (
            <div className="p-6">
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
            <div className="p-6">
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
      <QuickCollectLoanModal
        open={quickCollectOpen}
        loanId={loan.id}
        advancedHref={collectHref}
        onClose={() => setQuickCollectOpen(false)}
        onPaymentRecorded={loadLoan}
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
