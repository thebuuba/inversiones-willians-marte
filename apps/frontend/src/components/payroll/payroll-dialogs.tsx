'use client';

import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  Check,
  CheckCircle2,
  CreditCard,
  HandCoins,
  Loader2,
  Plus,
  Printer,
  Search,
  UserMinus,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type {
  ClientCardSummary,
  PayrollEntryItem,
  PayrollQueueClient,
  PayrollRunSummary,
} from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { TableRowSkeleton } from '@/components/ui/polymet-skeleton';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
import {
  invalidateAfterClientMutation,
  invalidateAfterPayrollMutation,
} from '@/lib/cache-invalidation';
import {
  addClientCard,
  getClients,
  updateClient,
  type ClientListItem,
} from '@/lib/api/clients';
import { createManualCashMovement as createCashMovement } from '@/lib/api/cash';
import type { PortfolioItem } from '@/lib/api/portfolios';
import {
  createPayrollEntry,
  createPayrollRun,
  deliverPayrollChange,
} from '@/lib/api/payroll';
import { formatCurrencyInput, formatDop, parseCurrencyInput } from '@/lib/currency';
import {
  buildPayrollHandoverPrintHtml,
  computeWithdrawalPreview,
  formatCardLabel,
  PAYROLL_BANKS,
} from './payroll.helpers';
import {
  clientFullName,
  openPrintWindow,
  suggestedRunTitle,
  todayIso,
} from './payroll-shared';

export function PayrollDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  size = 'default',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
  size?: 'default' | 'wide';
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-[1px]" />
        <Dialog.Content
          className={`fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-panel border border-border-soft bg-card p-6 text-text-primary shadow-modal focus:outline-none dark:ring-1 dark:ring-white/5 ${
            size === 'wide' ? 'max-w-3xl' : 'max-w-xl'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-bold tracking-tight text-text-primary">
                {title}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-text-secondary">
                {description}
              </Dialog.Description>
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
          <div className="mt-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function NewRunDialog({
  portfolios,
  onClose,
  onCreated,
}: {
  portfolios: PortfolioItem[];
  onClose: () => void;
  onCreated: (run: PayrollRunSummary) => void | Promise<void>;
}) {
  const [title, setTitle] = useState(() => suggestedRunTitle(25));
  const [portfolioId, setPortfolioId] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) {
      setError('Escribe un título para la jornada.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const run = await createPayrollRun({
        title: title.trim(),
        cutDay: 25,
        portfolioId: portfolioId || null,
        notes: notes.trim() || undefined,
      });
      await onCreated(run);
    } catch {
      setError('No se pudo crear la jornada. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <PayrollDialog
      description="Abre el listado alfabético del día 25 para registrar retiros, pagos y sobrantes."
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
      title="Nueva jornada del 25"
    >
      <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-text-secondary">Título</span>
          <input
            className={polymetInputClass}
            maxLength={80}
            onChange={(event) => setTitle(event.target.value)}
            value={title}
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-text-secondary">Cartera (opcional)</span>
          <select
            className={polymetInputClass}
            onChange={(event) => setPortfolioId(event.target.value)}
            value={portfolioId}
          >
            <option value="">Todos los clientes del día 25</option>
            {portfolios.map((portfolio) => (
              <option key={portfolio.id} value={portfolio.id}>
                {portfolio.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-text-secondary">Notas (opcional)</span>
          <textarea
            className="min-h-20 w-full resize-y rounded-xl border border-transparent bg-surface-subtle px-3.5 py-3 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15"
            maxLength={240}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Ej. Nómina del 25 · Banco de Reservas y BHD"
            value={notes}
          />
        </label>

        {error ? (
          <p className="text-xs font-semibold text-state-danger" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 pt-1">
          <button
            className="h-10 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            Cancelar
          </button>
          <button
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse transition hover:bg-primary-hover disabled:opacity-60"
            disabled={saving}
            type="submit"
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            Crear jornada
          </button>
        </div>
      </form>
    </PayrollDialog>
  );
}

export function AddCardDialog({
  client,
  onClose,
  onCreated,
}: {
  client: PayrollQueueClient;
  onClose: () => void;
  onCreated: () => void | Promise<void>;
}) {
  const [bank, setBank] = useState<string>(PAYROLL_BANKS[0]);
  const [last4, setLast4] = useState('');
  const [pin, setPin] = useState('');
  const [inCustody, setInCustody] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanPin = pin.replace(/\D/g, '');
    if (last4.length !== 4) {
      setError('Escribe los últimos 4 dígitos de la tarjeta.');
      return;
    }
    if (cleanPin && (cleanPin.length < 4 || cleanPin.length > 6)) {
      setError('El PIN de la tarjeta debe tener entre 4 y 6 dígitos.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await addClientCard(client.clientId, {
        bank,
        last4,
        inCustody,
        pin: cleanPin || undefined,
      });
      invalidateAfterPayrollMutation();
      await onCreated();
      onClose();
    } catch {
      setError('No se pudo agregar la tarjeta. Revisa los datos e inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <PayrollDialog
      description={`${clientFullName(client)} · solo los últimos 4 dígitos del recibo.`}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
      title="Agregar tarjeta de cobro"
    >
      <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
        <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-text-secondary">Banco</span>
            <select
              className={polymetInputClass}
              onChange={(event) => setBank(event.target.value)}
              value={bank}
            >
              {PAYROLL_BANKS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-text-secondary">Últimos 4</span>
            <input
              aria-label="Últimos 4 dígitos de la tarjeta"
              autoComplete="off"
              className={`${polymetInputClass} font-mono tracking-[0.2em]`}
              inputMode="numeric"
              maxLength={4}
              onChange={(event) => setLast4(event.target.value.replace(/\D/g, '').slice(0, 4))}
              pattern="[0-9]*"
              placeholder="4821"
              value={last4}
            />
          </label>
        </div>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-text-secondary">
            PIN de la tarjeta (4 a 6 dígitos)
          </span>
          <input
            aria-label="PIN de la tarjeta"
            autoComplete="new-password"
            className={`${polymetInputClass} font-mono tracking-[0.3em] tabular-nums`}
            inputMode="numeric"
            maxLength={6}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
            pattern="[0-9]*"
            placeholder="••••"
            type="password"
            value={pin}
          />
        </label>
        <label className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
          <input
            checked={inCustody}
            className="size-4 rounded border-border-soft accent-primary"
            onChange={(event) => setInCustody(event.target.checked)}
            type="checkbox"
          />
          En custodia
        </label>
        <p className="text-xs text-text-muted">
          Solo se guardan los últimos 4 dígitos. No se solicita el número de la tarjeta. El PIN se
          guarda cifrado y solo puede verse con el PIN especial del personal.
        </p>
        {error ? (
          <p className="text-xs font-semibold text-state-danger" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button
            className="h-10 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            Cancelar
          </button>
          <button
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse transition hover:bg-primary-hover disabled:opacity-60"
            disabled={saving || last4.length !== 4}
            type="submit"
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            Guardar tarjeta
          </button>
        </div>
      </form>
    </PayrollDialog>
  );
}

export function EntryDialog({
  client,
  runId,
  onClose,
  onRefresh,
  onDeliverNow,
}: {
  client: PayrollQueueClient;
  runId: string;
  onClose: () => void;
  onRefresh: () => void | Promise<void>;
  onDeliverNow: (entry: PayrollEntryItem) => void;
}) {
  const initialCards = client.cards.filter((card) => card.active !== false);
  const defaultWithdrawn =
    client.remainingToCollect > 0 ? client.remainingToCollect : client.expectedTotal;
  const [cards, setCards] = useState<ClientCardSummary[]>(initialCards);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(
    client.voucherDraft?.cardId ?? initialCards[0]?.id ?? null,
  );
  const [withdrawn, setWithdrawn] = useState(() =>
    client.voucherDraft
      ? formatCurrencyInput(String(client.voucherDraft.amount))
      : defaultWithdrawn > 0
        ? formatCurrencyInput(String(defaultWithdrawn))
        : '',
  );
  const [withdrawnDate, setWithdrawnDate] = useState(todayIso());
  const [loanStates, setLoanStates] = useState<Record<string, { checked: boolean; amount: string }>>(
    () => {
      const next: Record<string, { checked: boolean; amount: string }> = {};
      for (const loan of client.activeLoans) {
        const suggested =
          Number(loan.nextInstallmentAmount) > 0
            ? Number(loan.nextInstallmentAmount)
            : Number(loan.balance);
        next[loan.id] = {
          checked: !loan.coveredInRun && loan.balance > 0,
          amount: suggested > 0 ? formatCurrencyInput(suggested.toFixed(2)) : '',
        };
      }
      return next;
    },
  );
  const [showQuickCard, setShowQuickCard] = useState(initialCards.length === 0);
  const [newBank, setNewBank] = useState<string>(PAYROLL_BANKS[0]);
  const [newLast4, setNewLast4] = useState('');
  const [addingCard, setAddingCard] = useState(false);
  const [cardError, setCardError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<PayrollEntryItem | null>(null);

  const loanAmounts = Object.fromEntries(
    Object.entries(loanStates).map(([loanId, state]) => [
      loanId,
      state.checked ? parseCurrencyInput(state.amount) : 0,
    ]),
  );
  const preview = computeWithdrawalPreview(parseCurrencyInput(withdrawn), loanAmounts);
  const canSubmit = preview.withdrawn > 0 && !preview.exceedsWithdrawn && !saving;

  function setLoanChecked(loanId: string, checked: boolean) {
    setLoanStates((current) => ({
      ...current,
      [loanId]: { ...current[loanId], checked },
    }));
  }

  function setLoanAmount(loanId: string, amount: string) {
    setLoanStates((current) => ({
      ...current,
      [loanId]: { ...current[loanId], amount: formatCurrencyInput(amount) },
    }));
  }

  async function handleQuickAddCard() {
    if (newLast4.length !== 4) {
      setCardError('Escribe los últimos 4 dígitos.');
      return;
    }
    setAddingCard(true);
    setCardError('');
    try {
      const card = await addClientCard(client.clientId, {
        bank: newBank,
        last4: newLast4,
        inCustody: true,
      });
      setCards((current) => [...current, card]);
      setSelectedCardId(card.id);
      setNewLast4('');
      setShowQuickCard(false);
      invalidateAfterPayrollMutation();
    } catch {
      setCardError('No se pudo agregar la tarjeta.');
    } finally {
      setAddingCard(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setError('');
    try {
      const entry = await createPayrollEntry(runId, {
        clientId: client.clientId,
        cardId: selectedCardId,
        withdrawnAmount: preview.withdrawn,
        withdrawnDate,
        loans: Object.entries(loanStates)
          .filter(([, state]) => state.checked)
          .map(([loanId, state]) => ({
            loanId,
            amount: parseCurrencyInput(state.amount),
          }))
          .filter((loan) => loan.amount > 0),
      });
      setCreated(entry);
      invalidateAfterPayrollMutation();
      await onRefresh();
    } catch {
      setError('No se pudo registrar el retiro. Revisa los montos e inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  if (created) {
    return (
      <PayrollDialog
        description={`${clientFullName(client)} · ${formatCardLabel(
          created.bankSnapshot,
          created.cardLast4Snapshot,
        )}`}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        open
        title="Retiro registrado"
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-surface-subtle p-4 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-text-secondary">Retirado del cajero</span>
              <ScaledMoney
                className="font-bold text-text-primary"
                decimals={2}
                value={created.withdrawnAmount}
              />
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="text-text-secondary">Aplicado a préstamos</span>
              <ScaledMoney
                className="font-bold text-text-primary"
                decimals={2}
                value={created.appliedTotal}
              />
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 border-t border-border-soft pt-2">
              <span className="font-semibold text-text-primary">Sobrante a entregar</span>
              <ScaledMoney
                className="text-base font-extrabold text-amber-700 dark:text-amber-300"
                decimals={2}
                value={created.changeAmount}
              />
            </div>
          </div>

          {created.changeAmount > 0 ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                className="h-10 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
                onClick={onClose}
                type="button"
              >
                Dejar pendiente
              </button>
              <button
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse transition hover:bg-primary-hover"
                onClick={() => onDeliverNow(created)}
                type="button"
              >
                <HandCoins className="size-4" />
                Entregar ahora
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-state-success">
                <CheckCircle2 className="size-4" /> Retiro aplicado en su totalidad.
              </p>
              <button
                className="h-10 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse transition hover:bg-primary-hover"
                onClick={onClose}
                type="button"
              >
                Cerrar
              </button>
            </div>
          )}
        </div>
      </PayrollDialog>
    );
  }

  return (
    <PayrollDialog
      description={`${clientFullName(client)} · registra el retiro y distribúyelo entre sus préstamos.`}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
      size="wide"
      title="Registrar retiro de cajero"
    >
      <form className="space-y-5" onSubmit={(event) => void handleSubmit(event)}>
        <section className="space-y-2">
          <p className="text-xs font-semibold text-text-secondary">Tarjeta de cobro</p>
          <div className="flex flex-wrap gap-2">
            {cards.map((card) => {
              const selected = selectedCardId === card.id;
              return (
                <button
                  aria-pressed={selected}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                    selected
                      ? 'border-primary bg-primary text-text-inverse'
                      : 'border-border-soft bg-surface-subtle text-text-secondary hover:text-text-primary'
                  }`}
                  key={card.id}
                  onClick={() => setSelectedCardId(card.id)}
                  type="button"
                >
                  <CreditCard className="size-3.5" />
                  {formatCardLabel(card.bank, card.last4)}
                  {card.inCustody ? <span className="opacity-75">· En custodia</span> : null}
                </button>
              );
            })}
            <button
              className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-primary-border bg-primary-soft/40 px-3.5 py-2 text-xs font-semibold text-primary transition hover:bg-primary-soft"
              onClick={() => setShowQuickCard((current) => !current)}
              type="button"
            >
              <Plus className="size-3.5" />
              Agregar últimos 4
            </button>
          </div>
          {showQuickCard ? (
            <div className="grid gap-2 rounded-2xl border border-border-soft bg-surface-subtle/50 p-3 sm:grid-cols-[1fr_110px_auto]">
              <select
                aria-label="Banco de la nueva tarjeta"
                className="h-10 rounded-xl border border-border-soft bg-card px-3 text-sm text-text-primary outline-none"
                onChange={(event) => setNewBank(event.target.value)}
                value={newBank}
              >
                {PAYROLL_BANKS.map((bank) => (
                  <option key={bank} value={bank}>
                    {bank}
                  </option>
                ))}
              </select>
              <input
                aria-label="Últimos 4 dígitos de la nueva tarjeta"
                autoComplete="off"
                className="h-10 rounded-xl border border-border-soft bg-card px-3 font-mono text-sm font-bold tracking-[0.2em] text-text-primary outline-none placeholder:text-text-muted"
                inputMode="numeric"
                maxLength={4}
                onChange={(event) => setNewLast4(event.target.value.replace(/\D/g, '').slice(0, 4))}
                pattern="[0-9]*"
                placeholder="4821"
                value={newLast4}
              />
              <button
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-text-inverse transition hover:bg-primary-hover disabled:opacity-60"
                disabled={addingCard || newLast4.length !== 4}
                onClick={() => void handleQuickAddCard()}
                type="button"
              >
                {addingCard ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                Guardar
              </button>
              {cardError ? (
                <p className="text-xs font-semibold text-state-danger sm:col-span-3" role="alert">
                  {cardError}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-text-secondary">
              Monto retirado del cajero (RD$)
            </span>
            <input
              className={`${polymetInputClass} tabular-nums`}
              inputMode="decimal"
              onChange={(event) => setWithdrawn(formatCurrencyInput(event.target.value))}
              placeholder="0.00"
              value={withdrawn}
            />
          </label>
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-text-secondary">
              Fecha del retiro
            </span>
            <DatePickerInput
              className={polymetInputClass}
              onChange={setWithdrawnDate}
              value={withdrawnDate}
            />
          </div>
        </div>

        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-text-secondary">Préstamos activos a cobrar</p>
            <span className="text-xs font-medium text-text-muted">
              {client.activeLoans.length} préstamo{client.activeLoans.length === 1 ? '' : 's'}
            </span>
          </div>
          {client.activeLoans.length === 0 ? (
            <p className="rounded-2xl bg-surface-subtle p-3 text-xs text-text-muted">
              Este cliente no tiene préstamos activos. El retiro quedará como sobrante.
            </p>
          ) : (
            <div className="divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft">
              {client.activeLoans.map((loan) => {
                const state = loanStates[loan.id] ?? { checked: false, amount: '' };
                return (
                  <div
                    className="flex flex-wrap items-center gap-3 bg-card px-3 py-2.5"
                    key={loan.id}
                  >
                    <label className="flex min-w-0 flex-1 items-center gap-2.5">
                      <input
                        checked={state.checked}
                        className="size-4 shrink-0 rounded border-border-soft accent-primary"
                        disabled={loan.balance <= 0}
                        onChange={(event) => setLoanChecked(loan.id, event.target.checked)}
                        type="checkbox"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-text-primary">
                          #{loan.loanNumber}
                        </span>
                        <span className="block text-xs text-text-muted tabular-nums">
                          Saldo <ScaledMoney decimals={0} value={Number(loan.balance)} />
                        </span>
                        {loan.coveredInRun ? (
                          <span className="mt-1 inline-flex rounded-full bg-state-success-bg px-2 py-0.5 text-xs font-semibold text-state-success">
                            Ya pagado en esta jornada
                          </span>
                        ) : null}
                      </span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-text-muted">RD$</span>
                      <input
                        aria-label={`Monto a cobrar del préstamo #${loan.loanNumber}`}
                        className="h-9 w-28 rounded-xl border border-border-soft bg-surface-subtle px-2.5 text-right text-xs font-bold text-text-primary tabular-nums outline-none disabled:opacity-50"
                        disabled={!state.checked}
                        inputMode="decimal"
                        onChange={(event) => setLoanAmount(loan.id, event.target.value)}
                        value={state.amount}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="rounded-2xl bg-surface-subtle p-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs font-semibold text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              Retirado
              <ScaledMoney className="text-sm text-text-primary" decimals={2} value={preview.withdrawn} />
            </span>
            <span aria-hidden="true" className="text-text-muted">
              −
            </span>
            <span className="inline-flex items-center gap-1.5">
              Cobrado
              <ScaledMoney className="text-sm text-text-primary" decimals={2} value={preview.appliedTotal} />
            </span>
            <span aria-hidden="true" className="text-text-muted">
              =
            </span>
            <span className="inline-flex items-center gap-1.5">
              Sobrante a entregar
              <ScaledMoney
                className={`text-sm font-extrabold ${
                  preview.exceedsWithdrawn
                    ? 'text-state-danger'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
                decimals={2}
                value={preview.changeAmount}
              />
            </span>
          </div>
          {preview.exceedsWithdrawn ? (
            <p className="mt-2 text-xs font-semibold text-state-danger" role="alert">
              Lo cobrado supera el monto retirado. Ajusta los préstamos antes de continuar.
            </p>
          ) : null}
        </div>

        {error ? (
          <p className="text-xs font-semibold text-state-danger" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <button
            className="h-10 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            Cancelar
          </button>
          <button
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse transition hover:bg-primary-hover disabled:opacity-60"
            disabled={!canSubmit}
            type="submit"
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Banknote className="size-4" />}
            Registrar retiro y cobrar
          </button>
        </div>
      </form>
    </PayrollDialog>
  );
}

export function DeliverChangeDialog({
  entry,
  onClose,
  onDelivered,
}: {
  entry: PayrollEntryItem;
  onClose: () => void;
  onDelivered: () => void | Promise<void>;
}) {
  const [delivering, setDelivering] = useState(false);
  const [delivered, setDelivered] = useState<PayrollEntryItem | null>(null);
  const [error, setError] = useState('');

  async function handleDeliver() {
    if (delivering) return;
    setDelivering(true);
    setError('');
    try {
      const result = await deliverPayrollChange(entry.id);
      setDelivered(result);
      invalidateAfterPayrollMutation();
      await onDelivered();
      if (!openPrintWindow(buildPayrollHandoverPrintHtml(result))) {
        setError('La entrega se registró, pero no se pudo abrir el diálogo de impresión.');
      }
    } catch {
      setError('No se pudo registrar la entrega del sobrante. Inténtalo de nuevo.');
    } finally {
      setDelivering(false);
    }
  }

  const current = delivered ?? entry;

  return (
    <PayrollDialog
      description={`${entry.clientName} · ${formatCardLabel(entry.bankSnapshot, entry.cardLast4Snapshot)}`}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
      title={delivered ? 'Sobrante entregado' : 'Entregar sobrante'}
    >
      <div className="space-y-4">
        <div className="rounded-2xl bg-surface-subtle p-4 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-text-secondary">Cliente</span>
            <span className="text-right font-bold text-text-primary">{current.clientName}</span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-text-secondary">Tarjeta</span>
            <span className="text-right font-mono text-xs font-bold text-text-primary">
              {formatCardLabel(current.bankSnapshot, current.cardLast4Snapshot)}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-text-secondary">Retirado</span>
            <ScaledMoney className="font-bold text-text-primary" decimals={2} value={current.withdrawnAmount} />
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-text-secondary">Cobrado</span>
            <ScaledMoney className="font-bold text-text-primary" decimals={2} value={current.appliedTotal} />
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 border-t border-border-soft pt-2">
            <span className="font-semibold text-text-primary">Sobrante a entregar</span>
            <ScaledMoney
              className="text-base font-extrabold text-amber-700 dark:text-amber-300"
              decimals={2}
              value={current.changeAmount}
            />
          </div>
        </div>

        {delivered ? (
          <p className="flex items-center gap-1.5 text-xs font-semibold text-state-success">
            <CheckCircle2 className="size-4" />
            Entrega registrada como salida de caja.
          </p>
        ) : (
          <p className="text-xs text-text-muted">
            Al confirmar se registra una salida de caja por el sobrante y se genera el comprobante.
          </p>
        )}

        {error ? (
          <p className="text-xs font-semibold text-state-danger" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          {delivered ? (
            <>
              <button
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
                onClick={() => {
                  if (!openPrintWindow(buildPayrollHandoverPrintHtml(delivered))) {
                    setError('No se pudo abrir el diálogo de impresión.');
                  }
                }}
                type="button"
              >
                <Printer className="size-4" />
                Imprimir comprobante
              </button>
              <button
                className="h-10 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse transition hover:bg-primary-hover"
                onClick={onClose}
                type="button"
              >
                Listo
              </button>
            </>
          ) : (
            <>
              <button
                className="h-10 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
                disabled={delivering}
                onClick={onClose}
                type="button"
              >
                Cancelar
              </button>
              <button
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse transition hover:bg-primary-hover disabled:opacity-60"
                disabled={delivering}
                onClick={() => void handleDeliver()}
                type="button"
              >
                {delivering ? <Loader2 className="size-4 animate-spin" /> : <Wallet className="size-4" />}
                Confirmar entrega (Salida de Caja)
              </button>
            </>
          )}
        </div>
      </div>
    </PayrollDialog>
  );
}

export function RegisterCashOutflowDialog({
  defaultDate,
  onClose,
  onRegistered,
}: {
  defaultDate: string;
  onClose: () => void;
  onRegistered: () => void;
}) {
  const [person, setPerson] = useState('');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(defaultDate || todayIso());
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const amount = parseCurrencyInput(amountText);
  const canSubmit = person.trim().length > 0 && amount > 0 && !saving;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!person.trim()) {
      setError('Escribe la persona o el concepto de la salida.');
      return;
    }
    if (amount <= 0) {
      setError('Escribe un monto mayor que cero.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await createCashMovement({
        type: 'OUT',
        person: person.trim(),
        amount,
        category: 'Salida de nómina',
        paymentMethod: 'Efectivo',
        description: description.trim() || undefined,
        movementDate: date || todayIso(),
        affectsBalance: true,
      });
      invalidateAfterPayrollMutation();
      onRegistered();
    } catch {
      setError('No se pudo registrar la salida en Caja. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <PayrollDialog
      description="Cuadra las salidas del día 25 en Caja sin tocar el libro de préstamos."
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
      title="Registrar salida de nómina"
    >
      <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-text-secondary">Persona / Concepto</span>
          <input
            className={polymetInputClass}
            maxLength={80}
            onChange={(event) => setPerson(event.target.value)}
            placeholder="Entrega efectivo / Gasto del 25"
            value={person}
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-text-secondary">Monto (RD$)</span>
            <input
              aria-label="Monto de la salida en RD$"
              className={`${polymetInputClass} tabular-nums`}
              inputMode="decimal"
              onChange={(event) => setAmountText(formatCurrencyInput(event.target.value))}
              placeholder="0.00"
              value={amountText}
            />
          </label>
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-text-secondary">Fecha</span>
            <DatePickerInput
              className={polymetInputClass}
              onChange={setDate}
              value={date}
            />
          </div>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-text-secondary">Detalle (opcional)</span>
          <textarea
            className="min-h-20 w-full resize-y rounded-xl border border-transparent bg-surface-subtle px-3.5 py-3 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15"
            maxLength={240}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Ej. Pago de transporte y logística del 25"
            value={description}
          />
        </label>

        {error ? (
          <p className="text-xs font-semibold text-state-danger" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 pt-1">
          <button
            className="h-10 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            Cancelar
          </button>
          <button
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse transition hover:bg-primary-hover disabled:opacity-60"
            disabled={!canSubmit}
            type="submit"
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <ArrowUpRight className="size-4" />}
            Registrar salida
          </button>
        </div>
      </form>
    </PayrollDialog>
  );
}

export function AddPayrollClientDialog({
  queueClientIds,
  onClose,
  onUpdated,
}: {
  queueClientIds: Set<number>;
  onClose: () => void;
  onUpdated: (message: string) => void | Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [clients, setClients] = useState<ClientListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError('');
      getClients(search.trim() || undefined, 25, 0)
        .then((response) => {
          if (!cancelled) setClients(response.data ?? []);
        })
        .catch(() => {
          if (!cancelled) setError('No se pudo buscar clientes. Inténtalo de nuevo.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search]);

  async function handleToggleClient(client: ClientListItem, includeInPayroll: boolean) {
    setBusyId(client.id);
    setError('');
    try {
      const nextPayrollDay = includeInPayroll ? '25' : null;
      await updateClient(client.id, { payrollDay: nextPayrollDay });
      setClients((prev) =>
        prev.map((item) =>
          item.id === client.id ? { ...item, payrollDay: nextPayrollDay } : item,
        ),
      );
      invalidateAfterClientMutation(client.id);
      invalidateAfterPayrollMutation();
      const fullName = `${client.firstName} ${client.lastName}`.trim();
      const message = includeInPayroll
        ? client.activeLoans > 0
          ? `${fullName} fue agregado a Nómina del 25.`
          : `${fullName} quedó en Nómina del 25 y aparecerá cuando tenga un préstamo activo.`
        : `${fullName} fue quitado de la lista manual de Nómina del 25.`;
      await onUpdated(message);
    } catch {
      setError('No se pudo actualizar el cliente en nómina. Inténtalo de nuevo.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PayrollDialog
      description="Los clientes con préstamo en la cartera del 25 entran solos. Aquí puedes sumar o quitar otros clientes manualmente."
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
      size="wide"
      title="Agregar cliente a Nómina del 25"
    >
      <div className="space-y-4">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-muted"
          />
          <input
            aria-label="Buscar cliente para agregar a nómina"
            autoFocus
            className={`${polymetInputClass} pl-10`}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nombre, cédula, teléfono o últimos 4 dígitos..."
            type="search"
            value={search}
          />
        </div>

        {error ? (
          <p className="text-xs font-semibold text-state-danger" role="alert">
            {error}
          </p>
        ) : null}

        <div className="max-h-[380px] divide-y divide-border-soft overflow-y-auto rounded-2xl border border-border-soft bg-surface-subtle/40">
          {loading ? (
            <div role="status" aria-label="Buscando clientes"><TableRowSkeleton rows={4} /></div>
          ) : clients.length === 0 ? (
            <div className="py-10 text-center text-xs font-medium text-text-muted">
              No se encontraron clientes con esa búsqueda.
            </div>
          ) : (
            clients.map((client) => {
              const fullName = `${client.firstName} ${client.lastName}`.trim();
              const isManualPayroll = client.payrollDay === '25';
              const isAlreadyInQueue = queueClientIds.has(client.id);
              const isBusy = busyId === client.id;
              const primaryCard = client.cards?.find((card) => card.active !== false);

              return (
                <div
                  className="flex flex-wrap items-center justify-between gap-3 bg-card px-4 py-3 transition hover:bg-surface-subtle/60"
                  key={client.id}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-bold text-text-primary">{fullName}</p>
                      {client.activeLoans > 0 ? (
                        <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">
                          {client.activeLoans}{' '}
                          {client.activeLoans === 1 ? 'préstamo activo' : 'préstamos activos'}
                        </span>
                      ) : (
                        <span className="rounded-full bg-surface-muted-ui px-2 py-0.5 text-xs font-medium text-text-muted">
                          Sin préstamos activos
                        </span>
                      )}
                      {client.portfolioName ? (
                        <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-medium text-text-secondary">
                          {client.portfolioName}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-text-muted tabular-nums">
                      {[
                        client.identification,
                        client.phone,
                        primaryCard
                          ? formatCardLabel(primaryCard.bank, primaryCard.last4)
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Sin datos adicionales'}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {isManualPayroll ? (
                      <>
                        <span className="inline-flex items-center gap-1 rounded-full bg-state-success-bg px-2.5 py-1 text-xs font-bold text-state-success">
                          <Check className="size-3" /> En nómina
                        </span>
                        <button
                          className="inline-flex h-8 items-center gap-1 rounded-full border border-border-soft bg-card px-3 text-xs font-semibold text-text-secondary transition hover:border-state-danger/40 hover:bg-state-danger-bg hover:text-state-danger disabled:opacity-50"
                          disabled={isBusy}
                          onClick={() => void handleToggleClient(client, false)}
                          type="button"
                        >
                          {isBusy ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <UserMinus className="size-3.5" />
                          )}
                          Quitar
                        </button>
                      </>
                    ) : isAlreadyInQueue ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-state-success-bg px-3 py-1 text-xs font-bold text-state-success">
                        <Check className="size-3" /> En cartera 25
                      </span>
                    ) : (
                      <button
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:opacity-50"
                        disabled={isBusy}
                        onClick={() => void handleToggleClient(client, true)}
                        type="button"
                      >
                        {isBusy ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <UserPlus className="size-3.5" />
                        )}
                        Agregar
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex justify-end pt-1">
          <button
            className="h-10 rounded-full border border-border-strong-ui bg-card px-5 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
            onClick={onClose}
            type="button"
          >
            Cerrar
          </button>
        </div>
      </div>
    </PayrollDialog>
  );
}

export function CloseRunConfirmDialog({
  runTitle,
  pendingClients,
  pendingChangeClients,
  busy,
  onClose,
  onConfirm,
}: {
  runTitle: string;
  pendingClients: PayrollQueueClient[];
  pendingChangeClients: PayrollQueueClient[];
  busy: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}) {
  const visiblePending = pendingClients.slice(0, 8);
  const extraPending = Math.max(0, pendingClients.length - visiblePending.length);
  const visiblePendingChange = pendingChangeClients.slice(0, 8);
  const extraPendingChange = Math.max(0, pendingChangeClients.length - visiblePendingChange.length);

  return (
    <PayrollDialog
      description={runTitle}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      open
      title="¿Cerrar jornada con pendientes?"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-2xl bg-state-warning-bg p-4 text-state-warning">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold leading-relaxed">
            Aún hay clientes sin cobrar o con sobrantes pendientes. Si cierras ahora, esos
            movimientos quedarán pendientes en la jornada.
          </p>
        </div>

        {pendingClients.length > 0 ? (
          <section className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-text-secondary">
              Sin cobrar ({pendingClients.length})
            </p>
            <ul className="divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft bg-surface-subtle/40">
              {visiblePending.map((client) => (
                <li
                  className="flex items-center justify-between gap-3 bg-card px-3.5 py-2.5 text-xs"
                  key={client.clientId}
                >
                  <span className="truncate font-semibold text-text-primary">
                    {clientFullName(client)}
                  </span>
                  <span className="shrink-0 font-bold text-text-secondary tabular-nums">
                    {formatDop(client.remainingToCollect || client.expectedTotal, {
                      decimals: 0,
                      space: true,
                    })}
                  </span>
                </li>
              ))}
            </ul>
            {extraPending > 0 ? (
              <p className="text-xs font-semibold text-text-muted tabular-nums">
                +{extraPending} más
              </p>
            ) : null}
          </section>
        ) : null}

        {pendingChangeClients.length > 0 ? (
          <section className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-text-secondary">
              Sobrante pendiente ({pendingChangeClients.length})
            </p>
            <ul className="divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft bg-surface-subtle/40">
              {visiblePendingChange.map((client) => (
                <li
                  className="flex items-center justify-between gap-3 bg-card px-3.5 py-2.5 text-xs"
                  key={client.clientId}
                >
                  <span className="truncate font-semibold text-text-primary">
                    {clientFullName(client)}
                  </span>
                  <span className="shrink-0 font-bold text-amber-700 tabular-nums dark:text-amber-300">
                    {formatDop(client.pendingChangeInRun, { decimals: 0, space: true })}
                  </span>
                </li>
              ))}
            </ul>
            {extraPendingChange > 0 ? (
              <p className="text-xs font-semibold text-text-muted tabular-nums">
                +{extraPendingChange} más
              </p>
            ) : null}
          </section>
        ) : null}

        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            className="h-10 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle disabled:opacity-60"
            disabled={busy}
            onClick={onClose}
            type="button"
          >
            Cancelar
          </button>
          <button
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-state-danger px-5 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-60"
            disabled={busy}
            onClick={() => void onConfirm()}
            type="button"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            Cerrar de todas formas
          </button>
        </div>
      </div>
    </PayrollDialog>
  );
}
