'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { createCollectionInteraction } from '@/lib/api/collection-interactions';
import type { CollectionCenterQueueItem } from '@/lib/api/dashboard';
import { cn } from '@/lib/utils';

const TZ = 'America/Santo_Domingo';

function addDays(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function buildQuickDates() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const daysUntilMonday = (8 - weekday) % 7 || 7;
  return {
    tomorrow: addDays(today, 1),
    inThreeDays: addDays(today, 3),
    nextMonday: addDays(today, daysUntilMonday),
  };
}

const fieldClass =
  'mt-1.5 h-11 w-full rounded-xl border border-border-strong-ui bg-card px-3 text-sm text-text-primary outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary-border';

export function PromiseDialog({
  item,
  onClose,
  onSaved,
}: {
  item: CollectionCenterQueueItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const quickDates = buildQuickDates();
  const [date, setDate] = useState(() => buildQuickDates().tomorrow);
  const [amount, setAmount] = useState(() => String(Math.max(0, Math.round(item.amount))));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, saving]);

  const datePills: Array<{ label: string; value: string }> = [
    { label: 'Mañana', value: quickDates.tomorrow },
    { label: 'En 3 días', value: quickDates.inThreeDays },
    { label: 'Próximo lunes', value: quickDates.nextMonday },
  ];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    const numericAmount = Number(amount);
    if (!date) {
      setError('Selecciona la fecha de pago.');
      return;
    }
    if (!amount.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Ingresa un monto prometido mayor a 0.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await createCollectionInteraction({
        clientId: item.clientId,
        loanId: item.loanId,
        channel: 'WHATSAPP',
        result: 'PAYMENT_PROMISE',
        notes: note.trim() || 'Promesa de pago registrada desde Centro de cobranza',
        promiseAmount: numericAmount,
        promiseDate: date,
        nextFollowUpDate: date,
      });
      setSaving(false);
      onSaved();
      onClose();
    } catch {
      setSaving(false);
      setError('No se pudo registrar la promesa de pago. Inténtalo de nuevo.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 backdrop-blur-xs sm:items-center"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="promise-dialog-title"
        className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[1.5rem] border border-border-soft bg-card p-6 text-text-primary shadow-modal dark:ring-1 dark:ring-white/5"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="promise-dialog-title" className="text-lg font-extrabold tracking-tight">
              Registrar promesa de pago
            </h2>
            <p className="mt-1 text-xs leading-5 text-text-secondary">
              <span className="font-semibold text-text-primary">{item.clientName}</span> · Préstamo #
              {item.loanNumber} · se agenda en la cola y crea recordatorio.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            disabled={saving}
            onClick={onClose}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:text-text-primary disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form className="mt-5 space-y-4" onSubmit={submit}>
          <div>
            <p className="text-xs font-semibold text-text-secondary">¿Cuándo paga?</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {datePills.map((pill) => {
                const active = date === pill.value;
                return (
                  <button
                    key={pill.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setDate(pill.value);
                      setError('');
                    }}
                    className={cn(
                      'h-9 rounded-full px-3.5 text-xs font-bold transition',
                      active
                        ? 'bg-action-primary text-action-foreground shadow-action'
                        : 'bg-surface-subtle text-text-secondary hover:text-text-primary',
                    )}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
            <input
              type="date"
              required
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setError('');
              }}
              className={cn(fieldClass, 'tabular-nums')}
              aria-label="Fecha de pago"
            />
          </div>

          <label className="block text-xs font-semibold text-text-secondary">
            Monto prometido (RD$)
            <input
              className={cn(fieldClass, 'text-lg font-bold tabular-nums')}
              inputMode="decimal"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value.replace(/[^\d.]/g, ''));
                setError('');
              }}
              placeholder="0"
            />
          </label>

          <label className="block text-xs font-semibold text-text-secondary">
            Nota
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ej.: paga cuando le depositen la quincena"
              className="mt-1.5 min-h-20 w-full resize-none rounded-xl border border-border-strong-ui bg-card px-3 py-2.5 text-sm text-text-primary outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary-border"
            />
          </label>

          {error ? (
            <p
              role="alert"
              className="rounded-xl bg-state-danger-bg px-3 py-2 text-xs font-semibold text-state-danger"
            >
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="h-11 rounded-full border border-border-strong-ui px-5 text-sm font-semibold text-text-secondary transition hover:bg-surface-subtle disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-11 rounded-full bg-action-primary px-5 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-60"
            >
              {saving ? 'Guardando...' : 'Guardar promesa'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
