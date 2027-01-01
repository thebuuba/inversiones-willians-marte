'use client';

import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Loader2,
  MoreHorizontal,
  Plus,
  Printer,
  QrCode,
  Search,
  Sparkles,
  TriangleAlert,
  Undo2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ClientCardSummary,
  PayrollEntryItem,
  PayrollQueueClient,
  PayrollRunDetail,
  PayrollRunSummary,
} from '@inversiones/shared';
import { CardPinRevealModal } from '@/components/clients/card-pin-reveal-modal';
import { toast } from '@/lib/toast';
import { formatDop } from '@/lib/currency';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { PagePanelSkeleton, TableRowSkeleton } from '@/components/ui/polymet-skeleton';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { actionMotionClass } from '@/components/ui/visual-system';
import { invalidateAfterPayrollMutation } from '@/lib/cache-invalidation';
import { usePermissions } from '@/lib/use-permissions';
import {
  createPayrollEntry,
  ensurePayrollMonthRun,
  getPayrollRunDetail,
  getPayrollRuns,
  getPendingPayrollChanges,
  skipPayrollClient,
  unskipPayrollClient,
  voidPayrollEntry,
} from '@/lib/api/payroll';
import { deletePayrollVoucherDraft } from '@/lib/api/payroll-voucher-capture';
import { getLoan, type LoanDetail, type LoanDetailPayment } from '@/lib/api/loans';
import { readClientCache, writeClientCache } from '@/lib/client-cache';
import { getLoanPaymentSequence } from '@/lib/codes';
import type { PrintableLoanPaymentReceipt } from '@/components/loans/loan-payment-receipt.helpers';
import { useCacheRevalidationVersion } from '@/lib/use-client-cache';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import {
  buildPayrollHandoverPrintHtml,
  buildPayrollSheetPrintHtml,
  computePayrollReconciliation,
  filterPayrollQueue,
  PAYROLL_BANKS,
  PAYROLL_STATUS_FILTERS,
  sortPayrollQueueAlphabetically,
  type PayrollStatusFilter,
} from './payroll.helpers';
import {
  AddCardDialog,
  AddPayrollClientDialog,
  DeliverChangeDialog,
  EntryDialog,
  PayrollDialog,
  RegisterCashOutflowDialog,
} from './payroll-dialogs';
import { PendingChangeRow, QueueRow } from './payroll-queue-rows';
import { PayrollPaymentReceiptsDialog } from './payroll-payment-receipts-dialog';
import { PayrollVoucherQrModal } from './payroll-voucher-qr-modal';
import {
  buildMonthPickerOptions,
  clientFullName,
  currentPeriodMonth,
  defaultBatchDateForMonth,
  deriveRunPeriodMonth,
  EMPTY_QUEUE,
  formatPayrollMonthLabel,
  formatPeriodMonthLabel,
  formatShortIsoDate,
  isFuturePayrollMonth,
  MONEY_PREFIX_CLASS,
  openPrintWindow,
  QUEUE_GRID,
  shiftPeriodMonth,
  todayIso,
} from './payroll-shared';

function pickRunForMonth(
  runs: PayrollRunSummary[],
  periodMonth: string,
): PayrollRunSummary | null {
  const matches = runs.filter((run) => deriveRunPeriodMonth(run) === periodMonth);
  if (matches.length === 0) return null;
  return (
    [...matches].sort((a, b) => {
      const aDefault = a.portfolioId == null ? 0 : 1;
      const bDefault = b.portfolioId == null ? 0 : 1;
      if (aDefault !== bDefault) return aDefault - bDefault;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    })[0] ?? null
  );
}

export function PayrollWorkbenchPage() {
  const { can } = usePermissions();
  const canOperatePayroll = can('payroll.operate');
  const canVoidPayments = can('payments.void');
  const canManageSettings = can('settings.manage');
  const todayMonth = useMemo(() => currentPeriodMonth(), []);
  const nextMonth = useMemo(() => shiftPeriodMonth(todayMonth, 1), [todayMonth]);
  const [runs, setRuns] = useState<PayrollRunSummary[]>(() => readClientCache<PayrollRunSummary[]>('payroll:runs')?.data ?? []);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => currentPeriodMonth());
  const [ensuringMonth, setEnsuringMonth] = useState<string | null>(null);
  const [ensureErrorMonth, setEnsureErrorMonth] = useState<string | null>(null);
  const autoEnsureAttemptedRef = useRef<Set<string>>(new Set());
  const matchingRun = useMemo(
    () => pickRunForMonth(runs, selectedMonth),
    [runs, selectedMonth],
  );
  const selectedRunId = matchingRun?.id ?? null;
  const selectedRunRef = useRef<string | null>(selectedRunId);
  const detailVersion = useRef(0);
  const runsCacheVersion = useCacheRevalidationVersion(['payroll:runs', 'payroll:pending']);
  const detailCacheVersion = useCacheRevalidationVersion(selectedRunId ? `payroll:run:${selectedRunId}` : []);
  useEffect(() => { selectedRunRef.current = selectedRunId; }, [selectedRunId]);
  const [failedRunId, setFailedRunId] = useState<string | null>(null);
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [detail, setDetail] = useState<PayrollRunDetail | null>(() => {
    const initialRuns = readClientCache<PayrollRunSummary[]>('payroll:runs')?.data ?? [];
    const initialRun = pickRunForMonth(initialRuns, currentPeriodMonth());
    return initialRun ? readClientCache<PayrollRunDetail>(`payroll:run:${initialRun.id}`)?.data ?? null : null;
  });
  const [pendingChanges, setPendingChanges] = useState<PayrollEntryItem[]>(() => readClientCache<PayrollEntryItem[]>('payroll:pending')?.data ?? []);
  const [loadingRuns, setLoadingRuns] = useState(() => !readClientCache('payroll:runs'));
  const [runsLoadFailed, setRunsLoadFailed] = useState(false);
  const [error, setError] = useState('');
  const [viewTab, setViewTab] = useState<'queue' | 'pending'>('queue');
  const [query, setQuery] = useState('');
  const [batchDate, setBatchDate] = useState(() => defaultBatchDateForMonth(currentPeriodMonth()));
  const [statusFilter, setStatusFilter] = useState<PayrollStatusFilter>('ALL');
  const [bankFilter, setBankFilter] = useState('ALL');
  const [missingCardOnly, setMissingCardOnly] = useState(false);
  const [entryClient, setEntryClient] = useState<PayrollQueueClient | null>(null);
  const [deliverEntry, setDeliverEntry] = useState<PayrollEntryItem | null>(null);
  const [receiptsDialog, setReceiptsDialog] = useState<{
    client: PayrollQueueClient;
    entry: PayrollEntryItem;
    loanIdsHint?: string[];
    receipts: PrintableLoanPaymentReceipt[];
    loading: boolean;
    error: string;
  } | null>(null);
  const receiptsRequestRef = useRef(0);
  const [cardClient, setCardClient] = useState<PayrollQueueClient | null>(null);
  const [revealPinCard, setRevealPinCard] = useState<{
    client: PayrollQueueClient;
    card: ClientCardSummary;
  } | null>(null);
  const [cashOutflowOpen, setCashOutflowOpen] = useState(false);
  const [addClientOpen, setAddClientOpen] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [advanceCollectConfirm, setAdvanceCollectConfirm] = useState<{
    client: PayrollQueueClient;
    input: {
      cardId: string | null;
      withdrawnAmount: number;
      withdrawnDate: string;
      loans: Array<{ loanId: string; amount: number }>;
    };
  } | null>(null);
  const [confirmingAdvanceCollect, setConfirmingAdvanceCollect] = useState(false);
  const moreActionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreActionsOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (!moreActionsRef.current?.contains(event.target as Node)) setMoreActionsOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMoreActionsOpen(false);
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreActionsOpen]);

  const fetchRunsSnapshot = useCallback(async () => {
    const [runsResult, pendingResult] = await Promise.allSettled([
      getPayrollRuns(),
      getPendingPayrollChanges(),
    ]);
    if (runsResult.status === 'rejected') {
      throw runsResult.reason;
    }
    return {
      runsData: runsResult.value,
      pendingData: pendingResult.status === 'fulfilled' ? pendingResult.value : null,
    };
  }, []);

  const applyRunsSnapshot = useCallback(
    (snapshot: Awaited<ReturnType<typeof fetchRunsSnapshot>>) => {
      const { runsData, pendingData } = snapshot;
      writeClientCache('payroll:runs', runsData, 60_000);
      if (pendingData !== null) {
        writeClientCache('payroll:pending', pendingData, 60_000);
        setPendingChanges(pendingData);
      }
      setRuns(runsData);
      setRunsLoadFailed(false);
    },
    [],
  );

  const loadRuns = useCallback(async () => {
    try {
      applyRunsSnapshot(await fetchRunsSnapshot());
    } catch {
      setRunsLoadFailed(true);
      setError('No se pudieron cargar las nóminas.');
    } finally {
      setLoadingRuns(false);
    }
  }, [applyRunsSnapshot, fetchRunsSnapshot]);

  useEffect(() => {
    const cachedRuns = readClientCache<PayrollRunSummary[]>('payroll:runs');
    const cachedPending = readClientCache<PayrollEntryItem[]>('payroll:pending');
    if (
      cachedRuns && !cachedRuns.stale &&
      cachedPending && !cachedPending.stale
    ) {
      return;
    }
    let cancelled = false;
    fetchRunsSnapshot()
      .then((snapshot) => {
        if (cancelled) return;
        applyRunsSnapshot(snapshot);
        setLoadingRuns(false);
      })
      .catch(() => {
        if (cancelled) return;
        setRunsLoadFailed(true);
        setError('No se pudieron cargar las nóminas.');
        setLoadingRuns(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyRunsSnapshot, fetchRunsSnapshot, runsCacheVersion]);

  const shouldAutoEnsureSelected =
    !loadingRuns &&
    !runsLoadFailed &&
    canOperatePayroll &&
    !matchingRun &&
    (selectedMonth === todayMonth || selectedMonth === nextMonth) &&
    ensureErrorMonth !== selectedMonth;

  useEffect(() => {
    if (!shouldAutoEnsureSelected) return;
    if (autoEnsureAttemptedRef.current.has(selectedMonth)) return;
    autoEnsureAttemptedRef.current.add(selectedMonth);
    const targetMonth = selectedMonth;
    ensurePayrollMonthRun({ periodMonth: targetMonth, cutDay: 25 })
      .then((createdRun) => {
        setRuns((current) => {
          const updated = [createdRun, ...current.filter((item) => item.id !== createdRun.id)];
          writeClientCache('payroll:runs', updated, 60_000);
          return updated;
        });
        setEnsureErrorMonth((current) => (current === targetMonth ? null : current));
      })
      .catch(() => {
        setEnsureErrorMonth(targetMonth);
        setError(`No se pudo preparar la nómina de ${formatPeriodMonthLabel(targetMonth)}.`);
      });
  }, [selectedMonth, shouldAutoEnsureSelected]);

  const handleEnsureMonth = useCallback(async (periodMonth: string) => {
    setEnsuringMonth(periodMonth);
    setEnsureErrorMonth((current) => (current === periodMonth ? null : current));
    setError('');
    try {
      const createdRun = await ensurePayrollMonthRun({ periodMonth, cutDay: 25 });
      setRuns((current) => {
        const updated = [createdRun, ...current.filter((item) => item.id !== createdRun.id)];
        writeClientCache('payroll:runs', updated, 60_000);
        return updated;
      });
      invalidateAfterPayrollMutation();
    } catch {
      setEnsureErrorMonth(periodMonth);
      setError(`No se pudo crear la nómina de ${formatPeriodMonthLabel(periodMonth)}.`);
    } finally {
      setEnsuringMonth((current) => (current === periodMonth ? null : current));
    }
  }, []);

  const selectMonth = useCallback((periodMonth: string) => {
    setSelectedMonth(periodMonth);
    setBatchDate(defaultBatchDateForMonth(periodMonth));
    setStatusFilter('ALL');
    setMissingCardOnly(false);
    setViewTab('queue');
    setError('');
  }, []);

  useEffect(() => {
    if (!selectedRunId) return;
    const cachedDetail = readClientCache<PayrollRunDetail>(`payroll:run:${selectedRunId}`);
    if (cachedDetail && !cachedDetail.stale) return;
    let cancelled = false;
    const version = ++detailVersion.current;
    getPayrollRunDetail(selectedRunId)
      .then((data) => {
        if (!cancelled && version === detailVersion.current) {
          writeClientCache(`payroll:run:${selectedRunId}`, data, 60_000);
          setDetail(data);
          setFailedRunId(null);
        }
      })
      .catch(() => {
        if (!cancelled && version === detailVersion.current) {
          setFailedRunId(selectedRunId);
          setError('No se pudo cargar la nómina seleccionada.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRunId, detailCacheVersion, detailAttempt]);

  const refreshAfterMutation = useCallback(async () => {
    const runId = selectedRunId;
    const version = ++detailVersion.current;
    try {
      const [runsData, pendingData] = await Promise.all([getPayrollRuns(), getPendingPayrollChanges()]);
      writeClientCache('payroll:runs', runsData, 60_000);
      writeClientCache('payroll:pending', pendingData, 60_000);
      setRuns(runsData);
      setPendingChanges(pendingData);
      if (runId) {
        const refreshed = await getPayrollRunDetail(runId);
        writeClientCache(`payroll:run:${runId}`, refreshed, 60_000);
        if (selectedRunRef.current === runId && version === detailVersion.current) setDetail(refreshed);
      }
    } catch {
      setError('No se pudieron actualizar los datos de nómina.');
    }
  }, [selectedRunId]);

  const monthPickerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const option of buildMonthPickerOptions(selectedMonth)) {
      map.set(option.value, option.label);
    }
    for (const run of runs) {
      const pm = deriveRunPeriodMonth(run);
      if (!map.has(pm)) {
        map.set(pm, formatPeriodMonthLabel(pm));
      }
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([value, label]) => ({ value, label }));
  }, [selectedMonth, runs]);

  const effectiveDetail = selectedRunId
    ? detail?.run.id === selectedRunId ? detail : readClientCache<PayrollRunDetail>(`payroll:run:${selectedRunId}`)?.data ?? null
    : null;
  const selectedRun = matchingRun ?? effectiveDetail?.run ?? null;
  const activePeriodMonth = selectedRun ? deriveRunPeriodMonth(selectedRun) : selectedMonth;
  const isFuturePayroll = isFuturePayrollMonth(activePeriodMonth);
  const activeMonthLabel = formatPayrollMonthLabel(activePeriodMonth);
  const currentMonthLabel = formatPayrollMonthLabel(todayMonth);
  const queue = effectiveDetail?.queue ?? EMPTY_QUEUE;
  const queueClientIds = useMemo(
    () => new Set(queue.map((client) => client.clientId)),
    [queue],
  );
  const rowNumberByClientId = useMemo(() => {
    const map = new Map<number, number>();
    sortPayrollQueueAlphabetically(queue).forEach((client, index) => {
      map.set(client.clientId, index + 1);
    });
    return map;
  }, [queue]);
  const filteredQueue = useMemo(
    () => filterPayrollQueue(queue, { query, statusFilter, bankFilter, pendingFirst: true }),
    [queue, query, statusFilter, bankFilter],
  );
  const reconciliation = useMemo(
    () => computePayrollReconciliation(queue, effectiveDetail?.summary),
    [queue, effectiveDetail?.summary],
  );
  const missingToCover = Math.max(
    0,
    Math.round((reconciliation.expectedTotal - reconciliation.coveredTotal) * 100) / 100,
  );
  const activeMissingCardOnly = missingCardOnly && reconciliation.missingCardsCount > 0;
  const visibleQueue = useMemo(() => {
    if (!activeMissingCardOnly) return filteredQueue;
    return filteredQueue.filter(
      (client) =>
        client.rowStatus !== 'SKIPPED' &&
        client.cards.filter((card) => card.active !== false).length === 0,
    );
  }, [filteredQueue, activeMissingCardOnly]);
  const hasQuickActions =
    reconciliation.pendingClientsCount > 0 ||
    reconciliation.pendingChangeClientsCount > 0 ||
    reconciliation.missingCardsCount > 0 ||
    (reconciliation.readyToClose && reconciliation.totalClientsCount > 0);
  const hasActiveFilters =
    Boolean(query.trim()) ||
    statusFilter !== 'ALL' ||
    bankFilter !== 'ALL' ||
    activeMissingCardOnly;
  const filteredPending = useMemo(() => {
    const raw = query.trim();
    const text = raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    const digits = raw.replace(/\D/g, '');
    return pendingChanges
      .filter((entry) => {
        if (bankFilter !== 'ALL' && entry.bankSnapshot !== bankFilter) return false;
        if (!raw) return true;
        if (entry.clientName.toLowerCase().includes(text)) return true;
        if (digits && (entry.cardLast4Snapshot ?? '').replace(/\D/g, '').includes(digits)) return true;
        if ((entry.bankSnapshot ?? '').toLowerCase().includes(text)) return true;
        return false;
      })
      .sort((a, b) => a.clientName.localeCompare(b.clientName, 'es', { sensitivity: 'base' }));
  }, [pendingChanges, query, bankFilter]);

  const isEnsuringSelected = ensuringMonth === selectedMonth || shouldAutoEnsureSelected;
  const loadingDetail =
    isEnsuringSelected ||
    (Boolean(selectedRunId) && !effectiveDetail && failedRunId !== selectedRunId);

  async function openReceiptsForEntry(
    client: PayrollQueueClient,
    entry: PayrollEntryItem,
    loanIdsHint?: string[],
  ) {
    const version = ++receiptsRequestRef.current;
    setReceiptsDialog({
      client,
      entry,
      loanIdsHint,
      receipts: [],
      loading: true,
      error: '',
    });
    const loanIds = loanIdsHint ?? client.activeLoans.map((loan) => loan.id);
    try {
      const results = await Promise.allSettled(loanIds.map((loanId) => getLoan(loanId)));
      if (version !== receiptsRequestRef.current) return;
      const paymentIds = new Set(entry.paymentIds);
      const matches = new Map<string, { loan: LoanDetail; payment: LoanDetailPayment }>();
      for (const result of results) {
        if (result.status !== 'fulfilled') continue;
        const loan = result.value;
        for (const payment of loan.payments ?? []) {
          if (paymentIds.has(payment.id)) matches.set(payment.id, { loan, payment });
        }
      }
      const receipts: PrintableLoanPaymentReceipt[] = [];
      for (const paymentId of entry.paymentIds) {
        const match = matches.get(paymentId);
        if (!match) continue;
        const { loan, payment } = match;
        receipts.push({
          payment,
          loanId: loan.id,
          loanNumber: loan.loanNumber,
          paymentSequence: getLoanPaymentSequence(loan.payments ?? [], payment.id),
          clientName: clientFullName(client),
          clientIdentification: client.identification ?? null,
          clientPhone: client.phone ?? null,
          remainingBalance: Number(loan.balance),
        });
      }
      const missingCount = entry.paymentIds.length - receipts.length;
      const failedCount = results.filter((result) => result.status === 'rejected').length;
      const error =
        missingCount > 0
          ? failedCount > 0
            ? 'No se pudieron cargar todos los recibos. Inténtalo de nuevo.'
            : 'No se pudieron cargar los recibos. Inténtalo de nuevo.'
          : '';
      setReceiptsDialog({
        client,
        entry,
        loanIdsHint,
        receipts,
        loading: false,
        error,
      });
    } catch {
      if (version !== receiptsRequestRef.current) return;
      setReceiptsDialog({
        client,
        entry,
        loanIdsHint,
        receipts: [],
        loading: false,
        error: 'No se pudieron cargar los recibos. Inténtalo de nuevo.',
      });
    }
  }

  function findReceiptEntry(client: PayrollQueueClient): PayrollEntryItem | null {
    return (
      [...client.entries]
        .filter((entry) => entry.paymentIds.length > 0)
        .sort(
          (left, right) =>
            new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
        )[0] ?? null
    );
  }

  function handleViewReceipts(client: PayrollQueueClient) {
    const entry = findReceiptEntry(client);
    if (!entry) return;
    void openReceiptsForEntry(client, entry);
  }

  function closeReceiptsDialog() {
    receiptsRequestRef.current += 1;
    setReceiptsDialog(null);
  }

  async function executeQuickCollect(
    client: PayrollQueueClient,
    input: {
      cardId: string | null;
      withdrawnAmount: number;
      withdrawnDate: string;
      loans: Array<{ loanId: string; amount: number }>;
    },
  ) {
    if (!selectedRunId) return;
    setError('');
    const entry = await createPayrollEntry(selectedRunId, {
      clientId: client.clientId,
      cardId: input.cardId,
      withdrawnAmount: input.withdrawnAmount,
      withdrawnDate: input.withdrawnDate,
      loans: input.loans.map((item) => ({ ...item, applicationMode: 'AUTOMATIC' })),
    });
    invalidateAfterPayrollMutation();
    await refreshAfterMutation();
    if (entry.paymentIds.length > 0) {
      void openReceiptsForEntry(
        client,
        entry,
        input.loans.map((loan) => loan.loanId),
      );
    }
  }

  async function handleQuickCollect(
    client: PayrollQueueClient,
    input: {
      cardId: string | null;
      withdrawnAmount: number;
      withdrawnDate: string;
      loans: Array<{ loanId: string; amount: number }>;
    },
  ) {
    if (!selectedRunId) return;
    if (isFuturePayroll) {
      setAdvanceCollectConfirm({ client, input });
      return;
    }
    await executeQuickCollect(client, input);
  }

  async function handleConfirmAdvanceCollect() {
    if (!advanceCollectConfirm || confirmingAdvanceCollect) return;
    setConfirmingAdvanceCollect(true);
    try {
      await executeQuickCollect(advanceCollectConfirm.client, advanceCollectConfirm.input);
      setAdvanceCollectConfirm(null);
    } catch {
      setError('No se pudo registrar el cobro adelantado. Inténtalo de nuevo.');
    } finally {
      setConfirmingAdvanceCollect(false);
    }
  }

  async function handleClearVoucherDraft(client: PayrollQueueClient) {
    if (!selectedRunId) return;
    setError('');
    try {
      await deletePayrollVoucherDraft(selectedRunId, client.clientId);
      invalidateAfterPayrollMutation();
      await refreshAfterMutation();
      toast.success('Monto escaneado descartado.');
    } catch {
      setError('No se pudo descartar el monto escaneado. Inténtalo de nuevo.');
      throw new Error('No se pudo descartar el monto escaneado.');
    }
  }

  async function handleSkipClient(client: PayrollQueueClient) {
    if (!selectedRunId) return;
    setError('');
    try {
      await skipPayrollClient(selectedRunId, {
        clientId: client.clientId,
        date: batchDate || todayIso(),
      });
      invalidateAfterPayrollMutation();
      await refreshAfterMutation();
    } catch {
      setError('No se pudo marcar que el cliente no pagó. Inténtalo de nuevo.');
    }
  }

  async function handleUnskipClient(client: PayrollQueueClient) {
    if (!selectedRunId) return;
    setError('');
    try {
      await unskipPayrollClient(selectedRunId, client.clientId);
      invalidateAfterPayrollMutation();
      await refreshAfterMutation();
    } catch {
      setError('No se pudo deshacer la marca de “No pagó”. Inténtalo de nuevo.');
    }
  }

  async function handleVoidEntry(entry: PayrollEntryItem) {
    setError('');
    try {
      await voidPayrollEntry(entry.id);
      invalidateAfterPayrollMutation();
      await refreshAfterMutation();
      toast.success('Cobro de nómina anulado.');
    } catch {
      setError('No se pudo anular el cobro de nómina. Inténtalo de nuevo.');
      throw new Error('No se pudo anular el cobro de nómina.');
    }
  }

  function handleCashOutflowRegistered() {
    setCashOutflowOpen(false);
    toast.success('Salida registrada en Caja correctamente.');
  }

  async function handlePayrollClientUpdated(message: string) {
    toast.success(message);
    await refreshAfterMutation();
  }

  function handleRowAction(client: PayrollQueueClient) {
    if (client.rowStatus === 'PENDING_CHANGE') {
      const pending = [...client.entries]
        .reverse()
        .find((entry) => entry.changeStatus === 'PENDING');
      if (pending) {
        setDeliverEntry(pending);
        return;
      }
    }
    if (client.rowStatus === 'COMPLETED') {
      const delivered = [...client.entries]
        .reverse()
        .find((entry) => entry.changeStatus === 'DELIVERED');
      if (delivered) {
        if (!openPrintWindow(buildPayrollHandoverPrintHtml(delivered))) {
          setError('No se pudo abrir el diálogo de impresión.');
        }
        return;
      }
    }
    setEntryClient(client);
  }

  function handleSearchEnter() {
    if (viewTab === 'queue') {
      if (visibleQueue.length !== 1) return;
      const client = visibleQueue[0];
      if (client.rowStatus === 'PENDING_CHANGE') {
        const pending = [...client.entries]
          .reverse()
          .find((entry) => entry.changeStatus === 'PENDING');
        if (pending) {
          setDeliverEntry(pending);
          return;
        }
      }
      setEntryClient(client);
      return;
    }
    if (filteredPending.length === 1) setDeliverEntry(filteredPending[0]);
  }

  function handlePrintSheet() {
    if (!selectedRun) return;
    if (!openPrintWindow(buildPayrollSheetPrintHtml(selectedRun, queue))) {
      setError('No se pudo abrir el diálogo de impresión.');
    }
  }

  useShortcutAction('print', handlePrintSheet, { enabled: Boolean(selectedRun) });

  if (loadingRuns && runs.length === 0) {
    return <PagePanelSkeleton label="Cargando nómina del mes" tone="collection" variant="hero-kpi-table" />;
  }

  const selectedMonthLabel = formatPeriodMonthLabel(selectedMonth);

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      {error ? (
        <div
          className="flex items-center justify-between gap-3 rounded-2xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
          role="alert"
        >
          <span>{error}</span>
          <button aria-label="Cerrar error" onClick={() => setError('')} type="button">
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      <header className="py-1">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-[28px]">Nómina del 25</h1>

            <div className="inline-flex items-center gap-1 rounded-full border border-border-soft/60 bg-card p-1 shadow-card dark:ring-1 dark:ring-white/5">
              <button
                aria-label="Mes anterior"
                className={`flex size-8 items-center justify-center rounded-full text-text-secondary hover:bg-surface-subtle hover:text-text-primary ${actionMotionClass}`}
                onClick={() => selectMonth(shiftPeriodMonth(selectedMonth, -1))}
                type="button"
              >
                <ChevronLeft className="size-4" />
              </button>
              <label className="relative inline-flex items-center gap-1.5 pl-1.5 pr-1">
                <Calendar aria-hidden="true" className="pointer-events-none size-3.5 shrink-0 text-primary" />
                <select
                  aria-label="Seleccionar mes de nómina"
                  className="cursor-pointer rounded-full bg-transparent py-1 pr-1 text-xs font-bold text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-sm"
                  onChange={(event) => selectMonth(event.target.value)}
                  value={selectedMonth}
                >
                  {monthPickerOptions.map((option) => (
                    <option className="text-text-primary" key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                aria-label="Mes siguiente"
                className={`flex size-8 items-center justify-center rounded-full text-text-secondary hover:bg-surface-subtle hover:text-text-primary ${actionMotionClass}`}
                onClick={() => selectMonth(shiftPeriodMonth(selectedMonth, 1))}
                type="button"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>

            {selectedMonth !== todayMonth ? (
              <button
                className={`rounded-full bg-primary-soft px-3 py-1.5 text-xs font-bold text-primary hover:bg-action-primary hover:text-action-foreground ${actionMotionClass}`}
                onClick={() => selectMonth(todayMonth)}
                type="button"
              >
                Mes actual
              </button>
            ) : null}

            {isEnsuringSelected ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Preparando mes...
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              className={`inline-flex h-10 items-center gap-1.5 rounded-full border border-border-soft bg-card px-4 text-xs font-semibold text-text-primary shadow-card hover:bg-surface-subtle disabled:opacity-50 ${actionMotionClass}`}
              disabled={!selectedRun}
              onClick={handlePrintSheet}
              type="button"
            >
              <Printer className="size-4" /> Imprimir
              <ShortcutBadge keys={['Mod', 'P']} />
            </button>

            {canOperatePayroll && selectedRun ? (
              <button
                className={`inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-4 text-xs font-semibold text-action-foreground shadow-md shadow-emerald-500/25 hover:bg-action-primary-hover ${actionMotionClass}`}
                onClick={() => setScannerOpen(true)}
                type="button"
              >
                <QrCode className="size-4" aria-hidden="true" />
                Escanear vouchers
              </button>
            ) : null}

            {canOperatePayroll && (
            <div className="relative" ref={moreActionsRef}>
              <button
                aria-expanded={moreActionsOpen}
                aria-haspopup="menu"
                aria-label="Más acciones"
                className={`flex size-10 items-center justify-center rounded-full border border-border-soft bg-card text-text-secondary shadow-card hover:bg-surface-subtle hover:text-text-primary ${actionMotionClass}`}
                onClick={() => setMoreActionsOpen((open) => !open)}
                type="button"
              >
                <MoreHorizontal className="size-5" />
              </button>
              {moreActionsOpen ? (
                <div
                  className="absolute right-0 top-[calc(100%+8px)] z-40 w-52 rounded-[20px] border border-border-soft bg-card p-2 text-text-primary shadow-modal"
                  role="menu"
                >
                  {[
                    { label: 'Agregar cliente', icon: UserPlus, action: () => setAddClientOpen(true) },
                    { label: 'Registrar salida', icon: ArrowUpRight, action: () => setCashOutflowOpen(true) },
                  ].map(({ label, icon: Icon, action }) => (
                    <button
                      className={`flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold hover:bg-primary-soft hover:text-primary ${actionMotionClass}`}
                      key={label}
                      onClick={() => {
                        action();
                        setMoreActionsOpen(false);
                      }}
                      role="menuitem"
                      type="button"
                    >
                      <Icon className="size-4" /> {label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            )}
          </div>
        </div>
      </header>

      {effectiveDetail ? (
        <section aria-label="Resumen del mes" className="space-y-3">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.45fr)_1fr_1fr_1fr]">
            {/* Card 1 — Cubierto este mes (Hero Emerald Card) */}
            <div className="iwm-collection-hero-gradient iwm-liquidity-gradient relative overflow-hidden rounded-panel p-5 text-action-foreground shadow-card">
              <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 size-52 rounded-full border-[26px] border-white/10" />
              <div className="relative">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-white/80">
                    {selectedMonth === todayMonth ? 'Cubierto este mes' : 'Cubierto en el mes'}
                  </p>
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-extrabold text-primary tabular-nums">
                    {reconciliation.progressPct}%
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 tabular-nums">
                  <ScaledMoney
                    className="text-[32px] font-extrabold leading-none tracking-tight text-white"
                    decimals={0}
                    prefixClassName="text-white/75"
                    value={reconciliation.coveredTotal}
                  />
                  <span className="text-xs font-semibold text-white/80">
                    de{' '}
                    <ScaledMoney
                      className="font-bold text-white"
                      decimals={0}
                      prefixClassName="text-white/75"
                      value={reconciliation.expectedTotal}
                    />
                  </span>
                </div>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full rounded-full bg-white transition-all duration-150 motion-reduce:transition-none"
                    style={{ width: `${reconciliation.progressPct}%` }}
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/15 px-3.5 py-2 text-xs font-semibold text-white/90 tabular-nums">
                  <span>
                    {reconciliation.processedClientsCount} de {reconciliation.totalClientsCount}{' '}
                    {reconciliation.totalClientsCount === 1 ? 'cliente' : 'clientes'}
                    {reconciliation.skippedClientsCount > 0
                      ? ` · ${reconciliation.skippedClientsCount} ${
                          reconciliation.skippedClientsCount === 1 ? 'no pagó' : 'no pagaron'
                        }`
                      : ''}
                  </span>
                  <span>
                    {missingToCover > 0
                      ? `Faltan ${formatDop(missingToCover, { decimals: 0, space: true })}`
                      : 'Meta cubierta'}
                  </span>
                </div>
              </div>
            </div>

            {/* Card 2 — Caja */}
            <div className="flex flex-col justify-between rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
                >
                  <Wallet className="size-4" />
                </span>
                <p className="text-sm font-bold text-text-primary">Caja</p>
              </div>
              <div className="mt-3">
                <p className="text-xs text-text-muted">Efectivo en mano</p>
                <ScaledMoney
                  className="mt-1 block text-2xl font-extrabold leading-tight text-text-primary tabular-nums"
                  decimals={0}
                  prefixClassName={MONEY_PREFIX_CLASS}
                  value={reconciliation.cashOnHand}
                />
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-sky-50 px-3 py-2 text-xs tabular-nums dark:bg-sky-500/10">
                <span className="text-text-muted">Retirado (cajero)</span>
                <ScaledMoney
                  className="font-bold text-text-primary"
                  decimals={0}
                  prefixClassName={MONEY_PREFIX_CLASS}
                  value={reconciliation.withdrawnTotal}
                />
              </div>
            </div>

            {/* Card 3 — Por devolver */}
            <button
              className={`flex flex-col justify-between rounded-panel bg-card p-5 text-left shadow-card dark:ring-1 dark:ring-white/5 ${
                reconciliation.pendingChangeTotal > 0
                  ? 'cursor-pointer hover:ring-1 hover:ring-amber-400/50'
                  : 'cursor-default'
              } ${actionMotionClass}`}
              disabled={reconciliation.pendingChangeTotal <= 0}
              onClick={() => setViewTab('pending')}
              type="button"
            >
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                >
                  <Undo2 className="size-4" />
                </span>
                <p className="text-sm font-bold text-text-primary">Por devolver</p>
              </div>
              <div className="mt-3">
                <p className="text-xs text-text-muted">Sobrantes</p>
                <ScaledMoney
                  className="mt-1 block text-2xl font-extrabold leading-tight text-text-primary tabular-nums"
                  decimals={0}
                  prefixClassName={MONEY_PREFIX_CLASS}
                  value={reconciliation.pendingChangeTotal}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-50 px-3 py-2 text-xs tabular-nums dark:bg-amber-500/10">
                <span className="text-text-muted">
                  {reconciliation.pendingChangeClientsCount === 0
                    ? 'Sin sobrantes pendientes'
                    : reconciliation.pendingChangeClientsCount === 1
                      ? '1 cliente esperando'
                      : `${reconciliation.pendingChangeClientsCount} clientes esperando`}
                </span>
                {reconciliation.deliveredChangeTotal > 0 ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-state-success">
                    Entregados{' '}
                    <ScaledMoney
                      className="font-bold"
                      decimals={0}
                      prefixClassName={MONEY_PREFIX_CLASS}
                      value={reconciliation.deliveredChangeTotal}
                    />
                  </span>
                ) : null}
              </div>
            </button>

            {/* Card 4 — Ingresos extra */}
            <div className="flex flex-col justify-between rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"
                >
                  <Sparkles className="size-4" />
                </span>
                <p className="text-sm font-bold text-text-primary">Ingresos extra</p>
              </div>
              <div className="mt-3">
                <p className="text-xs text-text-muted">Extra</p>
                <ScaledMoney
                  className="mt-1 block text-2xl font-extrabold leading-tight text-text-primary tabular-nums"
                  decimals={0}
                  prefixClassName={MONEY_PREFIX_CLASS}
                  value={reconciliation.extraTotal}
                />
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-violet-50 px-3 py-2 text-xs tabular-nums dark:bg-violet-500/10">
                <span className="text-text-muted">Fuera de nómina</span>
                <ScaledMoney
                  className="font-bold text-text-primary"
                  decimals={0}
                  prefixClassName={MONEY_PREFIX_CLASS}
                  value={reconciliation.externalTotal}
                />
              </div>
            </div>
          </div>

          {hasQuickActions ? (
            <div className="flex flex-wrap items-center gap-2 px-1">
              <span className="mr-1 text-xs font-bold text-text-primary">Por hacer</span>
              {reconciliation.pendingClientsCount > 0 ? (
                <button
                  aria-pressed={viewTab === 'queue' && statusFilter === 'PENDING_COLLECTION'}
                  className={`inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1.5 text-xs font-bold text-sky-700 tabular-nums hover:bg-sky-200 dark:bg-sky-500/15 dark:text-sky-300 ${
                    viewTab === 'queue' && statusFilter === 'PENDING_COLLECTION'
                      ? 'ring-2 ring-blue-500/40'
                      : ''
                  } ${actionMotionClass}`}
                  onClick={() => {
                    setViewTab('queue');
                    setStatusFilter((current) =>
                      current === 'PENDING_COLLECTION' ? 'ALL' : 'PENDING_COLLECTION',
                    );
                  }}
                  type="button"
                >
                  {reconciliation.pendingClientsCount === 1
                    ? '1 por retirar'
                    : `${reconciliation.pendingClientsCount} por retirar`}
                  <ArrowRight className="size-3" aria-hidden="true" />
                </button>
              ) : null}
              {reconciliation.pendingChangeClientsCount > 0 ? (
                <button
                  className={`inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-800 tabular-nums hover:bg-amber-200 dark:bg-amber-500/15 dark:text-amber-300 ${actionMotionClass}`}
                  onClick={() => setViewTab('pending')}
                  type="button"
                >
                  {reconciliation.pendingChangeClientsCount === 1
                    ? '1 sobrante por entregar'
                    : `${reconciliation.pendingChangeClientsCount} sobrantes por entregar`}
                  <ArrowRight className="size-3" aria-hidden="true" />
                </button>
              ) : null}
              {reconciliation.missingCardsCount > 0 ? (
                <button
                  aria-pressed={activeMissingCardOnly}
                  className={`inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1.5 text-xs font-bold text-rose-700 tabular-nums hover:bg-rose-200 dark:bg-rose-500/15 dark:text-rose-300 ${
                    activeMissingCardOnly ? 'ring-2 ring-state-danger/40' : ''
                  } ${actionMotionClass}`}
                  onClick={() => {
                    setViewTab('queue');
                    setMissingCardOnly((current) => !current);
                  }}
                  type="button"
                >
                  {reconciliation.missingCardsCount === 1
                    ? '1 sin tarjeta'
                    : `${reconciliation.missingCardsCount} sin tarjeta`}
                  <ArrowRight className="size-3" aria-hidden="true" />
                </button>
              ) : null}
              {reconciliation.readyToClose && reconciliation.totalClientsCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  Mes completado
                </span>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Unified Floating Controls Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-border-soft/60 bg-card p-1 shadow-card dark:ring-1 dark:ring-white/5">
          <button
            aria-pressed={viewTab === 'queue'}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13px] font-semibold ${
              viewTab === 'queue'
                ? 'bg-action-primary text-action-foreground shadow-sm shadow-emerald-500/20'
                : 'text-text-primary hover:bg-surface-subtle'
            } ${actionMotionClass}`}
            onClick={() => setViewTab('queue')}
            type="button"
          >
            Nómina del mes
          </button>
          <button
            aria-pressed={viewTab === 'pending'}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13px] font-semibold ${
              viewTab === 'pending'
                ? 'bg-action-primary text-action-foreground shadow-sm shadow-emerald-500/20'
                : 'text-text-primary hover:bg-surface-subtle'
            } ${actionMotionClass}`}
            onClick={() => setViewTab('pending')}
            type="button"
          >
            Sobrantes por entregar
            {pendingChanges.length > 0 ? (
              <span
                className={`inline-flex min-w-5 h-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold leading-none tabular-nums ${
                  viewTab === 'pending'
                    ? 'bg-white text-primary'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                }`}
              >
                {pendingChanges.length}
              </span>
            ) : null}
          </button>
        </div>

        <label className="relative block min-w-[230px] flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-muted"
          />
          <input
            aria-label="Buscar por últimos 4 dígitos, nombre o número de préstamo"
            className="h-10 w-full rounded-full border border-border-soft/60 bg-card pl-10 pr-10 text-sm font-medium text-text-primary shadow-card outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:ring-2 focus:ring-primary/15 dark:ring-1 dark:ring-white/5"
            data-shortcut-search="true"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                handleSearchEnter();
              }
            }}
            placeholder="Nombre, últimos 4 dígitos o # préstamo"
            value={query}
          />
          {!query ? (
            <ShortcutBadge
              keys={['/']}
              tone="input"
              className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 lg:inline-flex"
            />
          ) : (
            <button
              aria-label="Limpiar búsqueda"
              className={`absolute inset-y-0 right-2.5 my-auto flex size-6 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted-ui hover:text-text-primary ${actionMotionClass}`}
              onClick={() => setQuery('')}
              type="button"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </label>

        <select
          aria-label="Filtrar por estado"
          className="h-10 rounded-full border border-border-soft/60 bg-card px-4 text-xs font-semibold text-text-primary shadow-card outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-primary/15 dark:ring-1 dark:ring-white/5"
          onChange={(event) => setStatusFilter(event.target.value as PayrollStatusFilter)}
          value={statusFilter}
        >
          {PAYROLL_STATUS_FILTERS.map((filter) => (
            <option key={filter.value} value={filter.value}>
              Estado: {filter.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por banco"
          className="h-10 rounded-full border border-border-soft/60 bg-card px-4 text-xs font-semibold text-text-primary shadow-card outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-primary/15 dark:ring-1 dark:ring-white/5"
          onChange={(event) => setBankFilter(event.target.value)}
          value={bankFilter}
        >
          <option value="ALL">Banco: Todos</option>
          {PAYROLL_BANKS.map((bank) => (
            <option key={bank} value={bank}>
              Banco: {bank}
            </option>
          ))}
        </select>

        <DatePickerInput
          className="h-10 min-w-[152px] rounded-full border border-border-soft/60 bg-card px-3.5 text-xs font-semibold text-text-primary shadow-card outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-primary/15 dark:ring-1 dark:ring-white/5"
          displayValue={formatShortIsoDate(batchDate)}
          id="payroll-batch-date"
          onChange={setBatchDate}
          value={batchDate}
        />
      </div>

      {/* Unified Client List / Pending Changes / States */}
      {viewTab === 'queue' && isFuturePayroll ? (
        <div
          className="flex items-start gap-2.5 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-xs text-amber-900 shadow-card dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          role="status"
        >
          <TriangleAlert
            className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
          <p className="font-semibold leading-relaxed">
            Nómina adelantada · Estás operando {activeMonthLabel} (mes actual: {currentMonthLabel}). Los cobros se registrarán por adelantado.
          </p>
        </div>
      ) : null}

      {viewTab === 'queue' ? (
        loadingDetail ? (
          <div className="rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
            <div role="status" aria-label="Cargando jornada">
              <TableRowSkeleton rows={6} />
            </div>
          </div>
        ) : !selectedRun ? (
          runsLoadFailed && runs.length === 0 ? (
            <div className="rounded-panel bg-card px-6 py-14 text-center shadow-card dark:ring-1 dark:ring-white/5">
              <CircleAlert className="mx-auto size-9 text-state-danger" />
              <p className="mt-3 text-sm font-bold text-text-primary">
                No se pudieron cargar las nóminas
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                Hubo un problema temporal al consultar el servidor. Tus nóminas siguen intactas.
              </p>
              <button
                className={`mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground hover:bg-action-primary-hover ${actionMotionClass}`}
                onClick={() => {
                  setLoadingRuns(true);
                  setError('');
                  void loadRuns();
                }}
                type="button"
              >
                Reintentar
              </button>
            </div>
          ) : ensureErrorMonth === selectedMonth ? (
            <div className="rounded-panel bg-card px-6 py-14 text-center shadow-card dark:ring-1 dark:ring-white/5">
              <CircleAlert className="mx-auto size-9 text-state-danger" />
              <p className="mt-3 text-sm font-bold text-text-primary">
                No se pudo preparar la nómina de {selectedMonthLabel}
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                Hubo un problema temporal al consultar el servidor. Inténtalo de nuevo.
              </p>
              <button
                className={`mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground hover:bg-action-primary-hover ${actionMotionClass}`}
                disabled={isEnsuringSelected}
                onClick={() => void handleEnsureMonth(selectedMonth)}
                type="button"
              >
                Reintentar
              </button>
            </div>
          ) : (
            <div className="rounded-panel bg-card px-6 py-14 text-center shadow-card dark:ring-1 dark:ring-white/5">
              <Calendar className="mx-auto size-9 text-text-muted" />
              <p className="mt-3 text-sm font-bold text-text-primary">
                Sin nómina registrada en {selectedMonthLabel}
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                Puedes abrirla en un clic para empezar a registrar cobros de ese mes.
              </p>
              {canOperatePayroll ? (
                <button
                  className={`mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground hover:bg-action-primary-hover disabled:opacity-60 ${actionMotionClass}`}
                  disabled={isEnsuringSelected}
                  onClick={() => void handleEnsureMonth(selectedMonth)}
                  type="button"
                >
                  {isEnsuringSelected ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Plus className="size-4" />
                  )}
                  Crear nómina de {selectedMonthLabel}
                </button>
              ) : null}
            </div>
          )
        ) : !effectiveDetail && failedRunId === selectedRun.id ? (
          <div className="rounded-panel bg-card px-6 py-14 text-center shadow-card dark:ring-1 dark:ring-white/5">
            <CircleAlert className="mx-auto size-9 text-state-danger" />
            <p className="mt-3 text-sm font-bold text-text-primary">
              No se pudo cargar el listado de esta jornada
            </p>
            <p className="mt-1 text-xs text-text-secondary">
              Hubo un problema temporal al consultar el servidor. Tus datos siguen intactos.
            </p>
            <button
              className={`mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground hover:bg-action-primary-hover ${actionMotionClass}`}
              onClick={() => {
                setError('');
                setFailedRunId(null);
                setDetailAttempt((attempt) => attempt + 1);
              }}
              type="button"
            >
              Reintentar
            </button>
          </div>
        ) : queue.length === 0 ? (
          <div className="rounded-panel bg-card px-6 py-14 text-center shadow-card dark:ring-1 dark:ring-white/5">
            <Wallet className="mx-auto size-9 text-text-muted" />
            <p className="mt-3 text-sm font-bold text-text-primary">Sin clientes en esta jornada</p>
            <p className="mt-1 text-xs text-text-secondary">
              No hay clientes que coincidan con la cartera o el día de corte.
            </p>
          </div>
        ) : visibleQueue.length === 0 ? (
          <div className="rounded-panel bg-card px-6 py-14 text-center shadow-card dark:ring-1 dark:ring-white/5">
            <Search className="mx-auto size-9 text-text-muted" />
            <p className="mt-3 text-sm font-bold text-text-primary">Sin resultados</p>
            <p className="mt-1 text-xs text-text-secondary">
              Prueba con otros últimos 4 dígitos, nombre o número de préstamo.
            </p>
            {hasActiveFilters ? (
              <button
                className={`mt-4 inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-4 text-xs font-semibold text-text-primary hover:bg-surface-muted-ui ${actionMotionClass}`}
                onClick={() => {
                  setQuery('');
                  setStatusFilter('ALL');
                  setBankFilter('ALL');
                  setMissingCardOnly(false);
                }}
                type="button"
              >
                Limpiar filtros
              </button>
            ) : null}
          </div>
        ) : (
          <section
            aria-label="Listado de nómina"
            className="overflow-hidden rounded-panel border border-border-soft/60 bg-card shadow-card dark:border-white/8 dark:ring-1 dark:ring-white/5"
          >
            <div
              aria-hidden="true"
              className={`hidden xl:grid ${QUEUE_GRID} border-b border-border-soft/70 bg-surface-subtle/60 !py-2 text-[10.5px] font-bold uppercase tracking-wider text-text-muted`}
            >
              <span>Cliente y tarjeta</span>
              <span>A cobrar</span>
              <span>Retiro / Resumen</span>
              <span className="text-right">Acciones</span>
            </div>
            <div className="divide-y divide-border-soft/60">
              {visibleQueue.map((client, index) => (
                <QueueRow
                  batchDate={batchDate}
                  canVoidPayments={canVoidPayments}
                  client={client}
                  key={`${client.clientId}-${client.rowStatus}-${client.entries.length}`}
                  onAction={handleRowAction}
                  onAddCard={setCardClient}
                  onClearVoucherDraft={handleClearVoucherDraft}
                  onOpenDetailModal={setEntryClient}
                  onQuickCollect={handleQuickCollect}
                  onRevealPin={(targetClient, card) =>
                    setRevealPinCard({ client: targetClient, card })
                  }
                  onSkip={handleSkipClient}
                  onUnskip={handleUnskipClient}
                  onViewReceipts={handleViewReceipts}
                  onVoidEntry={handleVoidEntry}
                  rowNumber={rowNumberByClientId.get(client.clientId) ?? index + 1}
                  runOpen={Boolean(selectedRun)}
                />
              ))}
            </div>
          </section>
        )
      ) : filteredPending.length === 0 ? (
        <div className="rounded-panel bg-card px-6 py-14 text-center shadow-card dark:ring-1 dark:ring-white/5">
          <CheckCircle2 className="mx-auto size-9 text-state-success" />
          <p className="mt-3 text-sm font-bold text-text-primary">
            {pendingChanges.length === 0 ? 'No hay sobrantes pendientes' : 'Sin resultados'}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            {pendingChanges.length === 0
              ? 'Todos los sobrantes de todas las jornadas ya fueron entregados.'
              : 'Prueba con otros últimos 4 dígitos o nombre.'}
          </p>
        </div>
      ) : (
        <section
          aria-label="Sobrantes por entregar"
          className="divide-y divide-border-soft/60 overflow-hidden rounded-panel border border-border-soft/60 bg-card shadow-card dark:border-white/8 dark:ring-1 dark:ring-white/5"
        >
          {filteredPending.map((entry, index) => (
            <PendingChangeRow
              entry={entry}
              key={entry.id}
              onDeliver={setDeliverEntry}
              rowNumber={index + 1}
            />
          ))}
        </section>
      )}

      {entryClient && selectedRunId ? (
        <EntryDialog
          client={entryClient}
          defaultDate={batchDate}
          key={`entry-${entryClient.clientId}`}
          onClose={() => setEntryClient(null)}
          onDeliverNow={(entry) => {
            setEntryClient(null);
            setDeliverEntry(entry);
          }}
          onEntryCreated={(entry) => {
            if (entry.paymentIds.length === 0) return;
            const client = entryClient;
            setEntryClient(null);
            if (client) {
              void openReceiptsForEntry(
                client,
                entry,
                client.activeLoans.map((loan) => loan.id),
              );
            }
          }}
          onRefresh={refreshAfterMutation}
          periodMonth={activePeriodMonth}
          runId={selectedRunId}
        />
      ) : null}

      {advanceCollectConfirm ? (
        <PayrollDialog
          description={`${clientFullName(advanceCollectConfirm.client)} · ${activeMonthLabel}`}
          onOpenChange={(open) => {
            if (!open && !confirmingAdvanceCollect) setAdvanceCollectConfirm(null);
          }}
          open
          title="Cobro en nómina adelantada"
        >
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300/70 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <TriangleAlert
                className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
              <p className="leading-relaxed">
                Estás operando una nómina futura (<strong className="font-bold">{activeMonthLabel}</strong>; mes actual:{' '}
                <strong className="font-bold">{currentMonthLabel}</strong>). El cobro de{' '}
                <strong className="font-bold tabular-nums">
                  {formatDop(advanceCollectConfirm.input.withdrawnAmount, { decimals: 2, space: true })}
                </strong>{' '}
                se registrará como pago adelantado. ¿Deseas continuar?
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                className={`h-10 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary hover:bg-surface-subtle ${actionMotionClass}`}
                disabled={confirmingAdvanceCollect}
                onClick={() => setAdvanceCollectConfirm(null)}
                type="button"
              >
                Cancelar
              </button>
              <button
                className={`inline-flex h-10 items-center gap-1.5 rounded-full bg-amber-600 px-5 text-xs font-bold text-white shadow-sm hover:bg-amber-700 disabled:opacity-60 ${actionMotionClass}`}
                disabled={confirmingAdvanceCollect}
                onClick={() => void handleConfirmAdvanceCollect()}
                type="button"
              >
                {confirmingAdvanceCollect ? <Loader2 className="size-4 animate-spin" /> : null}
                Sí, cobrar adelantado
              </button>
            </div>
          </div>
        </PayrollDialog>
      ) : null}

      {receiptsDialog ? (
        <PayrollPaymentReceiptsDialog
          clientName={clientFullName(receiptsDialog.client)}
          clientPhone={receiptsDialog.client.phone ?? null}
          entry={receiptsDialog.entry}
          error={receiptsDialog.error}
          key={`receipts-${receiptsDialog.entry.id}`}
          loading={receiptsDialog.loading}
          onClose={closeReceiptsDialog}
          onDeliverNow={(entry) => {
            closeReceiptsDialog();
            setDeliverEntry(entry);
          }}
          onPrintHandover={(entry) => {
            if (!openPrintWindow(buildPayrollHandoverPrintHtml(entry))) {
              setError('No se pudo abrir el diálogo de impresión.');
            }
          }}
          onRetry={() => {
            if (receiptsDialog) {
              void openReceiptsForEntry(
                receiptsDialog.client,
                receiptsDialog.entry,
                receiptsDialog.loanIdsHint,
              );
            }
          }}
          open
          receipts={receiptsDialog.receipts}
        />
      ) : null}

      {deliverEntry ? (
        <DeliverChangeDialog
          entry={deliverEntry}
          key={`deliver-${deliverEntry.id}`}
          onClose={() => setDeliverEntry(null)}
          onDelivered={refreshAfterMutation}
        />
      ) : null}

      {cardClient ? (
        <AddCardDialog
          client={cardClient}
          key={`card-${cardClient.clientId}`}
          onClose={() => setCardClient(null)}
          onCreated={refreshAfterMutation}
        />
      ) : null}

      {cashOutflowOpen ? (
        <RegisterCashOutflowDialog
          defaultDate={batchDate}
          key={`cash-out-${batchDate}`}
          onClose={() => setCashOutflowOpen(false)}
          onRegistered={handleCashOutflowRegistered}
        />
      ) : null}

      {addClientOpen ? (
        <AddPayrollClientDialog
          onClose={() => setAddClientOpen(false)}
          onUpdated={handlePayrollClientUpdated}
          queueClientIds={queueClientIds}
        />
      ) : null}

      {selectedRun ? (
        <PayrollVoucherQrModal
          isAdmin={canManageSettings}
          key={selectedRun.id}
          onClose={() => setScannerOpen(false)}
          onVouchersUpdated={refreshAfterMutation}
          open={scannerOpen}
          runId={selectedRun.id}
          runTitle={selectedRun.title}
        />
      ) : null}

      <CardPinRevealModal
        open={Boolean(revealPinCard)}
        clientId={revealPinCard?.client.clientId ?? 0}
        clientName={revealPinCard ? clientFullName(revealPinCard.client) : ''}
        card={revealPinCard?.card ?? null}
        onClose={() => setRevealPinCard(null)}
      />
    </div>
  );
}
