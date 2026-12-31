'use client';

import Image from 'next/image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ImagePlus,
  Info,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  PayrollVoucherCaptureSessionItem,
  PayrollVoucherScanCandidate,
  PayrollVoucherScanResult,
} from '@inversiones/shared';
import {
  confirmPublicPayrollVoucher,
  getPublicPayrollVoucherSession,
  scanPublicPayrollVoucher,
} from '@/lib/api/payroll-voucher-capture';
import { compressImage } from '@/lib/compress-image';
import { formatCurrencyInput, formatDop, parseCurrencyInput } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { PayrollVoucherLiveCamera, supportsLiveVoucherCamera } from './payroll-voucher-live-camera';
import {
  evaluateVoucherAutoConfirm,
  isRetryableVoucherScanError,
  summarizeVoucherQueue,
  type VoucherQueueItemStatus,
} from './payroll-voucher-scanner.helpers';

type PageState = 'loading' | 'ready' | 'error' | 'expired';
type SaveMode = 'ADD' | 'REPLACE';

interface VoucherQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  status: VoucherQueueItemStatus;
  scan?: PayrollVoucherScanResult;
  reason?: string;
  confirmedClientName?: string;
  confirmedAmount?: number;
  errorMessage?: string;
  retries: number;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function triggerVibrate(ms: number) {
  if (typeof navigator === 'undefined') return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Vibration API is optional on some browsers.
  }
}

function getResponseStatus(error: unknown) {
  return typeof error === 'object' && error !== null && 'response' in error
    ? (error.response as { status?: number } | undefined)?.status
    : undefined;
}

function candidateKey(candidate: PayrollVoucherScanCandidate) {
  return `${candidate.clientId}:${candidate.cardId ?? 'sin-tarjeta'}`;
}

function confidenceLabel(confidence: PayrollVoucherScanResult['extracted']['confidence']) {
  if (confidence === 'HIGH') return 'Confianza alta';
  if (confidence === 'MEDIUM') return 'Confianza media';
  return 'Revisar datos';
}

function SessionSkeleton() {
  return (
    <main className="min-h-screen bg-page px-4 py-6 text-text-primary sm:px-6">
      <div className="mx-auto w-full max-w-xl animate-pulse space-y-4" aria-label="Cargando captura">
        <div className="h-24 rounded-panel bg-card shadow-card" />
        <div className="h-72 rounded-panel bg-card shadow-card" />
      </div>
    </main>
  );
}

function VoucherStatusPill({ status }: { status: VoucherQueueItemStatus }) {
  const label =
    status === 'queued'
      ? 'En cola'
      : status === 'scanning'
        ? 'Leyendo…'
        : status === 'auto_confirmed'
          ? 'Auto-guardado'
          : status === 'confirmed'
            ? 'Confirmado'
            : status === 'needs_review'
              ? 'Revisar'
              : 'Error';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset',
        status === 'queued' && 'bg-surface-muted-ui text-text-secondary ring-border-soft',
        status === 'scanning' && 'bg-primary-soft text-primary ring-primary-border',
        (status === 'auto_confirmed' || status === 'confirmed') &&
          'bg-state-success-bg text-state-success ring-primary-border',
        status === 'needs_review' &&
          'bg-state-warning-bg text-state-warning ring-state-warning/25',
        status === 'error' && 'bg-state-danger-bg text-state-danger ring-state-danger/25',
      )}
    >
      {status === 'scanning' ? (
        <Loader2 className="size-3 shrink-0 animate-spin" aria-hidden="true" />
      ) : null}
      {label}
    </span>
  );
}

interface VoucherReviewCardProps {
  item: VoucherQueueItem;
  scan: PayrollVoucherScanResult;
  token: string;
  onConfirmed: (
    itemId: string,
    clientId: number,
    clientName: string,
    confirmedCount: number,
    confirmedAmount: number,
  ) => void;
  onDiscard: (itemId: string) => void;
  onSessionExpired: () => void;
}

function VoucherReviewCard({
  item,
  scan,
  token,
  onConfirmed,
  onDiscard,
  onSessionExpired,
}: VoucherReviewCardProps) {
  const initialCandidate = scan.matchedCandidates.length === 1 ? scan.matchedCandidates[0] : null;
  const [selectedClientKey, setSelectedClientKey] = useState(
    initialCandidate ? candidateKey(initialCandidate) : '',
  );
  const [amountInput, setAmountInput] = useState(
    scan.extracted.withdrawnAmount === null
      ? ''
      : formatCurrencyInput(String(scan.extracted.withdrawnAmount)),
  );
  const [mode, setMode] = useState<SaveMode>(
    initialCandidate && initialCandidate.existingDraftAmount > 0 ? 'ADD' : 'REPLACE',
  );
  const [showClientSearch, setShowClientSearch] = useState(scan.matchedCandidates.length === 0);
  const [clientSearch, setClientSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const candidates = useMemo(() => scan.allRunClients, [scan]);
  const selectedCandidate = useMemo(
    () => candidates.find((candidate) => candidateKey(candidate) === selectedClientKey) ?? null,
    [candidates, selectedClientKey],
  );
  const filteredClients = useMemo(() => {
    const query = clientSearch.trim().toLocaleLowerCase('es');
    if (!query) return candidates;
    return candidates.filter((candidate) =>
      `${candidate.clientName} ${candidate.bank ?? ''} ${candidate.last4 ?? ''}`
        .toLocaleLowerCase('es')
        .includes(query),
    );
  }, [candidates, clientSearch]);

  const amount = parseCurrencyInput(amountInput);
  const existingAmount = selectedCandidate?.existingDraftAmount ?? 0;

  function selectCandidate(candidate: PayrollVoucherScanCandidate) {
    setSelectedClientKey(candidateKey(candidate));
    setMode(candidate.existingDraftAmount > 0 ? 'ADD' : 'REPLACE');
    setShowClientSearch(false);
    setClientSearch('');
    setErrorMessage('');
  }

  async function handleConfirm() {
    if (!selectedCandidate || amount <= 0 || submitting) return;
    setSubmitting(true);
    setErrorMessage('');
    try {
      const result = await confirmPublicPayrollVoucher(token, {
        clientId: selectedCandidate.clientId,
        amount,
        mode: selectedCandidate.existingDraftAmount > 0 ? mode : 'REPLACE',
        cardId: selectedCandidate.cardId,
        bankSnapshot: scan.extracted.bank,
        last4Snapshot: scan.extracted.last4,
      });
      onConfirmed(
        item.id,
        selectedCandidate.clientId,
        selectedCandidate.clientName,
        result.confirmedCount,
        result.draft.amount,
      );
    } catch (error) {
      const status = getResponseStatus(error);
      if (status === 404 || status === 410) {
        onSessionExpired();
        return;
      }
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'No se pudo guardar el voucher. Intenta nuevamente.',
      );
      setSubmitting(false);
    }
  }

  return (
    <section className="space-y-5 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
      <div className="flex items-start gap-3">
        <Image
          alt="Voucher a revisar"
          className="size-20 shrink-0 rounded-xl border border-border-soft object-cover"
          height={80}
          src={item.previewUrl}
          unoptimized
          width={80}
        />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-surface-muted-ui px-3 py-1.5 text-sm font-bold text-text-primary">
              {scan.extracted.bank ?? 'Banco no detectado'} ·{' '}
              {scan.extracted.last4 ? `•••• ${scan.extracted.last4}` : 'tarjeta no detectada'}
            </span>
            <span
              className={cn(
                'rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset',
                scan.extracted.confidence === 'HIGH'
                  ? 'bg-state-success-bg text-state-success ring-primary-border'
                  : scan.extracted.confidence === 'MEDIUM'
                    ? 'bg-state-warning-bg text-state-warning ring-state-warning/20'
                    : 'bg-state-danger-bg text-state-danger ring-state-danger/20',
              )}
            >
              {confidenceLabel(scan.extracted.confidence)}
            </span>
          </div>
          <p className="rounded-2xl border border-state-warning/30 bg-state-warning-bg px-3.5 py-2.5 text-xs font-semibold leading-5 text-state-warning">
            {item.reason ?? 'Revisa los datos detectados antes de confirmar.'}
          </p>
        </div>
      </div>

      <div>
        <h2 className="text-[15px] font-bold">Cliente del voucher</h2>
        {scan.matchedCandidates.length === 1 && selectedCandidate ? (
          <div className="mt-3 flex items-center gap-3 rounded-2xl border border-primary-border bg-state-success-bg p-4">
            <CheckCircle2 className="size-5 shrink-0 text-state-success" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-text-primary">
                {selectedCandidate.clientName}
              </p>
              <p className="mt-0.5 text-xs text-text-secondary">
                Coincidencia automática · •••• {selectedCandidate.last4 ?? 'sin dígitos'}
              </p>
            </div>
          </div>
        ) : null}

        {scan.matchedCandidates.length > 1 ? (
          <div className="mt-3 rounded-2xl border border-state-warning/30 bg-state-warning-bg p-4">
            <p className="text-sm font-bold text-state-warning">
              {scan.matchedCandidates.length} clientes coinciden con ••••{' '}
              {scan.extracted.last4 ?? 'los dígitos detectados'} — elige cuál es:
            </p>
            <div className="mt-3 grid gap-2">
              {scan.matchedCandidates.map((candidate) => {
                const selected = candidateKey(candidate) === selectedClientKey;
                return (
                  <button
                    key={candidateKey(candidate)}
                    className={cn(
                      'flex min-h-12 items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-left transition-colors',
                      selected
                        ? 'border-primary text-primary ring-1 ring-primary'
                        : 'border-border-soft text-text-primary hover:border-primary-border',
                    )}
                    onClick={() => selectCandidate(candidate)}
                    type="button"
                  >
                    <span className="text-sm font-bold">{candidate.clientName}</span>
                    {selected ? <Check className="size-5 shrink-0" aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {scan.matchedCandidates.length === 0 && !selectedCandidate ? (
          <div className="mt-3 rounded-2xl border border-state-warning/30 bg-state-warning-bg p-3.5 text-xs font-semibold leading-5 text-state-warning">
            No detectamos una tarjeta registrada con esos dígitos. Selecciona el cliente de la
            jornada abajo.
          </div>
        ) : null}

        {scan.matchedCandidates.length !== 1 && selectedCandidate ? (
          <div className="mt-3 flex items-center gap-3 rounded-2xl border border-primary-border bg-state-success-bg p-4">
            <CheckCircle2 className="size-5 shrink-0 text-state-success" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-text-primary">
                {selectedCandidate.clientName}
              </p>
              <p className="mt-0.5 text-xs text-text-secondary">
                Seleccionado manualmente
                {selectedCandidate.last4 ? ` · •••• ${selectedCandidate.last4}` : ''}
              </p>
            </div>
          </div>
        ) : null}

        <button
          aria-expanded={showClientSearch}
          className="mt-3 flex min-h-11 w-full items-center justify-between rounded-xl px-1 text-sm font-bold text-primary"
          onClick={() => setShowClientSearch((current) => !current)}
          type="button"
        >
          <span>{selectedCandidate ? 'Cambiar cliente' : 'Seleccionar cliente'}</span>
          <ChevronDown
            className={cn('size-5 transition-transform', showClientSearch && 'rotate-180')}
            aria-hidden="true"
          />
        </button>

        {showClientSearch ? (
          <div className="mt-2 rounded-2xl border border-border-soft bg-surface-subtle p-3">
            <label className="relative block">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted"
                aria-hidden="true"
              />
              <span className="sr-only">Buscar cliente de la jornada</span>
              <input
                autoFocus
                className="h-12 w-full rounded-xl border border-border-strong-ui bg-card pl-10 pr-3 text-base text-text-primary placeholder:text-text-muted"
                onChange={(event) => setClientSearch(event.target.value)}
                placeholder="Buscar por nombre, banco o últimos 4"
                type="search"
                value={clientSearch}
              />
            </label>
            <div className="mt-2 max-h-56 space-y-2 overflow-y-auto">
              {filteredClients.length ? (
                filteredClients.map((candidate) => (
                  <button
                    key={candidateKey(candidate)}
                    className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl bg-card px-3 py-2 text-left text-sm font-semibold text-text-primary hover:bg-primary-soft"
                    onClick={() => selectCandidate(candidate)}
                    type="button"
                  >
                    <span className="min-w-0 truncate">{candidate.clientName}</span>
                    <span className="shrink-0 text-xs text-text-muted">
                      {candidate.last4 ? `•••• ${candidate.last4}` : 'Sin tarjeta'}
                    </span>
                  </button>
                ))
              ) : (
                <p className="px-2 py-4 text-center text-sm text-text-secondary">
                  No encontramos clientes con esa búsqueda.
                </p>
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div>
        <label className="text-sm font-bold text-text-primary" htmlFor="voucher-amount">
          Monto retirado RD$
        </label>
        <input
          id="voucher-amount"
          className="mt-2 h-[52px] w-full rounded-control-comfortable border border-border-strong-ui bg-card px-4 text-lg font-bold text-text-primary tabular-nums"
          inputMode="decimal"
          onChange={(event) => setAmountInput(formatCurrencyInput(event.target.value))}
          placeholder="0.00"
          value={amountInput}
        />
        {scan.extracted.availableBalance !== null ? (
          <p className="mt-2 text-xs leading-5 text-text-muted tabular-nums">
            Balance restante en voucher:{' '}
            {formatDop(scan.extracted.availableBalance, { space: true })} (ignorado)
          </p>
        ) : null}
      </div>

      {selectedCandidate && existingAmount > 0 ? (
        <div className="rounded-2xl border border-primary-border bg-primary-soft p-4">
          <p className="text-sm font-semibold text-text-primary tabular-nums">
            Ya tiene {formatDop(existingAmount, { space: true })} escaneado en esta jornada
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button
              className={cn(
                'min-h-12 rounded-full px-4 text-sm font-bold tabular-nums transition-colors',
                mode === 'ADD'
                  ? 'bg-action-primary text-action-foreground shadow-action'
                  : 'border border-primary-border bg-card text-primary',
              )}
              onClick={() => setMode('ADD')}
              type="button"
            >
              Sumar (Total {formatDop(existingAmount + amount, { space: true })})
            </button>
            <button
              className={cn(
                'min-h-12 rounded-full px-4 text-sm font-bold tabular-nums transition-colors',
                mode === 'REPLACE'
                  ? 'bg-action-primary text-action-foreground shadow-action'
                  : 'border border-primary-border bg-card text-primary',
              )}
              onClick={() => setMode('REPLACE')}
              type="button"
            >
              Reemplazar ({formatDop(amount, { space: true })})
            </button>
          </div>
        </div>
      ) : null}

      <div aria-live="polite" className="text-sm font-semibold text-state-danger">
        {errorMessage}
      </div>

      <button
        className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-action-primary px-5 text-base font-bold text-action-foreground shadow-action transition-colors hover:bg-action-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
        disabled={!selectedCandidate || amount <= 0 || submitting}
        onClick={() => void handleConfirm()}
        type="button"
      >
        {submitting ? (
          <Loader2 className="size-5 animate-spin" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="size-5" aria-hidden="true" />
        )}
        {submitting ? 'Guardando...' : 'Confirmar'}
      </button>
      <button
        className="min-h-11 w-full rounded-full text-sm font-bold text-text-secondary hover:bg-surface-subtle disabled:opacity-50"
        disabled={submitting}
        onClick={() => onDiscard(item.id)}
        type="button"
      >
        Descartar
      </button>
    </section>
  );
}

export function PayrollVoucherCapturePage({ token }: { token: string }) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRef = useRef<VoucherQueueItem[]>([]);
  const processingRef = useRef(false);
  const unmountedRef = useRef(false);
  const expiredRef = useRef(false);
  const nextItemIdRef = useRef(0);
  const confirmedClientIdsRef = useRef<Set<number>>(new Set());

  const [session, setSession] = useState<PayrollVoucherCaptureSessionItem | null>(null);
  const [pageState, setPageState] = useState<PageState>('loading');
  const [message, setMessage] = useState('Validando enlace...');
  const [queue, setQueue] = useState<VoucherQueueItem[]>([]);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [queueListOpen, setQueueListOpen] = useState(true);
  const [lastAutoToast, setLastAutoToast] = useState('');
  const [photoNotice, setPhotoNotice] = useState('');
  const [photoFlash, setPhotoFlash] = useState(false);

  useEffect(() => {
    let active = true;
    getPublicPayrollVoucherSession(token)
      .then((nextSession) => {
        if (!active) return;
        if (new Date(nextSession.expiresAt).getTime() <= Date.now()) {
          expiredRef.current = true;
          setPageState('expired');
          setMessage('Este enlace de captura ya venció.');
          return;
        }
        setSession(nextSession);
        if (!nextSession.hasGeminiApiKey) {
          setPageState('error');
          setMessage('El lector de vouchers todavía no está configurado. Avísale al administrador.');
          return;
        }
        setPageState('ready');
        setMessage('Fotografía el próximo voucher para comenzar.');
      })
      .catch((error) => {
        if (!active) return;
        const status = getResponseStatus(error);
        if (status === 404 || status === 410) expiredRef.current = true;
        setPageState(status === 404 || status === 410 ? 'expired' : 'error');
        setMessage(
          status === 404 || status === 410
            ? 'Este enlace ya no está disponible o venció.'
            : error instanceof Error
              ? error.message
              : 'No se pudo conectar. Revisa la red e intenta nuevamente.',
        );
      });

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      queueRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const liveCameraSupported =
    typeof window !== 'undefined' ? supportsLiveVoucherCamera() : false;
  const queueSummary = useMemo(() => summarizeVoucherQueue(queue), [queue]);
  const firstNeedsReview = useMemo(
    () => queue.find((item) => item.status === 'needs_review') ?? null,
    [queue],
  );
  const activeReview = reviewingId
    ? (queue.find((item) => item.id === reviewingId) ?? null)
    : null;
  const activeReviewScan = activeReview?.scan;

  function updateQueue(updater: (items: VoucherQueueItem[]) => VoucherQueueItem[]) {
    if (unmountedRef.current) return;
    const next = updater(queueRef.current);
    queueRef.current = next;
    setQueue(next);
  }

  function patchItem(id: string, patch: Partial<VoucherQueueItem>) {
    updateQueue((items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  function showAutoToast(text: string) {
    if (unmountedRef.current) return;
    setLastAutoToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setLastAutoToast('');
    }, 4000);
  }

  function expireSession() {
    expiredRef.current = true;
    if (unmountedRef.current) return;
    setPageState('expired');
    setMessage('Este enlace ya no está disponible o venció.');
  }

  function resetFileInputs() {
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  }

  function removeItem(id: string) {
    const target = queueRef.current.find((item) => item.id === id);
    if (!target || target.status === 'scanning') return;
    updateQueue((items) => items.filter((item) => item.id !== id));
    URL.revokeObjectURL(target.previewUrl);
    setReviewingId((current) => (current === id ? null : current));
  }

  function retryItem(id: string) {
    if (expiredRef.current) return;
    patchItem(id, { status: 'queued', retries: 0, errorMessage: undefined });
    void drainQueue();
  }

  function openFirstReview() {
    if (!firstNeedsReview) return;
    setCameraOpen(false);
    setReviewingId(firstNeedsReview.id);
  }

  function advanceAfterReview(doneId: string) {
    const next = queueRef.current.find(
      (item) => item.status === 'needs_review' && item.id !== doneId,
    );
    setReviewingId(next ? next.id : null);
  }

  function handleReviewConfirmed(
    itemId: string,
    clientId: number,
    clientName: string,
    confirmedCount: number,
    confirmedAmount: number,
  ) {
    confirmedClientIdsRef.current.add(clientId);
    setSession((current) =>
      current ? { ...current, confirmedCount } : current,
    );
    patchItem(itemId, {
      status: 'confirmed',
      confirmedClientName: clientName,
      confirmedAmount,
      reason: undefined,
      errorMessage: undefined,
    });
    showAutoToast(`✓ ${clientName} · ${formatDop(confirmedAmount, { space: true })}`);
    triggerVibrate(30);
    advanceAfterReview(itemId);
  }

  function handleReviewDiscarded(itemId: string) {
    removeItem(itemId);
    advanceAfterReview(itemId);
  }

  function enqueueFiles(files: File[], options?: { fromSingleCamera?: boolean }) {
    if (expiredRef.current) return;
    const validFiles = files.filter((file) => file.type.startsWith('image/'));
    if (!validFiles.length) {
      if (!unmountedRef.current) {
        setMessage('Selecciona una imagen válida del voucher.');
      }
      resetFileInputs();
      return;
    }

    const newItems: VoucherQueueItem[] = validFiles.map((file) => {
      nextItemIdRef.current += 1;
      return {
        id: `voucher-item-${nextItemIdRef.current}`,
        file,
        previewUrl: URL.createObjectURL(file),
        status: 'queued',
        retries: 0,
      };
    });

    updateQueue((items) => [...items, ...newItems]);
    setPageState('ready');
    setMessage('Cola activa: seguimos leyendo mientras capturas el próximo voucher.');
    resetFileInputs();

    if (options?.fromSingleCamera) {
      setPhotoNotice('Foto agregada a la cola');
      setPhotoFlash(true);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = setTimeout(() => {
        noticeTimerRef.current = null;
        setPhotoNotice('');
      }, 1800);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => {
        flashTimerRef.current = null;
        setPhotoFlash(false);
      }, 180);
    }

    void drainQueue();
  }

  async function drainQueue() {
    if (processingRef.current) return;
    if (expiredRef.current || unmountedRef.current) return;
    processingRef.current = true;
    let processedCount = 0;
    try {
      while (!unmountedRef.current && !expiredRef.current) {
        const next = queueRef.current.find((item) => item.status === 'queued');
        if (!next) break;

        if (processedCount > 0) {
          await wait(350);
          if (unmountedRef.current || expiredRef.current) break;
        }
        processedCount += 1;

        patchItem(next.id, { status: 'scanning', errorMessage: undefined });
        try {
          const compressed = await compressImage(next.file, 1600, 0.84);
          if (unmountedRef.current || expiredRef.current) break;
          const result = await scanPublicPayrollVoucher(token, compressed);
          if (unmountedRef.current || expiredRef.current) break;

          const decision = evaluateVoucherAutoConfirm(result, confirmedClientIdsRef.current);
          if (decision.action === 'auto_confirm') {
            try {
              const confirmed = await confirmPublicPayrollVoucher(token, {
                clientId: decision.candidate.clientId,
                amount: decision.amount,
                mode: 'REPLACE',
                cardId: decision.candidate.cardId,
                bankSnapshot: result.extracted.bank,
                last4Snapshot: result.extracted.last4,
              });
              if (unmountedRef.current || expiredRef.current) break;
              confirmedClientIdsRef.current.add(decision.candidate.clientId);
              setSession((current) =>
                current ? { ...current, confirmedCount: confirmed.confirmedCount } : current,
              );
              patchItem(next.id, {
                status: 'auto_confirmed',
                scan: result,
                confirmedClientName: decision.candidate.clientName,
                confirmedAmount: confirmed.draft.amount,
                reason: undefined,
                errorMessage: undefined,
              });
              showAutoToast(
                `✓ ${decision.candidate.clientName} · ${formatDop(confirmed.draft.amount, { space: true })}`,
              );
              triggerVibrate(30);
            } catch (confirmError) {
              const status = getResponseStatus(confirmError);
              if (status === 404 || status === 410) {
                expireSession();
                break;
              }
              patchItem(next.id, {
                status: 'needs_review',
                scan: result,
                reason:
                  confirmError instanceof Error
                    ? confirmError.message
                    : 'No se pudo guardar automáticamente. Confírmalo manualmente.',
                errorMessage: undefined,
              });
            }
          } else {
            patchItem(next.id, {
              status: 'needs_review',
              scan: result,
              reason: decision.reason,
              errorMessage: undefined,
            });
          }
        } catch (error) {
          if (unmountedRef.current) break;
          const status = getResponseStatus(error);
          if (status === 404 || status === 410) {
            expireSession();
            break;
          }
          if (isRetryableVoucherScanError(error) && next.retries < 2) {
            const retries = next.retries + 1;
            patchItem(next.id, { retries });
            await wait(retries * 2500);
            if (unmountedRef.current || expiredRef.current) break;
            patchItem(next.id, { status: 'queued' });
            continue;
          }
          patchItem(next.id, {
            status: 'error',
            errorMessage:
              error instanceof Error
                ? error.message
                : 'No se pudo leer el voucher. Intenta con otra foto.',
          });
        }
      }
    } finally {
      processingRef.current = false;
    }
  }

  if (pageState === 'loading') return <SessionSkeleton />;

  if (!session || pageState === 'expired') {
    const expired = pageState === 'expired';
    return (
      <main className="flex min-h-screen items-center justify-center bg-page px-5 py-8 text-text-primary">
        <section className="w-full max-w-md rounded-panel bg-card p-7 shadow-card dark:ring-1 dark:ring-white/5">
          <XCircle className="size-12 text-state-danger" aria-hidden="true" />
          <h1 className="mt-5 text-2xl font-bold">
            {expired ? 'Enlace no disponible' : 'No pudimos cargar la captura'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-text-secondary">{message}</p>
          {!expired ? (
            <button
              className="mt-6 min-h-12 w-full rounded-full bg-action-primary px-5 text-sm font-bold text-action-foreground shadow-action hover:bg-action-primary-hover"
              onClick={() => window.location.reload()}
              type="button"
            >
              Intentar nuevamente
            </button>
          ) : null}
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-page px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(1.5rem+env(safe-area-inset-top))] text-text-primary sm:px-6">
      <div className="mx-auto w-full max-w-xl space-y-4">
        <header className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">Modo ráfaga</p>
              <h1 className="mt-1 truncate text-xl font-bold tracking-tight sm:text-2xl">
                {session.runTitle}
              </h1>
            </div>
            <span className="shrink-0 rounded-full bg-state-success-bg px-3 py-1.5 text-xs font-bold text-state-success ring-1 ring-inset ring-primary-border tabular-nums">
              {session.confirmedCount} confirmados
            </span>
          </div>
        </header>

        {queue.length > 0 ? (
          <section className="rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted-ui px-3 py-1.5 text-xs font-bold text-text-secondary tabular-nums ring-1 ring-inset ring-border-soft">
                {queueSummary.pending > 0 ? (
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
                ) : null}
                Procesando ({queueSummary.pending})
              </span>
              <span className="inline-flex items-center rounded-full bg-state-success-bg px-3 py-1.5 text-xs font-bold text-state-success ring-1 ring-inset ring-primary-border tabular-nums">
                Auto-guardados ({queueSummary.autoConfirmed})
              </span>
              <button
                className={cn(
                  'inline-flex min-h-9 items-center rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset tabular-nums transition-colors',
                  queueSummary.needsReview > 0
                    ? 'bg-state-warning-bg text-state-warning ring-state-warning/25 hover:opacity-90'
                    : 'cursor-default bg-surface-muted-ui text-text-muted ring-border-soft',
                )}
                disabled={queueSummary.needsReview === 0}
                onClick={openFirstReview}
                type="button"
              >
                Por revisar ({queueSummary.needsReview})
              </button>
              <span className="inline-flex items-center rounded-full bg-state-danger-bg px-3 py-1.5 text-xs font-bold text-state-danger ring-1 ring-inset ring-state-danger/25 tabular-nums">
                Con error ({queueSummary.failed})
              </span>
            </div>
          </section>
        ) : null}

        <div aria-live="polite" className="space-y-2">
          {photoNotice ? (
            <div className="rounded-2xl border border-primary-border bg-state-success-bg px-4 py-3 text-sm font-bold text-state-success">
              {photoNotice}
            </div>
          ) : null}
          {lastAutoToast ? (
            <div className="rounded-2xl border border-primary-border bg-state-success-bg px-4 py-3 text-sm font-bold text-state-success tabular-nums">
              {lastAutoToast}
            </div>
          ) : null}
        </div>

        <section className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Camera className="size-6" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[15px] font-bold">Captura en ráfaga</h2>
              <p className="mt-0.5 text-sm leading-5 text-text-secondary">{message}</p>
            </div>
          </div>

          <input
            ref={cameraInputRef}
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) enqueueFiles([file], { fromSingleCamera: true });
            }}
            type="file"
          />
          <input
            ref={galleryInputRef}
            accept="image/*"
            className="hidden"
            multiple
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = '';
              enqueueFiles(files);
            }}
            type="file"
          />

          {liveCameraSupported ? (
            <button
              className="mt-6 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-action-primary px-5 text-base font-bold text-action-foreground shadow-action transition-colors hover:bg-action-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!session.hasGeminiApiKey}
              onClick={() => setCameraOpen(true)}
              type="button"
            >
              <Zap className="size-5" aria-hidden="true" />
              Escaneo continuo (cámara en vivo)
            </button>
          ) : null}

          <button
            className={cn(
              'inline-flex w-full items-center justify-center gap-2 rounded-full px-5 font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
              liveCameraSupported
                ? 'mt-3 min-h-12 border border-border-strong-ui bg-card text-sm text-text-primary hover:bg-primary-soft'
                : 'mt-6 min-h-14 bg-action-primary text-base text-action-foreground shadow-action hover:bg-action-primary-hover',
            )}
            disabled={!session.hasGeminiApiKey}
            onClick={() => cameraInputRef.current?.click()}
            type="button"
          >
            <Camera className="size-5" aria-hidden="true" />
            Tomar foto (encolar)
          </button>

          {!liveCameraSupported ? (
            <p className="mt-3 flex items-start gap-2 rounded-2xl border border-primary-border bg-primary-soft p-3.5 text-xs font-semibold leading-5 text-text-secondary">
              <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <span>
                En red local sin HTTPS la cámara en vivo se desactiva en Safari, pero puedes tomar
                fotos seguidas o elegir varias de galería y el sistema las procesa en fila.
              </span>
            </p>
          ) : null}

          <button
            className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-border-strong-ui bg-card px-5 text-sm font-bold text-text-primary transition-colors hover:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!session.hasGeminiApiKey}
            onClick={() => galleryInputRef.current?.click()}
            type="button"
          >
            <ImagePlus className="size-5" aria-hidden="true" />
            Elegir fotos de galería
          </button>
        </section>

        {activeReview && activeReviewScan ? (
          <VoucherReviewCard
            key={activeReview.id}
            item={activeReview}
            onConfirmed={handleReviewConfirmed}
            onDiscard={handleReviewDiscarded}
            onSessionExpired={expireSession}
            scan={activeReviewScan}
            token={token}
          />
        ) : null}

        {queue.length > 0 ? (
          <section className="rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5">
            <button
              aria-expanded={queueListOpen}
              className="flex min-h-11 w-full items-center justify-between gap-2 text-left"
              onClick={() => setQueueListOpen((current) => !current)}
              type="button"
            >
              <span className="text-sm font-bold tabular-nums">
                Cola reciente ({queue.length})
              </span>
              <ChevronDown
                className={cn(
                  'size-5 text-text-secondary transition-transform',
                  queueListOpen && 'rotate-180',
                )}
                aria-hidden="true"
              />
            </button>
            {queueListOpen ? (
              <ul className="mt-2 space-y-2">
                {queue.map((item) => {
                  const showConfirmedText =
                    (item.status === 'auto_confirmed' || item.status === 'confirmed') &&
                    item.confirmedClientName;
                  return (
                    <li
                      key={item.id}
                      className="flex items-center gap-3 rounded-2xl border border-border-soft bg-surface-subtle p-2.5"
                    >
                      <Image
                        alt=""
                        className="size-12 shrink-0 rounded-lg border border-border-soft object-cover"
                        height={48}
                        src={item.previewUrl}
                        unoptimized
                        width={48}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <VoucherStatusPill status={item.status} />
                          {showConfirmedText ? (
                            <span className="truncate text-sm font-bold tabular-nums text-text-primary">
                              {item.confirmedClientName}
                              {item.confirmedAmount !== undefined
                                ? ` · ${formatDop(item.confirmedAmount, { space: true })}`
                                : ''}
                            </span>
                          ) : null}
                        </div>
                        {item.status === 'error' && item.errorMessage ? (
                          <p className="mt-1 text-xs font-semibold leading-4 text-state-danger">
                            {item.errorMessage}
                          </p>
                        ) : null}
                        {item.status === 'needs_review' && item.reason ? (
                          <p className="mt-1 text-xs leading-4 text-text-secondary">{item.reason}</p>
                        ) : null}
                      </div>
                      {item.status === 'needs_review' ? (
                        <button
                          className="inline-flex min-h-9 shrink-0 items-center rounded-full bg-state-warning-bg px-3 text-xs font-bold text-state-warning ring-1 ring-inset ring-state-warning/25"
                          onClick={() => setReviewingId(item.id)}
                          type="button"
                        >
                          Revisar
                        </button>
                      ) : null}
                      {item.status === 'error' ? (
                        <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                          <button
                            className="inline-flex min-h-9 items-center justify-center gap-1 rounded-full bg-primary-soft px-3 text-xs font-bold text-primary ring-1 ring-inset ring-primary-border"
                            onClick={() => retryItem(item.id)}
                            type="button"
                          >
                            <RefreshCw className="size-3.5" aria-hidden="true" />
                            Reintentar
                          </button>
                          <button
                            className="inline-flex min-h-9 items-center justify-center gap-1 rounded-full px-3 text-xs font-bold text-text-secondary hover:bg-state-danger-bg hover:text-state-danger"
                            onClick={() => removeItem(item.id)}
                            type="button"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                            Quitar
                          </button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        ) : null}
      </div>

      {cameraOpen && liveCameraSupported ? (
        <PayrollVoucherLiveCamera
          confirmedTotal={session.confirmedCount}
          lastToastText={lastAutoToast}
          onCaptureFile={(file) => enqueueFiles([file])}
          onClose={() => setCameraOpen(false)}
          onOpenGallery={() => {
            setCameraOpen(false);
            galleryInputRef.current?.click();
          }}
          onOpenReview={() => {
            if (firstNeedsReview) {
              setCameraOpen(false);
              setReviewingId(firstNeedsReview.id);
            }
          }}
          queueSummary={queueSummary}
          runTitle={session.runTitle}
        />
      ) : null}

      {photoFlash ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[70] bg-white"
        />
      ) : null}
    </main>
  );
}
