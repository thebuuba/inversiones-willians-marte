'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ImagePlus,
  Loader2,
  Search,
  XCircle,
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

type PageState = 'loading' | 'ready' | 'scanning' | 'review' | 'confirming' | 'error' | 'expired';
type SaveMode = 'ADD' | 'REPLACE';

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

export function PayrollVoucherCapturePage({ token }: { token: string }) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [session, setSession] = useState<PayrollVoucherCaptureSessionItem | null>(null);
  const [pageState, setPageState] = useState<PageState>('loading');
  const [message, setMessage] = useState('Validando enlace...');
  const [scan, setScan] = useState<PayrollVoucherScanResult | null>(null);
  const [selectedClientKey, setSelectedClientKey] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [mode, setMode] = useState<SaveMode>('REPLACE');
  const [showClientSearch, setShowClientSearch] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    let active = true;
    getPublicPayrollVoucherSession(token)
      .then((nextSession) => {
        if (!active) return;
        if (new Date(nextSession.expiresAt).getTime() <= Date.now()) {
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
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    };
  }, [token]);

  const candidates = useMemo(() => scan?.allRunClients ?? [], [scan]);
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

  function selectCandidate(candidate: PayrollVoucherScanCandidate) {
    setSelectedClientKey(candidateKey(candidate));
    setMode(candidate.existingDraftAmount > 0 ? 'ADD' : 'REPLACE');
    setShowClientSearch(false);
    setClientSearch('');
  }

  function resetFileInputs() {
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  }

  async function handleFile(file?: File) {
    if (!file || pageState === 'scanning' || pageState === 'confirming') return;
    if (!file.type.startsWith('image/')) {
      setMessage('Selecciona una imagen válida del voucher.');
      setPageState('error');
      resetFileInputs();
      return;
    }

    setPageState('scanning');
    setMessage('Leyendo banco, tarjeta y monto...');
    setSuccessMessage('');
    try {
      const compressedFile = await compressImage(file, 1600, 0.84);
      const result = await scanPublicPayrollVoucher(token, compressedFile);
      setScan(result);
      setAmountInput(
        result.extracted.withdrawnAmount === null
          ? ''
          : formatCurrencyInput(String(result.extracted.withdrawnAmount)),
      );
      if (result.matchedCandidates.length === 1) {
        selectCandidate(result.matchedCandidates[0]);
      } else {
        setSelectedClientKey('');
        setMode('REPLACE');
        setShowClientSearch(result.matchedCandidates.length === 0);
      }
      setPageState('review');
      setMessage('Verifica los datos antes de confirmar.');
    } catch (error) {
      const status = getResponseStatus(error);
      setPageState(status === 404 || status === 410 ? 'expired' : 'error');
      setMessage(
        status === 404 || status === 410
          ? 'Este enlace ya no está disponible o venció.'
          : error instanceof Error
            ? error.message
            : 'No se pudo leer el voucher. Intenta con otra foto.',
      );
    } finally {
      resetFileInputs();
    }
  }

  function retryCapture() {
    setScan(null);
    setSelectedClientKey('');
    setAmountInput('');
    setClientSearch('');
    setShowClientSearch(false);
    setPageState('ready');
    setMessage('Fotografía el próximo voucher para comenzar.');
  }

  async function confirmVoucher() {
    if (!scan || !selectedCandidate || pageState === 'confirming') return;
    const amount = parseCurrencyInput(amountInput);
    if (amount <= 0) {
      setMessage('Escribe un monto retirado mayor que cero.');
      return;
    }

    setPageState('confirming');
    setMessage('Guardando voucher...');
    try {
      const result = await confirmPublicPayrollVoucher(token, {
        clientId: selectedCandidate.clientId,
        amount,
        mode: selectedCandidate.existingDraftAmount > 0 ? mode : 'REPLACE',
        cardId: selectedCandidate.cardId,
        bankSnapshot: scan.extracted.bank,
        last4Snapshot: scan.extracted.last4,
      });
      setSession((current) =>
        current ? { ...current, confirmedCount: result.confirmedCount } : current,
      );
      setSuccessMessage(
        `✓ Guardado para ${selectedCandidate.clientName}: ${formatDop(result.draft.amount, { space: true })}`,
      );
      setScan(null);
      setSelectedClientKey('');
      setAmountInput('');
      setClientSearch('');
      setShowClientSearch(false);
      setPageState('ready');
      setMessage('Listo para el siguiente voucher.');
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
      successTimerRef.current = setTimeout(() => setSuccessMessage(''), 3_500);
      navigator.vibrate?.(30);
    } catch (error) {
      const status = getResponseStatus(error);
      setPageState(status === 404 || status === 410 ? 'expired' : 'review');
      setMessage(
        status === 404 || status === 410
          ? 'Este enlace ya no está disponible o venció.'
          : error instanceof Error
            ? error.message
            : 'No se pudo guardar el voucher. Intenta nuevamente.',
      );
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
              className="mt-6 min-h-12 w-full rounded-full bg-primary px-5 text-sm font-bold text-text-inverse shadow-action hover:bg-primary-hover"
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

  const amount = parseCurrencyInput(amountInput);
  const existingAmount = selectedCandidate?.existingDraftAmount ?? 0;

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
              {session.confirmedCount} vouchers confirmados
            </span>
          </div>
        </header>

        <div aria-live="polite">
          {successMessage ? (
            <div className="rounded-2xl border border-primary-border bg-state-success-bg px-4 py-3 text-sm font-bold text-state-success">
              {successMessage}
            </div>
          ) : null}
        </div>

        {pageState === 'ready' || pageState === 'scanning' || pageState === 'error' ? (
          <section className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                {pageState === 'scanning' ? (
                  <Loader2 className="size-6 animate-spin" aria-hidden="true" />
                ) : pageState === 'error' ? (
                  <XCircle className="size-6 text-state-danger" aria-hidden="true" />
                ) : (
                  <Camera className="size-6" aria-hidden="true" />
                )}
              </span>
              <div>
                <h2 className="text-[15px] font-bold">Captura el voucher</h2>
                <p className="mt-0.5 text-sm leading-5 text-text-secondary">{message}</p>
              </div>
            </div>

            <input
              ref={cameraInputRef}
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(event) => void handleFile(event.target.files?.[0])}
              type="file"
            />
            <input
              ref={galleryInputRef}
              accept="image/*"
              className="hidden"
              onChange={(event) => void handleFile(event.target.files?.[0])}
              type="file"
            />

            <button
              className="mt-6 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-base font-bold text-text-inverse shadow-action transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              disabled={pageState === 'scanning' || !session.hasGeminiApiKey}
              onClick={() => cameraInputRef.current?.click()}
              type="button"
            >
              {pageState === 'scanning' ? (
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <Camera className="size-5" aria-hidden="true" />
              )}
              {pageState === 'scanning' ? 'Analizando voucher...' : 'Tomar foto del voucher'}
            </button>
            <button
              className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-border-strong-ui bg-card px-5 text-sm font-bold text-text-primary transition-colors hover:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-50"
              disabled={pageState === 'scanning' || !session.hasGeminiApiKey}
              onClick={() => galleryInputRef.current?.click()}
              type="button"
            >
              <ImagePlus className="size-5" aria-hidden="true" />
              Elegir de galería
            </button>
          </section>
        ) : null}

        {scan && (pageState === 'review' || pageState === 'confirming') ? (
          <section className="space-y-5 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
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
                  No detectamos una tarjeta registrada con esos dígitos. Selecciona el cliente de la jornada abajo.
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
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden="true" />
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
                        ? 'bg-primary text-text-inverse shadow-action'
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
                        ? 'bg-primary text-text-inverse shadow-action'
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
              {message !== 'Verifica los datos antes de confirmar.' &&
              message !== 'Guardando voucher...'
                ? message
                : null}
            </div>

            <button
              className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-base font-bold text-text-inverse shadow-action transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!selectedCandidate || amount <= 0 || pageState === 'confirming'}
              onClick={() => void confirmVoucher()}
              type="button"
            >
              {pageState === 'confirming' ? (
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="size-5" aria-hidden="true" />
              )}
              {pageState === 'confirming'
                ? 'Guardando...'
                : 'Confirmar y escanear siguiente'}
            </button>
            <button
              className="min-h-11 w-full rounded-full text-sm font-bold text-text-secondary hover:bg-surface-subtle"
              disabled={pageState === 'confirming'}
              onClick={retryCapture}
              type="button"
            >
              Volver a tomar la foto
            </button>
          </section>
        ) : null}
      </div>
    </main>
  );
}
