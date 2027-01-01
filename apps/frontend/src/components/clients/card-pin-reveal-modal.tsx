'use client';

import * as Dialog from '@radix-ui/react-dialog';
import axios from 'axios';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ClientCardSummary } from '@inversiones/shared';
import { actionMotionClass } from '@/components/ui/visual-system';
import { revealClientCardPin } from '@/lib/api/clients';
import { toast } from '@/lib/toast';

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
  const [showAccessPin, setShowAccessPin] = useState(false);
  const [error, setError] = useState<RevealErrorInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [revealedPin, setRevealedPin] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [totalSeconds, setTotalSeconds] = useState(15);

  useEffect(() => {
    if (!open || !revealedPin) return;
    const timer = window.setTimeout(() => {
      if (secondsLeft <= 1) {
        setRevealedPin(null);
        setAccessPin('');
        setCopied(false);
        setSecondsLeft(0);
        return;
      }
      setSecondsLeft(secondsLeft - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [open, revealedPin, secondsLeft]);

  function handleClose() {
    setAccessPin('');
    setShowAccessPin(false);
    setError(null);
    setRevealedPin(null);
    setCopied(false);
    setSecondsLeft(0);
    onClose();
  }

  function handleHideNow() {
    setRevealedPin(null);
    setAccessPin('');
    setCopied(false);
    setSecondsLeft(0);
  }

  async function handleCopyPin() {
    if (!revealedPin) return;
    try {
      await navigator.clipboard.writeText(revealedPin);
      setCopied(true);
      toast.success('PIN copiado al portapapeles.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('No se pudo copiar el PIN.');
    }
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
      setShowAccessPin(false);
      setCopied(false);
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
  const revealedDigits = revealedPin ? revealedPin.split('') : [];

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-panel border border-border-soft/70 bg-card p-6 text-text-primary shadow-modal focus:outline-none dark:ring-1 dark:ring-white/5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-border-soft/70 pb-4">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={`flex size-11 shrink-0 items-center justify-center rounded-full ${
                  revealedPin
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                }`}
              >
                {revealedPin ? (
                  <ShieldCheck className="size-5" aria-hidden="true" />
                ) : (
                  <KeyRound className="size-5" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <Dialog.Title className="text-[17px] font-bold tracking-tight text-text-primary">
                  Ver PIN de tarjeta
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 truncate text-xs font-medium text-text-muted">
                  {clientName}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                aria-label="Cerrar"
                className={`flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary ${actionMotionClass}`}
                type="button"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {/* Mini physical bank card visual */}
          <div className="iwm-collection-hero-gradient relative mt-5 overflow-hidden rounded-2xl p-4 text-action-foreground shadow-sm">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-8 -top-10 size-28 rounded-full border-[14px] border-white/12"
            />
            <div className="relative flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/18 text-white">
                  <CreditCard className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white">{card.bank}</p>
                  <p className="truncate text-[11px] font-medium text-white/80">
                    {card.label?.trim() || (card.inCustody ? 'En custodia' : 'Tarjeta registrada')}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <span className="block font-mono text-[15px] font-extrabold tracking-[0.16em] text-white tabular-nums">
                  •••• {card.last4}
                </span>
                <span className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] font-semibold text-white/80">
                  <Lock className="size-2.5" aria-hidden="true" />
                  Bóveda cifrada
                </span>
              </div>
            </div>
          </div>

          {revealedPin ? (
            <div className="mt-5 space-y-5">
              <div className="rounded-2xl border border-primary-border/80 bg-primary-soft/60 p-5 text-center dark:bg-primary-soft/30">
                <p className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  PIN desbloqueado
                </p>
                <div
                  aria-live="polite"
                  aria-label={`PIN: ${revealedPin}`}
                  className="mt-3.5 flex items-center justify-center gap-2.5"
                >
                  {revealedDigits.map((digit, index) => (
                    <span
                      key={`${index}-${digit}`}
                      className="flex size-12 items-center justify-center rounded-2xl border border-primary-border bg-card font-mono text-2xl font-extrabold text-text-primary shadow-soft tabular-nums"
                    >
                      {digit}
                    </span>
                  ))}
                </div>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-card">
                  <div
                    className="h-full rounded-full bg-action-primary transition-[width] duration-1000 ease-linear"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <p
                  className="mt-2.5 text-xs font-semibold text-primary tabular-nums"
                  role="status"
                >
                  Se ocultará automáticamente en {secondsLeft}s
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border-soft/70 pt-4">
                <button
                  className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-primary-soft px-4 text-xs font-bold text-primary hover:bg-primary-border ${actionMotionClass}`}
                  onClick={() => void handleCopyPin()}
                  type="button"
                >
                  {copied ? (
                    <Check className="size-4" aria-hidden="true" />
                  ) : (
                    <Copy className="size-4" aria-hidden="true" />
                  )}
                  {copied ? 'Copiado' : 'Copiar PIN'}
                </button>
                <button
                  className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-border-soft bg-card px-4 text-xs font-semibold text-text-secondary hover:bg-surface-subtle hover:text-text-primary ${actionMotionClass}`}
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
              <div className="space-y-2">
                <label
                  htmlFor="staff-vault-pin"
                  className="block text-xs font-semibold text-text-secondary"
                >
                  PIN de acceso del personal
                </label>
                <div className="relative">
                  <input
                    id="staff-vault-pin"
                    aria-label="PIN de acceso del personal"
                    autoComplete="off"
                    autoFocus
                    className="h-13 w-full rounded-2xl border border-border-soft bg-surface-subtle pl-11 pr-11 text-center font-mono text-xl font-extrabold tracking-[0.42em] text-text-primary outline-none transition placeholder:font-normal placeholder:tracking-[0.35em] placeholder:text-text-muted/70 focus:border-primary/50 focus:bg-card focus:ring-4 focus:ring-primary/15 tabular-nums"
                    inputMode="numeric"
                    maxLength={8}
                    onChange={(event) =>
                      setAccessPin(event.target.value.replace(/\D/g, '').slice(0, 8))
                    }
                    pattern="[0-9]*"
                    placeholder="••••"
                    type={showAccessPin ? 'text' : 'password'}
                    value={accessPin}
                  />
                  <button
                    type="button"
                    aria-label={showAccessPin ? 'Ocultar código' : 'Mostrar código'}
                    onClick={() => setShowAccessPin((value) => !value)}
                    className="absolute right-2.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-text-muted transition hover:bg-surface-muted-ui hover:text-text-primary"
                  >
                    {showAccessPin ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <p className="text-center text-[11px] font-medium text-text-muted">
                  Código de 4 a 8 dígitos asignado al personal autorizado · consulta auditada.
                </p>
              </div>

              {error ? (
                <div
                  className="rounded-2xl border border-state-danger/25 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
                  role="alert"
                >
                  <p>{error.message}</p>
                  {error.showSettingsLink ? (
                    <Link
                      className="mt-1.5 inline-block font-bold underline underline-offset-2 hover:text-primary"
                      href="/configuracion"
                      onClick={handleClose}
                    >
                      Ir a Configuración →
                    </Link>
                  ) : null}
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2.5 border-t border-border-soft/70 pt-4">
                <button
                  className={`h-11 rounded-full border border-border-soft bg-card px-5 text-xs font-semibold text-text-secondary hover:bg-surface-subtle hover:text-text-primary disabled:opacity-50 ${actionMotionClass}`}
                  disabled={loading}
                  onClick={handleClose}
                  type="button"
                >
                  Cancelar
                </button>
                <button
                  className={`inline-flex h-11 items-center justify-center gap-2 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground shadow-action hover:bg-action-primary-hover disabled:opacity-60 ${actionMotionClass}`}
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
