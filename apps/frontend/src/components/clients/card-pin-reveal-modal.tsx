'use client';

import * as Dialog from '@radix-ui/react-dialog';
import axios from 'axios';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { EyeOff, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import type { ClientCardSummary } from '@inversiones/shared';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
import { revealClientCardPin } from '@/lib/api/clients';

interface CardPinRevealModalProps {
  open: boolean;
  clientId: number;
  clientName: string;
  card: ClientCardSummary | null;
  onClose: () => void;
}

interface RevealErrorInfo {
  message: string;
  showSettingsLink: boolean;
}

function extractApiMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: unknown; error?: unknown } | undefined;
    const raw = data?.message ?? data?.error;
    if (typeof raw === 'string') return raw;
    if (Array.isArray(raw)) {
      return raw.filter((item): item is string => typeof item === 'string').join(' ');
    }
  }
  if (error instanceof Error) return error.message;
  return '';
}

function describeRevealError(error: unknown): RevealErrorInfo {
  const raw = extractApiMessage(error).trim();
  const normalized = raw.toLowerCase();
  const mentionsSettings = /configuraci[oó]n|configur/.test(normalized);

  if (mentionsSettings) {
    const spanishMessage = /configuraci[oó]n/i.test(raw)
      ? raw
      : 'La bóveda de PIN aún no está configurada. Configúrala en Configuración.';
    return { message: spanishMessage, showSettingsLink: true };
  }

  if (/pin|clave|c[oó]digo|access|incorrect|inv[aá]lid|no coincide|err[oó]neo/.test(normalized)) {
    return {
      message: 'PIN de acceso incorrecto. Verifica el código del personal e inténtalo de nuevo.',
      showSettingsLink: false,
    };
  }

  return {
    message: 'No pudimos desbloquear el PIN de la tarjeta. Inténtalo de nuevo.',
    showSettingsLink: false,
  };
}

export function CardPinRevealModal(props: CardPinRevealModalProps) {
  if (!props.open || !props.card) return null;
  return <CardPinRevealDialog key={props.card.id} {...props} card={props.card} />;
}

function CardPinRevealDialog({
  open,
  clientId,
  clientName,
  card,
  onClose,
}: CardPinRevealModalProps & { card: ClientCardSummary }) {
  const [accessPin, setAccessPin] = useState('');
  const [error, setError] = useState<RevealErrorInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [revealedPin, setRevealedPin] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [totalSeconds, setTotalSeconds] = useState(15);

  useEffect(() => {
    if (!open || !revealedPin) return;
    const timer = window.setTimeout(() => {
      if (secondsLeft <= 1) {
        setRevealedPin(null);
        setAccessPin('');
        setSecondsLeft(0);
        return;
      }
      setSecondsLeft(secondsLeft - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [open, revealedPin, secondsLeft]);

  function handleClose() {
    setAccessPin('');
    setError(null);
    setRevealedPin(null);
    setSecondsLeft(0);
    onClose();
  }

  function handleHideNow() {
    setRevealedPin(null);
    setAccessPin('');
    setSecondsLeft(0);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || accessPin.length < 4) return;
    setLoading(true);
    setError(null);
    try {
      const response = await revealClientCardPin(clientId, card.id, accessPin);
      const duration =
        Number.isFinite(response.expiresInSeconds) && response.expiresInSeconds > 0
          ? Math.ceil(response.expiresInSeconds)
          : 15;
      setTotalSeconds(duration);
      setSecondsLeft(duration);
      setRevealedPin(response.pin);
      setAccessPin('');
    } catch (caught) {
      setError(describeRevealError(caught));
    } finally {
      setLoading(false);
    }
  }

  const progressPct =
    totalSeconds > 0
      ? Math.max(0, Math.min(100, Math.round((secondsLeft / totalSeconds) * 100)))
      : 0;
  const cardLabel = `${card.bank} · •••• ${card.last4}`;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-panel border border-border-soft bg-card p-6 text-text-primary shadow-modal focus:outline-none dark:ring-1 dark:ring-white/5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <KeyRound className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <Dialog.Title className="text-lg font-bold tracking-tight text-text-primary">
                  Ver PIN de tarjeta
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-text-secondary">
                  {clientName}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                aria-label="Cerrar"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:text-text-primary"
                type="button"
              >
                <X className="size-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="mt-5 rounded-2xl border border-border-soft bg-surface-subtle/60 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-text-primary tabular-nums">
                {cardLabel}
              </span>
              {card.storageLocation ? (
                <span className="rounded-full bg-state-info-bg px-2 py-0.5 text-[10px] font-semibold text-state-info">
                  {card.storageLocation}
                </span>
              ) : null}
            </div>
            {card.label ? (
              <p className="mt-1 text-[11px] font-medium text-text-muted">{card.label}</p>
            ) : null}
          </div>

          {revealedPin ? (
            <div className="mt-5 space-y-4">
              <div className="rounded-2xl border border-primary-border bg-primary-soft p-5 text-center">
                <p className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  PIN de la tarjeta
                </p>
                <p
                  aria-live="polite"
                  className="mt-3 font-mono text-3xl font-bold tracking-[0.35em] text-text-primary tabular-nums"
                >
                  {revealedPin}
                </p>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-card">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-1000 ease-linear"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <p
                  className="mt-2 text-xs font-semibold text-primary tabular-nums"
                  role="status"
                >
                  Se ocultará automáticamente en {secondsLeft}s
                </p>
              </div>
              <div className="flex justify-end">
                <button
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
                  onClick={handleHideNow}
                  type="button"
                >
                  <EyeOff className="size-4" aria-hidden="true" />
                  Ocultar ahora
                </button>
              </div>
            </div>
          ) : (
            <form className="mt-5 space-y-4" onSubmit={(event) => void handleSubmit(event)}>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-text-secondary">
                  PIN de acceso del personal
                </span>
                <input
                  aria-label="PIN de acceso del personal"
                  autoComplete="off"
                  autoFocus
                  className={`${polymetInputClass} font-mono tracking-[0.3em] tabular-nums`}
                  inputMode="numeric"
                  maxLength={8}
                  onChange={(event) =>
                    setAccessPin(event.target.value.replace(/\D/g, '').slice(0, 8))
                  }
                  pattern="[0-9]*"
                  placeholder="••••"
                  type="password"
                  value={accessPin}
                />
                <span className="block text-[11px] text-text-muted">
                  Código de 4 a 8 dígitos asignado al personal autorizado.
                </span>
              </label>

              {error ? (
                <div
                  className="rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger"
                  role="alert"
                >
                  <p>{error.message}</p>
                  {error.showSettingsLink ? (
                    <Link
                      className="mt-1 inline-block font-bold underline underline-offset-2 hover:text-primary"
                      href="/configuracion"
                      onClick={handleClose}
                    >
                      Ir a Configuración →
                    </Link>
                  ) : null}
                </div>
              ) : null}

              <div className="flex justify-end gap-2">
                <button
                  className="h-10 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
                  disabled={loading}
                  onClick={handleClose}
                  type="button"
                >
                  Cancelar
                </button>
                <button
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:opacity-60"
                  disabled={loading || accessPin.length < 4}
                  type="submit"
                >
                  {loading ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <KeyRound className="size-4" aria-hidden="true" />
                  )}
                  Desbloquear PIN
                </button>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
