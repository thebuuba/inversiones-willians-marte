'use client';

import Image from 'next/image';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  ScanLine,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { PayrollVoucherCaptureSessionItem } from '@inversiones/shared';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
import { buildMobileCaptureUrl } from '@/lib/mobile-capture-url';
import {
  closePayrollVoucherCaptureSession,
  createPayrollVoucherCaptureSession,
  getPayrollVoucherCaptureStatus,
} from '@/lib/api/payroll-voucher-capture';
import { updateGeminiApiKey } from '@/lib/api/settings';
import { toast } from '@/lib/toast';
import { PayrollDialog } from './payroll-dialogs';

export interface PayrollVoucherQrModalProps {
  open: boolean;
  runId: string;
  runTitle: string;
  isAdmin: boolean;
  onClose: () => void;
  onVouchersUpdated: () => Promise<void> | void;
}

function PayrollVoucherQrModalBody({
  runId,
  isAdmin,
  onClose,
  onVouchersUpdated,
}: Omit<PayrollVoucherQrModalProps, 'open' | 'runTitle'>) {
  const [session, setSession] = useState<PayrollVoucherCaptureSessionItem | null>(null);
  const [captureUrl, setCaptureUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [confirmedCount, setConfirmedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [showKeySetup, setShowKeySetup] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [keyError, setKeyError] = useState('');
  const [closingSession, setClosingSession] = useState(false);
  const [sessionClosed, setSessionClosed] = useState(false);
  const lastCountRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const nextSession = await createPayrollVoucherCaptureSession(runId);
        const nextUrl = await buildMobileCaptureUrl(
          `/captura-voucher-nomina/${nextSession.token}`,
        );
        const QRCode = (await import('qrcode')).default;
        const brandColor =
          typeof window !== 'undefined'
            ? getComputedStyle(document.documentElement).getPropertyValue('--brand-600').trim()
            : '';
        const nextQrDataUrl = await QRCode.toDataURL(nextUrl, {
          margin: 1,
          width: 240,
          ...(brandColor ? { color: { dark: brandColor } } : {}),
        });
        if (cancelled) return;
        lastCountRef.current = nextSession.confirmedCount;
        setSession(nextSession);
        setCaptureUrl(nextUrl);
        setQrDataUrl(nextQrDataUrl);
        setConfirmedCount(nextSession.confirmedCount);
        setError('');
        setLoading(false);
      } catch {
        if (cancelled) return;
        setError('No se pudo generar el código QR. Inténtalo de nuevo.');
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [runId, retryKey]);

  useEffect(() => {
    if (!session || !session.hasGeminiApiKey || sessionClosed) return;
    let cancelled = false;
    let inFlight = false;
    const poll = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const status = await getPayrollVoucherCaptureStatus(session.token);
        if (cancelled) return;
        setConfirmedCount(status.confirmedCount);
        if (status.confirmedCount > lastCountRef.current) {
          lastCountRef.current = status.confirmedCount;
          await onVouchersUpdated();
        }
      } catch {
        // Transient polling failures are retried on the next tick.
      } finally {
        inFlight = false;
      }
    };
    void poll();
    const interval = window.setInterval(() => {
      void poll();
    }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [session, sessionClosed, onVouchersUpdated]);

  async function handleSaveKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingKey) return;
    const cleanKey = keyInput.trim();
    if (!cleanKey) {
      setKeyError('Escribe la clave de Gemini.');
      return;
    }
    setSavingKey(true);
    setKeyError('');
    try {
      const result = await updateGeminiApiKey(cleanKey);
      if (!result.hasGeminiApiKey) {
        setKeyError('La clave no se pudo guardar. Inténtalo de nuevo.');
        return;
      }
      setSession((current) =>
        current ? { ...current, hasGeminiApiKey: true } : current,
      );
      setKeyInput('');
      setShowKeySetup(false);
      toast.success('Clave de Gemini Flash guardada.');
    } catch {
      setKeyError('No se pudo guardar la clave de Gemini. Revisa la clave e inténtalo de nuevo.');
    } finally {
      setSavingKey(false);
    }
  }

  async function handleCopyLink() {
    if (!captureUrl) return;
    try {
      await navigator.clipboard.writeText(captureUrl);
      toast.success('Enlace copiado.');
    } catch {
      toast.error('No se pudo copiar el enlace.');
    }
  }

  async function handleCloseSession() {
    if (!session || closingSession) return;
    setClosingSession(true);
    try {
      await closePayrollVoucherCaptureSession(session.token);
      setSessionClosed(true);
      toast.success('Sesión QR finalizada.');
    } catch {
      toast.error('No se pudo finalizar la sesión QR.');
    } finally {
      setClosingSession(false);
    }
  }

  function handleRetry() {
    setLoading(true);
    setError('');
    setRetryKey((value) => value + 1);
  }

  if (loading) {
    return (
      <div
        aria-label="Generando código QR"
        className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-surface-subtle px-4 py-10 text-center"
        role="status"
      >
        <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
        <p className="text-xs font-semibold text-text-secondary">Generando código QR…</p>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="space-y-4">
        <p
          className="rounded-2xl bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
          role="alert"
        >
          {error || 'No se pudo generar el código QR. Inténtalo de nuevo.'}
        </p>
        <div className="flex justify-end gap-2">
          <button
            className="h-10 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
            onClick={onClose}
            type="button"
          >
            Cerrar
          </button>
          <button
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground transition hover:bg-action-primary-hover"
            onClick={handleRetry}
            type="button"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  const hasGeminiApiKey = session.hasGeminiApiKey;
  const showSetupBox = isAdmin && (!hasGeminiApiKey || showKeySetup);
  const showQrBlock = hasGeminiApiKey && !sessionClosed;
  const hasScans = confirmedCount > 0;

  return (
    <div className="space-y-4">
      {sessionClosed ? (
        <div className="rounded-2xl bg-surface-subtle p-4 text-center">
          <CheckCircle2 className="mx-auto size-7 text-state-success" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-text-primary">Sesión QR finalizada</p>
          <p className="mt-1 text-xs leading-5 text-text-secondary">
            El enlace anterior ya no recibe vouchers. Si necesitas otro código, cierra esta ventana y
            vuelve a abrir «Escanear vouchers».
          </p>
        </div>
      ) : null}

      {!sessionClosed && !hasGeminiApiKey && !isAdmin ? (
        <div className="flex items-start gap-3 rounded-2xl bg-state-warning-bg p-4 text-state-warning">
          <KeyRound className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold leading-relaxed">
            Un administrador debe configurar la clave gratuita de Gemini Flash para activar el
            escaneo de vouchers desde el teléfono.
          </p>
        </div>
      ) : null}

      {showSetupBox ? (
        <form
          className="space-y-3 rounded-2xl border border-primary-border bg-primary-soft/50 p-4"
          onSubmit={(event) => void handleSaveKey(event)}
        >
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-card text-primary shadow-soft">
              <KeyRound className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-text-primary">
                Clave gratuita de Google AI Studio (Gemini Flash)
              </p>
              <p className="mt-1 text-xs leading-5 text-text-secondary">
                Se usa solo para leer el monto y los últimos 4 dígitos de cada voucher. Puedes
                obtenerla gratis en Google AI Studio.
              </p>
            </div>
          </div>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-text-secondary">Clave API de Gemini</span>
            <input
              aria-label="Clave API de Gemini"
              autoComplete="off"
              className={`${polymetInputClass} font-mono`}
              disabled={savingKey}
              onChange={(event) => setKeyInput(event.target.value)}
              placeholder="AIza..."
              type="password"
              value={keyInput}
            />
          </label>
          {keyError ? (
            <p className="text-xs font-semibold text-state-danger" role="alert">
              {keyError}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            {hasGeminiApiKey ? (
              <button
                className="h-9 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle disabled:opacity-60"
                disabled={savingKey}
                onClick={() => {
                  setShowKeySetup(false);
                  setKeyError('');
                }}
                type="button"
              >
                Cancelar
              </button>
            ) : null}
            <button
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-action-primary px-4 text-xs font-bold text-action-foreground transition hover:bg-action-primary-hover disabled:opacity-60"
              disabled={savingKey}
              type="submit"
            >
              {savingKey ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="size-3.5" aria-hidden="true" />
              )}
              Guardar clave
            </button>
          </div>
        </form>
      ) : null}

      {showQrBlock ? (
        <div className="space-y-3">
          <div className="rounded-2xl bg-surface-subtle p-4 text-center">
            <p className="flex items-center justify-center gap-1.5 text-sm font-bold text-text-primary">
              <ScanLine className="size-4 text-primary" aria-hidden="true" />
              Escanea desde el teléfono
            </p>
            <div className="mx-auto mt-3 w-fit rounded-2xl bg-white p-3 shadow-soft">
              {qrDataUrl ? (
                <Image
                  alt="Código QR para escanear vouchers de nómina"
                  className="size-56"
                  height={224}
                  src={qrDataUrl}
                  unoptimized
                  width={224}
                />
              ) : (
                <div className="flex size-56 items-center justify-center text-xs font-medium text-text-muted">
                  Generando QR…
                </div>
              )}
            </div>
            <div className="mt-3 flex justify-center">
              <span className="inline-flex items-center gap-2 rounded-full bg-state-success-bg px-3 py-1 text-xs font-bold text-state-success tabular-nums">
                <span className="relative flex size-2" aria-hidden="true">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-state-success-dot opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full bg-state-success-dot" />
                </span>
                {hasScans
                  ? `${confirmedCount} ${confirmedCount === 1 ? 'voucher recibido' : 'vouchers recibidos'} en esta sesión`
                  : 'Esperando escaneos desde el teléfono…'}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 text-xs font-bold text-text-primary transition hover:bg-surface-subtle"
                onClick={() => void handleCopyLink()}
                type="button"
              >
                <Copy className="size-3.5" aria-hidden="true" />
                Copiar enlace
              </button>
            </div>
            <p className="mt-3 break-all text-xs text-text-subtle">{captureUrl}</p>
            <p className="mt-2 text-xs leading-5 text-text-secondary">
              El monto leído aparecerá automáticamente en la fila del cliente. Desde el teléfono
              puedes escanear vouchers en modo ráfaga o elegir varios de la galería y se llenarán en
              Nómina automáticamente; la tabla se actualiza sola mientras llegan.
            </p>
          </div>
          {isAdmin ? (
            <div className="flex justify-end">
              <button
                className="text-xs font-semibold text-text-secondary transition hover:text-primary"
                onClick={() => {
                  setShowKeySetup((current) => !current);
                  setKeyError('');
                }}
                type="button"
              >
                Configurar clave Gemini
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        {showQrBlock ? (
          <button
            className="h-9 rounded-full px-3 text-xs font-semibold text-text-muted transition hover:bg-state-danger-bg hover:text-state-danger disabled:opacity-60"
            disabled={closingSession}
            onClick={() => void handleCloseSession()}
            type="button"
          >
            {closingSession ? 'Finalizando…' : 'Finalizar sesión QR'}
          </button>
        ) : (
          <span />
        )}
        <div className="flex justify-end gap-2">
          <button
            className="h-10 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground transition hover:bg-action-primary-hover"
            onClick={onClose}
            type="button"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}

export function PayrollVoucherQrModal({
  open,
  runId,
  runTitle,
  isAdmin,
  onClose,
  onVouchersUpdated,
}: PayrollVoucherQrModalProps) {
  return (
    <PayrollDialog
      description={`${runTitle} · Abre la cámara del teléfono y vincula cada voucher con su cliente en la nómina.`}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      open={open}
      title="Escanear vouchers con el teléfono"
    >
      {open ? (
        <PayrollVoucherQrModalBody
          isAdmin={isAdmin}
          key={runId}
          onClose={onClose}
          onVouchersUpdated={onVouchersUpdated}
          runId={runId}
        />
      ) : null}
    </PayrollDialog>
  );
}
