'use client';

import { useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CalendarClock, Trash2, X } from 'lucide-react';
import type { InvestorInvestmentDetail, InvestorInvestmentSummary } from '@inversiones/shared';
import {
  cancelScheduledInvestmentWithdrawal,
  scheduleInvestmentWithdrawal,
} from '@/lib/api/investments';
import { invalidateAfterInvestorMutation } from '@/lib/cache-invalidation';
import { formatInvestmentCode } from '@/lib/codes';
import { formatCurrencyInput, formatDop, parseCurrencyInput } from '@/lib/currency';
import { formatBusinessDateInput } from '@/lib/date-format';
import { polymetInputClass, polymetTextareaClass } from '@/components/ui/polymet-form-primitives';
import { cn } from '@/lib/utils';

export type SchedulableInvestment = Pick<
  InvestorInvestmentSummary,
  | 'id'
  | 'investorId'
  | 'code'
  | 'capital'
  | 'scheduledWithdrawalDate'
  | 'scheduledWithdrawalAmount'
  | 'scheduledWithdrawalNotes'
>;

interface ScheduleWithdrawalModalProps {
  investment: SchedulableInvestment | null;
  investorName?: string;
  onClose: () => void;
  onSaved: (updated: InvestorInvestmentDetail) => void;
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const base = new Date(`${isoDate.slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(base.getTime())) return formatBusinessDateInput();
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

function addMonthsToIsoDate(isoDate: string, months: number): string {
  const base = new Date(`${isoDate.slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(base.getTime())) return formatBusinessDateInput();
  const day = base.getUTCDate();
  base.setUTCDate(1);
  base.setUTCMonth(base.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
  base.setUTCDate(Math.min(day, lastDay));
  return base.toISOString().slice(0, 10);
}

function extractErrorMessage(err: unknown, fallback: string) {
  if (err && typeof err === 'object') {
    const response = (err as { response?: { data?: { message?: string | string[] } } }).response;
    const msg = response?.data?.message;
    if (Array.isArray(msg) && msg.length > 0) return String(msg[0]);
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return fallback;
}

export function ScheduleWithdrawalModal({
  investment,
  investorName,
  onClose,
  onSaved,
}: ScheduleWithdrawalModalProps) {
  if (!investment) return null;
  const formKey = `${investment.id}:${investment.scheduledWithdrawalDate ?? 'new'}:${investment.scheduledWithdrawalAmount ?? investment.capital}`;
  return (
    <ScheduleWithdrawalDialogContent
      key={formKey}
      investment={investment}
      investorName={investorName}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function ScheduleWithdrawalDialogContent({
  investment,
  investorName,
  onClose,
  onSaved,
}: Omit<ScheduleWithdrawalModalProps, 'investment'> & { investment: SchedulableInvestment }) {
  const todayIso = formatBusinessDateInput();
  const [scheduledDate, setScheduledDate] = useState(() =>
    investment.scheduledWithdrawalDate
      ? investment.scheduledWithdrawalDate.slice(0, 10)
      : addMonthsToIsoDate(todayIso, 1),
  );
  const [amount, setAmount] = useState(() => {
    const initialAmount =
      investment.scheduledWithdrawalAmount != null && investment.scheduledWithdrawalAmount > 0
        ? investment.scheduledWithdrawalAmount
        : Number(investment.capital);
    return initialAmount > 0 ? formatCurrencyInput(String(initialAmount)) : '';
  });
  const [notes, setNotes] = useState(() => investment.scheduledWithdrawalNotes ?? '');
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const busy = saving || cancelling;
  const currentCapital = Number(investment.capital ?? 0);
  const parsedAmount = parseCurrencyInput(amount);
  const isFullWithdrawal =
    Number.isFinite(parsedAmount) &&
    Math.round(parsedAmount * 100) === Math.round(currentCapital * 100);
  const hasExisting = Boolean(investment.scheduledWithdrawalDate);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!investment || busy) return;
    if (!scheduledDate) {
      setError('Selecciona la fecha acordada para el retiro.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Ingresa un monto válido mayor que cero.');
      return;
    }
    if (Math.round(parsedAmount * 100) > Math.round(currentCapital * 100)) {
      setError(
        `El monto no puede superar el capital actual (${formatDop(currentCapital, { decimals: 2 })}).`,
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await scheduleInvestmentWithdrawal(investment.id, {
        scheduledDate,
        amount: Math.round(parsedAmount * 100) / 100,
        notes: notes.trim() || undefined,
      });
      invalidateAfterInvestorMutation({
        investorId: investment.investorId,
        investmentId: investment.id,
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err, 'No se pudo guardar el aviso de retiro.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleCancelSchedule() {
    if (!investment || busy) return;
    setCancelling(true);
    setError(null);
    try {
      const updated = await cancelScheduledInvestmentWithdrawal(investment.id);
      invalidateAfterInvestorMutation({
        investorId: investment.investorId,
        investmentId: investment.id,
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err, 'No se pudo quitar el aviso de retiro.'));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <Dialog.Root
      open={Boolean(investment)}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/40 backdrop-blur-xs" />
        <Dialog.Content
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (busy) event.preventDefault();
          }}
          className="fixed left-1/2 top-1/2 z-50 max-h-[92dvh] w-[min(94vw,520px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-border-soft bg-card text-text-primary shadow-modal outline-none"
        >
          <div className="iwm-investor-hero-gradient flex items-start justify-between gap-3 p-5 text-white">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-white/18 text-white">
                <CalendarClock className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <Dialog.Title className="text-base font-extrabold tracking-tight text-white">
                  {hasExisting ? 'Editar retiro programado' : 'Programar retiro de capital'}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 truncate text-xs text-white/80">
                  {investorName ? `${investorName} · ` : ''}Inversión #
                  {formatInvestmentCode(investment?.code)} · Capital{' '}
                  {formatDop(currentCapital, { decimals: 0 })}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close
              disabled={busy}
              aria-label="Cerrar programación de retiro"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-50"
            >
              <X className="size-4" aria-hidden="true" />
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 p-6">
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="schedule-withdrawal-date"
                  className="text-[13px] font-semibold text-text-primary"
                >
                  Fecha acordada de entrega
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setScheduledDate(addDaysToIsoDate(todayIso, 15))}
                    className="rounded-full bg-surface-subtle px-2.5 py-1 text-[11px] font-semibold text-text-secondary transition hover:bg-primary-soft hover:text-primary"
                  >
                    En 15 días
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setScheduledDate(addMonthsToIsoDate(todayIso, 1))}
                    className="rounded-full bg-surface-subtle px-2.5 py-1 text-[11px] font-semibold text-text-secondary transition hover:bg-primary-soft hover:text-primary"
                  >
                    En 1 mes
                  </button>
                </div>
              </div>
              <input
                id="schedule-withdrawal-date"
                type="date"
                required
                disabled={busy}
                value={scheduledDate}
                onChange={(event) => setScheduledDate(event.target.value)}
                className={cn(polymetInputClass, 'tabular-nums')}
              />
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="schedule-withdrawal-amount"
                  className="text-[13px] font-semibold text-text-primary"
                >
                  Monto a devolver (RD$)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy || currentCapital <= 0}
                    onClick={() => setAmount(formatCurrencyInput(String(currentCapital)))}
                    className="rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-bold text-primary transition hover:bg-action-primary-hover hover:text-action-foreground"
                  >
                    Retiro total ({formatDop(currentCapital, { decimals: 0 })})
                  </button>
                  {currentCapital >= 2 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setAmount(formatCurrencyInput(String(Math.round((currentCapital / 2) * 100) / 100)))
                      }
                      className="rounded-full bg-surface-subtle px-2.5 py-1 text-[11px] font-semibold text-text-secondary transition hover:bg-primary-soft hover:text-primary"
                    >
                      50%
                    </button>
                  )}
                </div>
              </div>
              <div className="flex h-11 items-center rounded-xl bg-surface-subtle focus-within:bg-card focus-within:ring-2 focus-within:ring-primary/15">
                <span className="pl-3.5 text-xs font-semibold text-text-muted">RD$</span>
                <input
                  id="schedule-withdrawal-amount"
                  type="text"
                  inputMode="decimal"
                  required
                  disabled={busy}
                  value={amount}
                  onChange={(event) => {
                    setAmount(formatCurrencyInput(event.target.value));
                    setError(null);
                  }}
                  placeholder="0.00"
                  className="h-full min-w-0 flex-1 bg-transparent px-3 text-base font-bold tabular-nums text-text-primary outline-none"
                />
              </div>
              {Number.isFinite(parsedAmount) && parsedAmount > 0 && (
                <p className="mt-1.5 text-xs text-text-muted">
                  {isFullWithdrawal
                    ? 'Retiro total del capital: al entregarlo, la inversión quedará cerrada.'
                    : `Retiro parcial: quedarían ${formatDop(Math.max(0, currentCapital - parsedAmount), { decimals: 2 })} invertidos.`}
                </p>
              )}
            </div>

            <label className="block">
              <span className="mb-1.5 block text-[13px] font-semibold text-text-primary">
                Nota del aviso (opcional)
              </span>
              <textarea
                rows={2}
                maxLength={500}
                disabled={busy}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Ej. Avisó hoy que pasa el 25 en la mañana a retirar en efectivo..."
                className={polymetTextareaClass}
              />
            </label>

            <p className="rounded-2xl bg-amber-400/12 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950 dark:text-amber-200">
              El recordatorio aparecerá de inmediato en notificaciones, Agenda, Inversionistas e
              Inicio. El capital y la Caja solo cambian cuando registres la entrega.
            </p>

            {error && (
              <p role="alert" className="text-xs font-semibold text-state-danger">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {hasExisting && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCancelSchedule()}
                  className="mr-auto inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-state-danger transition hover:bg-state-danger-bg disabled:opacity-50"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  {cancelling ? 'Quitando...' : 'Quitar aviso'}
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="h-10 rounded-full border border-border-soft px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
              >
                <CalendarClock className="size-3.5" aria-hidden="true" />
                {saving ? 'Guardando...' : hasExisting ? 'Actualizar aviso' : 'Guardar aviso'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
