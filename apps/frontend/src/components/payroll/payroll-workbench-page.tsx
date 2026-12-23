'use client';

import {
  ArrowUpRight,
  Banknote,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  FileText,
  HandCoins,
  Loader2,
  Plus,
  Printer,
  Search,
  ShieldCheck,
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
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { PagePanelSkeleton, TableRowSkeleton } from '@/components/ui/polymet-skeleton';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { invalidateAfterPayrollMutation } from '@/lib/cache-invalidation';
import { getPortfolios, type PortfolioItem } from '@/lib/api/portfolios';
import {
  createPayrollEntry,
  getPayrollRunDetail,
  getPayrollRuns,
  getPendingPayrollChanges,
  skipPayrollClient,
  unskipPayrollClient,
  updatePayrollRunStatus,
} from '@/lib/api/payroll';
import { readClientCache, writeClientCache } from '@/lib/client-cache';
import { useCacheRevalidationVersion } from '@/lib/use-client-cache';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import {
  buildPayrollHandoverPrintHtml,
  buildPayrollSheetPrintHtml,
  filterPayrollQueue,
  PAYROLL_STATUS_FILTERS,
  sortPayrollQueueAlphabetically,
  type PayrollStatusFilter,
} from './payroll.helpers';
import {
  AddCardDialog,
  AddPayrollClientDialog,
  DeliverChangeDialog,
  EntryDialog,
  NewRunDialog,
  RegisterCashOutflowDialog,
} from './payroll-dialogs';
import {
  PayrollKpiCard,
  PendingChangeRow,
  QueueRow,
} from './payroll-queue-rows';
import {
  clientFullName,
  EMPTY_QUEUE,
  openPrintWindow,
  QUEUE_GRID,
  todayIso,
} from './payroll-shared';

export function PayrollWorkbenchPage() {
  const [runs, setRuns] = useState<PayrollRunSummary[]>(() => readClientCache<PayrollRunSummary[]>('payroll:runs')?.data ?? []);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(() => runs.find((run) => run.status === 'OPEN')?.id ?? runs[0]?.id ?? null);
  const selectedRunRef = useRef(selectedRunId);
  const detailVersion = useRef(0);
  const runsCacheVersion = useCacheRevalidationVersion(['payroll:runs', 'payroll:pending', 'portfolios:with-loans']);
  const detailCacheVersion = useCacheRevalidationVersion(selectedRunId ? `payroll:run:${selectedRunId}` : []);
  useEffect(() => { selectedRunRef.current = selectedRunId; }, [selectedRunId]);
  const [failedRunId, setFailedRunId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PayrollRunDetail | null>(() => selectedRunId ? readClientCache<PayrollRunDetail>(`payroll:run:${selectedRunId}`)?.data ?? null : null);
  const [pendingChanges, setPendingChanges] = useState<PayrollEntryItem[]>(() => readClientCache<PayrollEntryItem[]>('payroll:pending')?.data ?? []);
  const [portfolios, setPortfolios] = useState<PortfolioItem[]>(() => readClientCache<PortfolioItem[]>('portfolios:with-loans')?.data ?? []);
  const [loadingRuns, setLoadingRuns] = useState(() => !readClientCache('payroll:runs'));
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
  const [notice, setNotice] = useState('');

  const fetchRunsSnapshot = useCallback(async () => {
    const [runsData, pendingData, portfolioData] = await Promise.all([
      getPayrollRuns(),
      getPendingPayrollChanges(),
      getPortfolios(),
    ]);
    return { runsData, pendingData, portfolioData };
  }, []);

  const applyRunsSnapshot = useCallback(
    (
      snapshot: Awaited<ReturnType<typeof fetchRunsSnapshot>>,
      preferId?: string,
    ) => {
      const { runsData, pendingData, portfolioData } = snapshot;
      writeClientCache('payroll:runs', runsData, 60_000);
      writeClientCache('payroll:pending', pendingData, 60_000);
      writeClientCache('portfolios:with-loans', portfolioData, 60_000);
      setRuns(runsData);
      setPendingChanges(pendingData);
      setPortfolios(portfolioData);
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
    const cachedPortfolios = readClientCache<PortfolioItem[]>('portfolios:with-loans');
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
  }, [selectedRunId, detailCacheVersion]);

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
    () => filterPayrollQueue(queue, { query, statusFilter, bankFilter }),
    [queue, query, statusFilter, bankFilter],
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

  const totalClients = effectiveDetail?.summary.totalClients ?? queue.length;
  const processedClients =
    selectedRun?.processedClientsCount ?? effectiveDetail?.summary.processedClients ?? 0;
  const pendingChangeCount = selectedRun?.pendingChangeCount ?? pendingChanges.length;
  const skippedClients = effectiveDetail?.summary.skippedClients ?? 0;
  const collectedHint =
    skippedClients > 0
      ? `${processedClients} / ${totalClients} cobrados · ${skippedClients} no pagaron`
      : `${processedClients} / ${totalClients} clientes`;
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

  function handleCashOutflowRegistered() {
    setCashOutflowOpen(false);
    setNotice('Salida registrada en Caja correctamente.');
  }

  async function handlePayrollClientUpdated(message: string) {
    setNotice(message);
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
    } catch {
      setError('No se pudo cambiar el estado de la jornada.');
    } finally {
      setBusyStatus(false);
    }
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

      {notice ? (
        <div
          className="flex items-center justify-between gap-3 rounded-2xl border border-state-success/30 bg-state-success-bg px-4 py-3 text-xs font-semibold text-state-success"
          role="status"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="size-4" /> {notice}
          </span>
          <button aria-label="Cerrar aviso" onClick={() => setNotice('')} type="button">
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      <header className="iwm-collection-hero-gradient relative overflow-hidden rounded-panel p-5 text-white shadow-xl shadow-teal-900/20 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-16 size-56 rounded-full bg-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-28 size-48 rounded-full bg-white/8"
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-xs">
              <ShieldCheck className="size-3.5" /> Nómina del 25 · Orden A–Z
            </span>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight">Nómina del 25</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold backdrop-blur-xs">
              <CalendarDays className="size-4" />
              <span className="sr-only">Jornada</span>
              <select
                aria-label="Seleccionar jornada"
                className="max-w-[220px] bg-transparent text-xs font-semibold text-white outline-none"
                onChange={(event) => setSelectedRunId(event.target.value || null)}
                value={selectedRunId ?? ''}
              >
                {sortedRuns.length === 0 ? <option value="">Sin jornadas</option> : null}
                {sortedRuns.map((run) => (
                  <option className="text-text-primary" key={run.id} value={run.id}>
                    {run.title} · {run.status === 'OPEN' ? 'Abierta' : 'Cerrada'}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-primary shadow-soft transition hover:bg-white/95 dark:text-teal-800"
              onClick={() => setNewRunOpen(true)}
              type="button"
            >
              <Plus className="size-4" /> Nueva jornada
            </button>
            <button
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-xs font-bold text-white backdrop-blur-xs transition hover:bg-white/25"
              onClick={() => setAddClientOpen(true)}
              type="button"
            >
              <UserPlus className="size-4" /> Agregar cliente
            </button>
            <button
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-xs font-bold text-white backdrop-blur-xs transition hover:bg-white/25 disabled:opacity-50"
              disabled={!selectedRun}
              onClick={handlePrintSheet}
              type="button"
            >
              <Printer className="size-4" /> Imprimir hoja
              <ShortcutBadge keys={['Mod', 'P']} tone="onPrimary" />
            </button>
            <button
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-xs font-bold text-white backdrop-blur-xs transition hover:bg-white/25"
              onClick={() => setCashOutflowOpen(true)}
              type="button"
            >
              <ArrowUpRight className="size-4" /> Registrar salida
            </button>
            {selectedRun ? (
              <button
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-xs font-bold text-white backdrop-blur-xs transition hover:bg-white/25 disabled:opacity-50"
                disabled={busyStatus}
                onClick={() => void handleToggleRunStatus()}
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
            ) : null}
          </div>
        </div>
      </header>

      <section
        aria-label="Resumen de la jornada"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <PayrollKpiCard
          icon={<CreditCard className="size-5" />}
          label="Retirado en cajero"
          tone="teal"
        >
          <ScaledMoney value={Number(selectedRun?.totalWithdrawn ?? 0)} />
        </PayrollKpiCard>
        <PayrollKpiCard
          hint={collectedHint}
          icon={<Banknote className="size-5" />}
          label="Cobrado a préstamos"
          tone="emerald"
        >
          <ScaledMoney value={Number(selectedRun?.totalApplied ?? 0)} />
        </PayrollKpiCard>
        <PayrollKpiCard
          hint={`${pendingChangeCount} ${pendingChangeCount === 1 ? 'cliente' : 'clientes'}`}
          icon={<HandCoins className="size-5" />}
          label="Sobrantes por entregar"
          tone="amber"
        >
          <ScaledMoney value={Number(selectedRun?.pendingChangeTotal ?? 0)} />
        </PayrollKpiCard>
        <PayrollKpiCard
          hint="Salida de caja"
          icon={<Wallet className="size-5" />}
          label="Sobrantes entregados"
          tone="default"
        >
          <ScaledMoney value={Number(selectedRun?.deliveredChangeTotal ?? 0)} />
        </PayrollKpiCard>
      </section>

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
          {selectedRun ? (
            <span className="text-xs font-medium text-text-muted">
              {selectedRun.title} · {selectedRun.status === 'OPEN' ? 'Abierta' : 'Cerrada'}
            </span>
          ) : null}
        </div>

        <div className="space-y-3 border-b border-border-soft px-5 py-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_185px]">
            <label className="relative block">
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
            <div className="flex items-center gap-2">
              <DatePickerInput
                id="payroll-batch-date"
                value={batchDate}
                onChange={setBatchDate}
                className="h-11 w-full rounded-full border border-border-soft bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary outline-none transition focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {PAYROLL_STATUS_FILTERS.map((filter) => (
              <button
                aria-pressed={statusFilter === filter.value}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === filter.value
                    ? 'bg-primary text-text-inverse shadow-sm'
                    : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary'
                }`}
                key={filter.value}
                onClick={() => setStatusFilter(filter.value)}
                type="button"
              >
                {filter.label}
              </button>
            ))}
            <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-border-soft sm:block" />
            {['ALL', 'Banreservas', 'Popular', 'BHD', 'APAP'].map((bank) => (
              <button
                aria-pressed={bankFilter === bank}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  bankFilter === bank
                    ? 'bg-primary text-text-inverse shadow-sm'
                    : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary'
                }`}
                key={bank}
                onClick={() => setBankFilter(bank)}
                type="button"
              >
                {bank === 'ALL' ? 'Todos' : bank}
              </button>
            ))}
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
                <span>Cliente (A–Z)</span>
                <span>Tarjeta(s)</span>
                <span>Total a cobrar y préstamos</span>
                <span>Retirado / Sobrante</span>
                <span className="text-right">Acción</span>
              </div>
              <div className="divide-y divide-border-soft">
                {filteredQueue.map((client, index) => (
                  <QueueRow
                    batchDate={batchDate}
                    client={client}
                    key={`${client.clientId}-${client.rowStatus}-${client.entries.length}`}
                    onAction={handleRowAction}
                    onAddCard={setCardClient}
                    onOpenDetailModal={setEntryClient}
                    onQuickCollect={handleQuickCollect}
                    onRevealPin={(targetClient, card) =>
                      setRevealPinCard({ client: targetClient, card })
                    }
                    onSkip={handleSkipClient}
                    onUnskip={handleUnskipClient}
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
