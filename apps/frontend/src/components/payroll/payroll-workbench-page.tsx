'use client';

import {
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  CircleAlert,
  CreditCard,
  FileText,
  HandCoins,
  Loader2,
  MoreHorizontal,
  Plus,
  Printer,
  QrCode,
  Search,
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
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { PagePanelSkeleton, TableRowSkeleton } from '@/components/ui/polymet-skeleton';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { invalidateAfterPayrollMutation } from '@/lib/cache-invalidation';
import { useAuth } from '@/lib/auth-context';
import { getPortfolios, type PortfolioItem } from '@/lib/api/portfolios';
import {
  createPayrollEntry,
  getPayrollRunDetail,
  getPayrollRuns,
  getPendingPayrollChanges,
  skipPayrollClient,
  unskipPayrollClient,
  updatePayrollRunStatus,
  voidPayrollEntry,
} from '@/lib/api/payroll';
import { deletePayrollVoucherDraft } from '@/lib/api/payroll-voucher-capture';
import { readClientCache, writeClientCache } from '@/lib/client-cache';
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
  CloseRunConfirmDialog,
  DeliverChangeDialog,
  EntryDialog,
  NewRunDialog,
  RegisterCashOutflowDialog,
} from './payroll-dialogs';
import { PendingChangeRow, QueueRow } from './payroll-queue-rows';
import { PayrollVoucherQrModal } from './payroll-voucher-qr-modal';
import {
  clientFullName,
  EMPTY_QUEUE,
  formatShortIsoDate,
  MONEY_PREFIX_CLASS,
  openPrintWindow,
  QUEUE_GRID,
  todayIso,
} from './payroll-shared';

export function PayrollWorkbenchPage() {
  const { user } = useAuth();
  const [runs, setRuns] = useState<PayrollRunSummary[]>(() => readClientCache<PayrollRunSummary[]>('payroll:runs')?.data ?? []);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(() => runs.find((run) => run.status === 'OPEN')?.id ?? runs[0]?.id ?? null);
  const selectedRunRef = useRef(selectedRunId);
  const detailVersion = useRef(0);
  const runsCacheVersion = useCacheRevalidationVersion(['payroll:runs', 'payroll:pending', 'portfolios:lite']);
  const detailCacheVersion = useCacheRevalidationVersion(selectedRunId ? `payroll:run:${selectedRunId}` : []);
  useEffect(() => { selectedRunRef.current = selectedRunId; }, [selectedRunId]);
  const [failedRunId, setFailedRunId] = useState<string | null>(null);
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [detail, setDetail] = useState<PayrollRunDetail | null>(() => selectedRunId ? readClientCache<PayrollRunDetail>(`payroll:run:${selectedRunId}`)?.data ?? null : null);
  const [pendingChanges, setPendingChanges] = useState<PayrollEntryItem[]>(() => readClientCache<PayrollEntryItem[]>('payroll:pending')?.data ?? []);
  const [portfolios, setPortfolios] = useState<PortfolioItem[]>(() => readClientCache<PortfolioItem[]>('portfolios:lite')?.data ?? []);
  const [loadingRuns, setLoadingRuns] = useState(() => !readClientCache('payroll:runs'));
  const [runsLoadFailed, setRunsLoadFailed] = useState(false);
  const [error, setError] = useState('');
  const [viewTab, setViewTab] = useState<'queue' | 'pending'>('queue');
  const [query, setQuery] = useState('');
  const [batchDate, setBatchDate] = useState(todayIso);
  const [statusFilter, setStatusFilter] = useState<PayrollStatusFilter>('ALL');
  const [bankFilter, setBankFilter] = useState('ALL');
  const [newRunOpen, setNewRunOpen] = useState(false);
  const [entryClient, setEntryClient] = useState<PayrollQueueClient | null>(null);
  const [deliverEntry, setDeliverEntry] = useState<PayrollEntryItem | null>(null);
  const [cardClient, setCardClient] = useState<PayrollQueueClient | null>(null);
  const [revealPinCard, setRevealPinCard] = useState<{
    client: PayrollQueueClient;
    card: ClientCardSummary;
  } | null>(null);
  const [busyStatus, setBusyStatus] = useState(false);
  const [cashOutflowOpen, setCashOutflowOpen] = useState(false);
  const [addClientOpen, setAddClientOpen] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const [closeRunConfirmOpen, setCloseRunConfirmOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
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
    const [runsResult, pendingResult, portfolioResult] = await Promise.allSettled([
      getPayrollRuns(),
      getPendingPayrollChanges(),
      getPortfolios({ lite: true }),
    ]);
    if (runsResult.status === 'rejected') {
      throw runsResult.reason;
    }
    return {
      runsData: runsResult.value,
      pendingData: pendingResult.status === 'fulfilled' ? pendingResult.value : null,
      portfolioData: portfolioResult.status === 'fulfilled' ? portfolioResult.value : null,
    };
  }, []);

  const applyRunsSnapshot = useCallback(
    (
      snapshot: Awaited<ReturnType<typeof fetchRunsSnapshot>>,
      preferId?: string,
    ) => {
      const { runsData, pendingData, portfolioData } = snapshot;
      writeClientCache('payroll:runs', runsData, 60_000);
      if (pendingData !== null) {
        writeClientCache('payroll:pending', pendingData, 60_000);
        setPendingChanges(pendingData);
      }
      if (portfolioData !== null) {
        writeClientCache('portfolios:lite', portfolioData, 60_000);
        setPortfolios(portfolioData);
      }
      setRuns(runsData);
      setRunsLoadFailed(false);
      setSelectedRunId((current) => {
        const target = preferId ?? current;
        if (target && runsData.some((run) => run.id === target)) return target;
        return runsData.find((run) => run.status === 'OPEN')?.id ?? runsData[0]?.id ?? null;
      });
    },
    [],
  );

  const loadRuns = useCallback(
    async (preferId?: string) => {
      try {
        applyRunsSnapshot(await fetchRunsSnapshot(), preferId);
      } catch {
        setRunsLoadFailed(true);
        setError('No se pudieron cargar las jornadas de nómina.');
      } finally {
        setLoadingRuns(false);
      }
    },
    [applyRunsSnapshot, fetchRunsSnapshot],
  );

  useEffect(() => {
    const cachedRuns = readClientCache<PayrollRunSummary[]>('payroll:runs');
    const cachedPending = readClientCache<PayrollEntryItem[]>('payroll:pending');
    const cachedPortfolios = readClientCache<PortfolioItem[]>('portfolios:lite');
    if (
      cachedRuns && !cachedRuns.stale &&
      cachedPending && !cachedPending.stale &&
      cachedPortfolios && !cachedPortfolios.stale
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
        setError('No se pudieron cargar las jornadas de nómina.');
        setLoadingRuns(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyRunsSnapshot, fetchRunsSnapshot, runsCacheVersion]);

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
          setError('No se pudo cargar la jornada seleccionada.');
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

  const sortedRuns = useMemo(
    () =>
      [...runs].sort((a, b) => {
        if (a.status !== b.status) return a.status === 'OPEN' ? -1 : 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }),
    [runs],
  );

  const effectiveDetail = selectedRunId
    ? detail?.run.id === selectedRunId ? detail : readClientCache<PayrollRunDetail>(`payroll:run:${selectedRunId}`)?.data ?? null
    : null;
  const selectedRun = runs.find((run) => run.id === selectedRunId) ?? effectiveDetail?.run ?? null;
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

  const loadingDetail = Boolean(selectedRunId) && !effectiveDetail && failedRunId !== selectedRunId;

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
    setError('');
    await createPayrollEntry(selectedRunId, {
      clientId: client.clientId,
      cardId: input.cardId,
      withdrawnAmount: input.withdrawnAmount,
      withdrawnDate: input.withdrawnDate,
      loans: input.loans.map((item) => ({ ...item, applicationMode: 'AUTOMATIC' })),
    });
    invalidateAfterPayrollMutation();
    await refreshAfterMutation();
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
      if (filteredQueue.length !== 1) return;
      const client = filteredQueue[0];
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

  async function handleToggleRunStatus() {
    if (!selectedRun) return;
    setBusyStatus(true);
    setError('');
    try {
      await updatePayrollRunStatus(selectedRun.id, selectedRun.status === 'OPEN' ? 'CLOSED' : 'OPEN');
      invalidateAfterPayrollMutation();
      await loadRuns(selectedRun.id);
      setCloseRunConfirmOpen(false);
    } catch {
      setError('No se pudo cambiar el estado de la jornada.');
    } finally {
      setBusyStatus(false);
    }
  }

  function requestRunStatusChange() {
    if (!selectedRun) return;
    if (
      selectedRun.status === 'OPEN' &&
      (reconciliation.pendingClientsCount > 0 || reconciliation.pendingChangeClientsCount > 0)
    ) {
      setCloseRunConfirmOpen(true);
      return;
    }
    void handleToggleRunStatus();
  }

  function handlePrintSheet() {
    if (!selectedRun) return;
    if (!openPrintWindow(buildPayrollSheetPrintHtml(selectedRun, queue))) {
      setError('No se pudo abrir el diálogo de impresión.');
    }
  }

  useShortcutAction('print', handlePrintSheet, { enabled: Boolean(selectedRun) });

  async function handleRunCreated(run: PayrollRunSummary) {
    setNewRunOpen(false);
    setRuns((current) => [run, ...current.filter((item) => item.id !== run.id)]);
    setSelectedRunId(run.id);
    invalidateAfterPayrollMutation();
    await loadRuns(run.id);
  }

  if (loadingRuns && runs.length === 0) {
    return <PagePanelSkeleton label="Cargando jornadas de nómina" tone="collection" variant="hero-kpi-table" />;
  }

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

      <header className="iwm-collection-hero-gradient rounded-panel px-5 py-4 text-white shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            {sortedRuns.length > 0 ? (
              <>
                <h1 className="sr-only">Nómina del 25</h1>
                <select
                  aria-label="Seleccionar jornada"
                  className="min-w-0 max-w-[min(72vw,360px)] bg-transparent text-lg font-extrabold tracking-tight text-white outline-none"
                  onChange={(event) => setSelectedRunId(event.target.value || null)}
                  value={selectedRunId ?? ''}
                >
                  {sortedRuns.map((run) => (
                    <option className="text-text-primary" key={run.id} value={run.id}>
                      {run.title}
                    </option>
                  ))}
                </select>
                {selectedRun ? (
                  <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold">
                    {selectedRun.status === 'OPEN' ? 'Abierta' : 'Cerrada'}
                  </span>
                ) : null}
              </>
            ) : (
              <h1 className="text-lg font-extrabold tracking-tight">Nómina del 25</h1>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-primary shadow-soft transition hover:bg-white/95 disabled:opacity-50"
              disabled={!selectedRun}
              onClick={handlePrintSheet}
              type="button"
            >
              <Printer className="size-4" /> Imprimir
              <ShortcutBadge keys={['Mod', 'P']} tone="onPrimary" />
            </button>

            {selectedRun?.status === 'OPEN' ? (
              <button
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white text-primary px-3.5 text-xs font-bold shadow-soft transition hover:bg-white/95 dark:text-teal-800"
                onClick={() => setScannerOpen(true)}
                type="button"
              >
                <QrCode className="size-4" aria-hidden="true" />
                Escanear vouchers
              </button>
            ) : null}

            <div className="relative" ref={moreActionsRef}>
              <button
                aria-expanded={moreActionsOpen}
                aria-haspopup="menu"
                aria-label="Más acciones"
                className="flex size-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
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
                    { label: 'Nueva jornada', icon: Plus, action: () => setNewRunOpen(true) },
                    { label: 'Agregar cliente', icon: UserPlus, action: () => setAddClientOpen(true) },
                    { label: 'Registrar salida', icon: ArrowUpRight, action: () => setCashOutflowOpen(true) },
                  ].map(({ label, icon: Icon, action }) => (
                    <button
                      className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold transition hover:bg-primary-soft hover:text-primary"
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

            {selectedRun ? (
              <>
                <span aria-hidden="true" className="mx-1 h-6 w-px bg-white/25" />
                <button
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/15 px-4 text-xs font-bold text-white transition hover:bg-white/25 disabled:opacity-50"
                  disabled={busyStatus}
                  onClick={requestRunStatusChange}
                  type="button"
                >
                  {busyStatus ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : selectedRun.status === 'OPEN' ? (
                    <CheckCircle2 className="size-4" />
                  ) : (
                    <FileText className="size-4" />
                  )}
                  {selectedRun.status === 'OPEN' ? 'Cerrar jornada' : 'Reabrir jornada'}
                </button>
              </>
            ) : null}
          </div>
        </div>
      </header>

      {effectiveDetail ? (
        <section
          aria-label="Resumen de la jornada"
          className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <div className="grid gap-4 md:grid-cols-[minmax(240px,auto)_minmax(260px,1fr)] md:items-center">
            <p className="flex flex-wrap items-baseline gap-x-1.5 text-sm font-semibold text-text-secondary tabular-nums">
              <span>Cubierto</span>
              <ScaledMoney
                className="text-xl font-extrabold text-text-primary"
                decimals={0}
                prefixClassName={MONEY_PREFIX_CLASS}
                value={reconciliation.coveredTotal}
              />
              <span>de</span>
              <ScaledMoney
                className="font-bold text-text-primary"
                decimals={0}
                prefixClassName={MONEY_PREFIX_CLASS}
                value={reconciliation.expectedTotal}
              />
            </p>
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-3 text-xs font-semibold text-text-secondary tabular-nums">
                <span>
                  {reconciliation.processedClientsCount} de {reconciliation.totalClientsCount}{' '}
                  {reconciliation.totalClientsCount === 1 ? 'cliente' : 'clientes'}
                  {reconciliation.skippedClientsCount > 0
                    ? ` · ${reconciliation.skippedClientsCount} ${reconciliation.skippedClientsCount === 1 ? 'no pagó' : 'no pagaron'}`
                    : ''}
                </span>
                <span>{reconciliation.progressPct}%</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-subtle">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${reconciliation.progressPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-border-soft pt-4 sm:grid-cols-3 xl:grid-cols-6">
            {[
              { label: 'Retirado (cajero)', value: reconciliation.withdrawnTotal },
              { label: 'Efectivo en mano', value: reconciliation.cashOnHand },
            ].map((item) => (
              <div className="min-w-0 tabular-nums" key={item.label}>
                <p className="text-[11px] font-semibold text-text-muted">{item.label}</p>
                <ScaledMoney
                  className="mt-0.5 block truncate text-sm font-extrabold text-text-primary"
                  decimals={0}
                  prefixClassName={MONEY_PREFIX_CLASS}
                  value={item.value}
                />
              </div>
            ))}
            <button
              className="min-w-0 text-left tabular-nums disabled:cursor-default"
              disabled={reconciliation.pendingChangeTotal <= 0}
              onClick={() => setViewTab('pending')}
              type="button"
            >
              <span className="block text-[11px] font-semibold text-text-muted">Sobrantes</span>
              <ScaledMoney
                className="mt-0.5 block truncate text-sm font-extrabold text-text-primary"
                decimals={0}
                prefixClassName={MONEY_PREFIX_CLASS}
                value={reconciliation.pendingChangeTotal}
              />
            </button>
            {reconciliation.extraTotal > 0 ? (
              <div className="min-w-0 tabular-nums">
                <p className="text-[11px] font-semibold text-text-muted">Extra</p>
                <ScaledMoney className="mt-0.5 block truncate text-sm font-extrabold" decimals={0} prefixClassName={MONEY_PREFIX_CLASS} value={reconciliation.extraTotal} />
              </div>
            ) : null}
            {reconciliation.externalTotal > 0 ? (
              <div className="min-w-0 tabular-nums">
                <p className="text-[11px] font-semibold text-text-muted">Fuera de nómina</p>
                <ScaledMoney className="mt-0.5 block truncate text-sm font-extrabold" decimals={0} prefixClassName={MONEY_PREFIX_CLASS} value={reconciliation.externalTotal} />
              </div>
            ) : null}
            {reconciliation.deliveredChangeTotal > 0 ? (
              <div className="min-w-0 tabular-nums">
                <p className="text-[11px] font-semibold text-text-muted">Entregados</p>
                <ScaledMoney className="mt-0.5 block truncate text-sm font-extrabold" decimals={0} prefixClassName={MONEY_PREFIX_CLASS} value={reconciliation.deliveredChangeTotal} />
              </div>
            ) : null}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {reconciliation.pendingClientsCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-bold text-amber-800 tabular-nums dark:text-amber-300">
                <Banknote className="size-3.5" aria-hidden="true" />
                {reconciliation.pendingClientsCount === 1
                  ? '1 pendiente por retirar'
                  : `${reconciliation.pendingClientsCount} pendientes por retirar`}
              </span>
            ) : null}
            {reconciliation.pendingChangeClientsCount > 0 ? (
              <button
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-bold text-amber-800 tabular-nums transition hover:bg-amber-400/30 dark:text-amber-300"
                onClick={() => setViewTab('pending')}
                type="button"
              >
                <HandCoins className="size-3.5" aria-hidden="true" />
                {reconciliation.pendingChangeClientsCount === 1
                  ? '1 sobrante por entregar'
                  : `${reconciliation.pendingChangeClientsCount} sobrantes por entregar`}
              </button>
            ) : null}
            {reconciliation.missingCardsCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-state-danger-bg px-3 py-1 text-xs font-bold text-state-danger tabular-nums">
                <CreditCard className="size-3.5" aria-hidden="true" />
                {reconciliation.missingCardsCount === 1
                  ? '1 sin tarjeta'
                  : `${reconciliation.missingCardsCount} sin tarjeta`}
              </span>
            ) : null}
            {reconciliation.readyToClose && reconciliation.totalClientsCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-state-success-bg px-3 py-1 text-xs font-bold text-state-success">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Lista para cerrar
              </span>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              aria-pressed={viewTab === 'queue'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition ${
                viewTab === 'queue'
                  ? 'bg-primary text-text-inverse shadow-action'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
              onClick={() => setViewTab('queue')}
              type="button"
            >
              Jornada actual
            </button>
            <button
              aria-pressed={viewTab === 'pending'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition ${
                viewTab === 'pending'
                  ? 'bg-primary text-text-inverse shadow-action'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
              onClick={() => setViewTab('pending')}
              type="button"
            >
              Sobrantes por entregar
              {pendingChanges.length > 0 ? (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${
                    viewTab === 'pending'
                      ? 'bg-white/20 text-text-inverse'
                      : 'bg-amber-400/20 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {pendingChanges.length}
                </span>
              ) : null}
            </button>
          </div>
          <DatePickerInput
            className="h-10 min-w-[160px] rounded-full border border-border-soft bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary outline-none transition focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15"
            displayValue={formatShortIsoDate(batchDate)}
            id="payroll-batch-date"
            onChange={setBatchDate}
            value={batchDate}
          />
        </div>

        <div className="border-b border-border-soft px-5 py-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_190px_190px]">
            <label className="relative block min-w-0">
              <Search
                aria-hidden="true"
                className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-text-muted"
              />
              <input
                aria-label="Buscar por últimos 4 dígitos, nombre o número de préstamo"
                className="h-11 w-full rounded-full border border-border-soft bg-surface-subtle pl-11 pr-12 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15"
                data-shortcut-search="true"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    handleSearchEnter();
                  }
                }}
                placeholder="Buscar por últimos 4 dígitos (ej. 4821), nombre o # préstamo"
                value={query}
              />
              {!query && (
                <ShortcutBadge
                  keys={['/']}
                  tone="input"
                  className="pointer-events-none absolute right-3.5 top-1/2 hidden -translate-y-1/2 lg:inline-flex"
                />
              )}
            </label>
            <select
              aria-label="Filtrar por estado"
              className="h-11 w-full rounded-full border border-border-soft bg-surface-subtle px-4 text-xs font-semibold text-text-primary outline-none transition focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15"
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
              className="h-11 w-full rounded-full border border-border-soft bg-surface-subtle px-4 text-xs font-semibold text-text-primary outline-none transition focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15"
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
          </div>
        </div>

        {viewTab === 'queue' ? (
          loadingDetail ? (
            <div className="p-6">
              <div role="status" aria-label="Cargando jornada">
                <TableRowSkeleton rows={6} />
              </div>
            </div>
          ) : !selectedRun ? (
            runsLoadFailed && runs.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <CircleAlert className="mx-auto size-9 text-state-danger" />
                <p className="mt-3 text-sm font-bold text-text-primary">
                  No se pudieron cargar las jornadas de nómina
                </p>
                <p className="mt-1 text-xs text-text-secondary">
                  Hubo un problema temporal al consultar el servidor. Tus jornadas siguen intactas.
                </p>
                <button
                  className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse transition hover:bg-primary-hover"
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
            ) : (
              <div className="px-6 py-14 text-center">
                <CreditCard className="mx-auto size-9 text-text-muted" />
                <p className="mt-3 text-sm font-bold text-text-primary">Aún no hay jornadas de nómina</p>
                <p className="mt-1 text-xs text-text-secondary">
                  Crea la primera jornada para empezar a registrar retiros y sobrantes.
                </p>
                <button
                  className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse transition hover:bg-primary-hover"
                  onClick={() => setNewRunOpen(true)}
                  type="button"
                >
                  <Plus className="size-4" /> Nueva jornada
                </button>
              </div>
            )
          ) : !effectiveDetail && failedRunId === selectedRun.id ? (
            <div className="px-6 py-14 text-center">
              <CircleAlert className="mx-auto size-9 text-state-danger" />
              <p className="mt-3 text-sm font-bold text-text-primary">
                No se pudo cargar el listado de esta jornada
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                Hubo un problema temporal al consultar el servidor. Tus datos siguen intactos.
              </p>
              <button
                className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse transition hover:bg-primary-hover"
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
            <div className="px-6 py-14 text-center">
              <Wallet className="mx-auto size-9 text-text-muted" />
              <p className="mt-3 text-sm font-bold text-text-primary">Sin clientes en esta jornada</p>
              <p className="mt-1 text-xs text-text-secondary">
                No hay clientes que coincidan con la cartera o el día de corte.
              </p>
            </div>
          ) : filteredQueue.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Search className="mx-auto size-9 text-text-muted" />
              <p className="mt-3 text-sm font-bold text-text-primary">Sin resultados</p>
              <p className="mt-1 text-xs text-text-secondary">
                Prueba con otros últimos 4 dígitos, nombre o número de préstamo.
              </p>
            </div>
          ) : (
            <>
              <div
                className={`hidden border-b border-border-soft bg-page/50 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-text-muted lg:grid ${QUEUE_GRID}`}
              >
                <span>#</span>
                <span>Cliente</span>
                <span>Tarjeta(s)</span>
                <span className="text-right">A cobrar</span>
                <span className="text-right">Le llegó</span>
                <span className="text-right">Acción</span>
              </div>
              <div className="divide-y divide-border-soft">
                {filteredQueue.map((client, index) => (
                  <QueueRow
                    batchDate={batchDate}
                    canVoidPayments={user?.role === 'ADMIN' || Boolean(user?.permissions?.canVoidPayments)}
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
                    onVoidEntry={handleVoidEntry}
                    rowNumber={rowNumberByClientId.get(client.clientId) ?? index + 1}
                    runOpen={selectedRun?.status === 'OPEN'}
                  />
                ))}
              </div>
            </>
          )
        ) : filteredPending.length === 0 ? (
          <div className="px-6 py-14 text-center">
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
          <div className="divide-y divide-border-soft">
            {filteredPending.map((entry, index) => (
              <PendingChangeRow
                entry={entry}
                key={entry.id}
                onDeliver={setDeliverEntry}
                rowNumber={index + 1}
              />
            ))}
          </div>
        )}
      </section>

      {newRunOpen ? (
        <NewRunDialog
          onClose={() => setNewRunOpen(false)}
          onCreated={handleRunCreated}
          portfolios={portfolios}
        />
      ) : null}

      {entryClient && selectedRunId ? (
        <EntryDialog
          client={entryClient}
          key={`entry-${entryClient.clientId}`}
          onClose={() => setEntryClient(null)}
          onDeliverNow={(entry) => {
            setEntryClient(null);
            setDeliverEntry(entry);
          }}
          onRefresh={refreshAfterMutation}
          runId={selectedRunId}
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
          isAdmin={user?.role === 'ADMIN'}
          key={selectedRun.id}
          onClose={() => setScannerOpen(false)}
          onVouchersUpdated={refreshAfterMutation}
          open={scannerOpen}
          runId={selectedRun.id}
          runTitle={selectedRun.title}
        />
      ) : null}

      {closeRunConfirmOpen && selectedRun ? (
        <CloseRunConfirmDialog
          busy={busyStatus}
          onClose={() => setCloseRunConfirmOpen(false)}
          onConfirm={handleToggleRunStatus}
          pendingChangeClients={queue.filter((client) => client.rowStatus === 'PENDING_CHANGE')}
          pendingClients={queue.filter((client) => client.rowStatus === 'PENDING_COLLECTION')}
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
