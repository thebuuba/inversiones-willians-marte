'use client';

import * as Dialog from '@radix-ui/react-dialog';
import {
  Banknote,
  CalendarDays,
  Check,
  CheckCircle2,
  CreditCard,
  FileText,
  HandCoins,
  KeyRound,
  Loader2,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import type {
  ClientCardSummary,
  PayrollEntryItem,
  PayrollQueueClient,
  PayrollRunDetail,
  PayrollRunSummary,
} from '@inversiones/shared';
import { CardPinRevealModal } from '@/components/clients/card-pin-reveal-modal';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
import { invalidateAfterPayrollMutation } from '@/lib/cache-invalidation';
import { addClientCard } from '@/lib/api/clients';
import { getPortfolios, type PortfolioItem } from '@/lib/api/portfolios';
import {
  createPayrollEntry,
  createPayrollRun,
  deliverPayrollChange,
  getPayrollRunDetail,
  getPayrollRuns,
  getPendingPayrollChanges,
  updatePayrollRunStatus,
} from '@/lib/api/payroll';
import { formatCurrencyInput, parseCurrencyInput } from '@/lib/currency';
import {
  buildPayrollHandoverPrintHtml,
  buildPayrollSheetPrintHtml,
  computeWithdrawalPreview,
  filterPayrollQueue,
  formatCardLabel,
  PAYROLL_BANKS,
  PAYROLL_STATUS_FILTERS,
  type PayrollStatusFilter,
} from './payroll.helpers';

const QUEUE_GRID =
  'grid-cols-1 gap-3 lg:grid-cols-[minmax(175px,1.15fr)_minmax(150px,0.95fr)_minmax(125px,0.75fr)_minmax(155px,0.9fr)_minmax(110px,0.7fr)_minmax(155px,auto)] lg:items-center lg:gap-3';

const STATUS_VISUALS = {
  PENDING_COLLECTION: {
    label: 'Pendiente',
    className: 'bg-state-warning-bg text-state-warning',
  },
  PENDING_CHANGE: {
    label: 'Sobrante pendiente',
    className: 'bg-amber-400/20 text-amber-800 dark:text-amber-300',
  },
  COMPLETED: {
    label: 'Completado',
    className: 'bg-state-success-bg text-state-success',
  },
} as const;

const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const EMPTY_QUEUE: PayrollQueueClient[] = [];

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function clientFullName(client: Pick<PayrollQueueClient, 'firstName' | 'lastName'>): string {
  return `${client.firstName} ${client.lastName}`.trim();
}

function getInitials(client: Pick<PayrollQueueClient, 'firstName' | 'lastName'>): string {
  return `${client.firstName.charAt(0)}${client.lastName.charAt(0)}`.toUpperCase() || 'CL';
}

function suggestedRunTitle(cutDay: number | null): string {
  const now = new Date();
  const month = MONTHS_SHORT[now.getMonth()];
  return cutDay ? `Nómina ${cutDay} · ${month} ${now.getFullYear()}` : `Nómina · ${month} ${now.getFullYear()}`;
}

function openPrintWindow(html: string): boolean {
  if (typeof window === 'undefined') return false;
  const win = window.open('', '_blank', 'width=420,height=680');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  window.setTimeout(() => win.print(), 350);
  return true;
}

function PayrollDialog({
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

function HeroKpi({
  label,
  children,
  hint,
  tone = 'default',
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  tone?: 'default' | 'amber' | 'emerald';
}) {
  const toneClass =
    tone === 'amber'
      ? 'text-amber-100'
      : tone === 'emerald'
        ? 'text-emerald-100'
        : 'text-white';
  return (
    <div className="min-w-0 rounded-2xl bg-white/10 p-3.5 backdrop-blur-xs">
      <p className="text-[11px] font-semibold text-white/75">{label}</p>
      <div className={`mt-1 text-xl font-extrabold leading-tight tabular-nums ${toneClass}`}>
        {children}
      </div>
      {hint ? <p className="mt-1 text-[11px] font-medium text-white/70">{hint}</p> : null}
    </div>
  );
}

function NewRunDialog({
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

function AddCardDialog({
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
  const [label, setLabel] = useState('');
  const [storageLocation, setStorageLocation] = useState('');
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
        label: label.trim() || undefined,
        storageLocation: storageLocation.trim() || undefined,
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
          <span className="text-xs font-semibold text-text-secondary">Etiqueta (opcional)</span>
          <input
            className={polymetInputClass}
            maxLength={40}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Nómina"
            value={label}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-text-secondary">
              Ubicación / Sobre (opcional)
            </span>
            <input
              aria-label="Ubicación o sobre de la tarjeta"
              className={polymetInputClass}
              maxLength={60}
              onChange={(event) => setStorageLocation(event.target.value)}
              placeholder="Sobre #24"
              value={storageLocation}
            />
          </label>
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
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
          <input
            checked={inCustody}
            className="size-4 rounded border-border-soft accent-primary"
            onChange={(event) => setInCustody(event.target.checked)}
            type="checkbox"
          />
          En custodia
        </label>
        <p className="text-[11px] text-text-muted">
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

function EntryDialog({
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
  const [cards, setCards] = useState<ClientCardSummary[]>(initialCards);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(initialCards[0]?.id ?? null);
  const [withdrawn, setWithdrawn] = useState('');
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
          checked: suggested > 0,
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
            <span className="text-[11px] font-medium text-text-muted">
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
                        onChange={(event) => setLoanChecked(loan.id, event.target.checked)}
                        type="checkbox"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-text-primary">
                          #{loan.loanNumber}
                        </span>
                        <span className="block text-[11px] text-text-muted tabular-nums">
                          Saldo <ScaledMoney decimals={0} value={Number(loan.balance)} />
                        </span>
                      </span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-text-muted">RD$</span>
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

function DeliverChangeDialog({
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
        setError('La entrega se registró, pero el navegador bloqueó la impresión.');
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
          <p className="text-[11px] text-text-muted">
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
                    setError('El navegador bloqueó la impresión.');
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

function QueueRow({
  client,
  runOpen,
  batchDate,
  onQuickCollect,
  onOpenDetailModal,
  onAction,
  onAddCard,
  onRevealPin,
}: {
  client: PayrollQueueClient;
  runOpen: boolean;
  batchDate: string;
  onQuickCollect: (
    client: PayrollQueueClient,
    input: {
      cardId: string | null;
      withdrawnAmount: number;
      withdrawnDate: string;
      loans: Array<{ loanId: string; amount: number }>;
    },
  ) => Promise<void>;
  onOpenDetailModal: (client: PayrollQueueClient) => void;
  onAction: (client: PayrollQueueClient) => void;
  onAddCard: (client: PayrollQueueClient) => void;
  onRevealPin: (client: PayrollQueueClient, card: ClientCardSummary) => void;
}) {
  const cards = client.cards.filter((card) => card.active !== false);
  const status = STATUS_VISUALS[client.rowStatus];
  const singleLoan = client.activeLoans.length === 1 ? client.activeLoans[0] : null;
  const defaultCollect = singleLoan
    ? Number(singleLoan.nextInstallmentAmount || singleLoan.balance || 0)
    : client.activeLoans.reduce(
        (sum, loan) => sum + Number(loan.nextInstallmentAmount || loan.balance || 0),
        0,
      );
  const [withdrawnText, setWithdrawnText] = useState('');
  const [collectText, setCollectText] = useState(() =>
    defaultCollect > 0 ? formatCurrencyInput(String(defaultCollect)) : '',
  );
  const [savingInline, setSavingInline] = useState(false);
  const [inlineError, setInlineError] = useState('');

  const canQuickCollect =
    runOpen && client.rowStatus === 'PENDING_COLLECTION' && client.activeLoans.length > 0;
  const withdrawnNum = parseCurrencyInput(withdrawnText);
  const collectNum = singleLoan ? parseCurrencyInput(collectText) : defaultCollect;
  const inlinePreview = computeWithdrawalPreview(withdrawnNum, { total: collectNum });

  async function submitInline() {
    if (!canQuickCollect || savingInline) return;
    if (withdrawnNum <= 0) {
      setInlineError('Escribe cuánto llegó');
      return;
    }
    if (collectNum <= 0) {
      setInlineError('Monto a cobrar inválido');
      return;
    }
    if (inlinePreview.exceedsWithdrawn) {
      setInlineError('Supera lo retirado');
      return;
    }
    const loansPayload = singleLoan
      ? [{ loanId: singleLoan.id, amount: collectNum }]
      : client.activeLoans
          .map((loan) => ({
            loanId: loan.id,
            amount: Number(loan.nextInstallmentAmount || loan.balance || 0),
          }))
          .filter((item) => item.amount > 0);
    if (loansPayload.length === 0) {
      onOpenDetailModal(client);
      return;
    }
    setSavingInline(true);
    setInlineError('');
    try {
      await onQuickCollect(client, {
        cardId: cards[0]?.id ?? null,
        withdrawnAmount: withdrawnNum,
        withdrawnDate: batchDate || todayIso(),
        loans: loansPayload,
      });
      setWithdrawnText('');
    } catch {
      setInlineError('No se pudo cobrar');
    } finally {
      setSavingInline(false);
    }
  }

  return (
    <div className={`${QUEUE_GRID} grid px-4 py-3 transition hover:bg-surface-subtle/35 sm:px-5`}>
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary">
          {getInitials(client)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-text-primary">{clientFullName(client)}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
            <span className={`rounded-full px-2 py-0.5 font-semibold ${status.className}`}>
              {status.label}
            </span>
            {client.activeLoans.length > 0 ? (
              <span className="font-mono text-[11px] font-semibold text-text-secondary">
                {client.activeLoans.map((loan) => `#${loan.loanNumber}`).join(' · ')}
              </span>
            ) : (
              <span>Sin préstamos</span>
            )}
          </div>
        </div>
      </div>

      <div className="min-w-0 space-y-1">
        <span className="block text-[11px] font-semibold text-text-muted lg:hidden">Tarjeta(s)</span>
        {cards.length ? (
          cards.map((card) => (
            <div className="flex flex-wrap items-center gap-1.5" key={card.id}>
              <span
                className="truncate font-mono text-xs font-bold text-text-primary"
                title={formatCardLabel(card.bank, card.last4)}
              >
                {formatCardLabel(card.bank, card.last4)}
              </span>
              {card.storageLocation ? (
                <span className="rounded-full bg-state-info-bg px-1.5 py-0.5 text-[9px] font-semibold text-state-info">
                  {card.storageLocation}
                </span>
              ) : null}
              {card.hasPin ? (
                <button
                  aria-label={`Ver PIN de ${formatCardLabel(card.bank, card.last4)}`}
                  className="inline-flex h-6 items-center gap-1 rounded-full bg-primary-soft px-2 text-[10px] font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
                  onClick={() => onRevealPin(client, card)}
                  type="button"
                >
                  <KeyRound className="size-3" aria-hidden="true" />
                  Ver PIN
                </button>
              ) : null}
            </div>
          ))
        ) : (
          <button
            className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
            onClick={() => onAddCard(client)}
            type="button"
          >
            <Plus className="size-3" /> Tarjeta
          </button>
        )}
      </div>

      <div className="min-w-0">
        <span className="mb-1 block text-[11px] font-semibold text-text-muted lg:hidden">
          Le llegó / Retirado
        </span>
        {canQuickCollect ? (
          <input
            aria-label={`Monto retirado de ${clientFullName(client)}`}
            className="h-9 w-full rounded-xl border border-border-soft bg-surface-subtle px-2.5 text-xs font-bold text-text-primary outline-none transition placeholder:font-normal placeholder:text-text-muted focus:border-primary/50 focus:bg-card focus:ring-2 focus:ring-primary/15 tabular-nums"
            disabled={savingInline}
            inputMode="decimal"
            onChange={(event) => {
              setWithdrawnText(formatCurrencyInput(event.target.value));
              setInlineError('');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submitInline();
              }
            }}
            placeholder="RD$ retirado"
            value={withdrawnText}
          />
        ) : (
          <ScaledMoney
            className="text-xs font-bold text-text-primary"
            decimals={0}
            value={client.withdrawnInRun}
          />
        )}
      </div>

      <div className="min-w-0">
        <span className="mb-1 block text-[11px] font-semibold text-text-muted lg:hidden">
          A cobrar
        </span>
        {canQuickCollect ? (
          singleLoan ? (
            <input
              aria-label={`Monto a cobrar a ${clientFullName(client)}`}
              className="h-9 w-full rounded-xl border border-border-soft bg-surface-subtle px-2.5 text-xs font-bold text-text-primary outline-none transition focus:border-primary/50 focus:bg-card focus:ring-2 focus:ring-primary/15 tabular-nums"
              disabled={savingInline}
              inputMode="decimal"
              onChange={(event) => {
                setCollectText(formatCurrencyInput(event.target.value));
                setInlineError('');
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void submitInline();
                }
              }}
              placeholder="Cuota"
              value={collectText}
            />
          ) : (
            <div className="flex items-center gap-2">
              <ScaledMoney
                className="text-xs font-bold text-text-primary"
                decimals={0}
                value={defaultCollect}
              />
              <button
                className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
                onClick={() => onOpenDetailModal(client)}
                type="button"
              >
                Repartir ({client.activeLoans.length})
              </button>
            </div>
          )
        ) : (
          <ScaledMoney
            className="text-xs font-semibold text-text-secondary"
            decimals={0}
            value={client.appliedInRun}
          />
        )}
      </div>

      <div className="min-w-0 space-y-0.5 text-xs">
        <span className="block text-[11px] font-semibold text-text-muted lg:hidden">Sobrante</span>
        {canQuickCollect ? (
          inlineError ? (
            <span className="text-[11px] font-semibold text-state-danger">{inlineError}</span>
          ) : withdrawnNum > 0 ? (
            inlinePreview.exceedsWithdrawn ? (
              <span className="text-[11px] font-semibold text-state-danger">Falta monto</span>
            ) : inlinePreview.changeAmount > 0 ? (
              <ScaledMoney
                className="font-extrabold text-amber-700 dark:text-amber-300"
                decimals={0}
                value={inlinePreview.changeAmount}
              />
            ) : (
              <span className="font-semibold text-state-success">Exacto</span>
            )
          ) : (
            <span className="text-text-muted">—</span>
          )
        ) : client.pendingChangeInRun > 0 ? (
          <p className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300">
            <ScaledMoney decimals={0} value={client.pendingChangeInRun} />
          </p>
        ) : client.deliveredChangeInRun > 0 ? (
          <p className="inline-flex items-center gap-1 font-bold text-state-success">
            <Check className="size-3.5" aria-hidden="true" />
            <ScaledMoney decimals={0} value={client.deliveredChangeInRun} />
          </p>
        ) : (
          <span className="text-text-muted">—</span>
        )}
      </div>

      <div className="flex items-center justify-start gap-1.5 lg:justify-end">
        {client.rowStatus === 'PENDING_CHANGE' ? (
          <button
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-amber-400/20 px-3.5 text-xs font-bold text-amber-800 transition hover:bg-amber-400/30 dark:text-amber-300"
            onClick={() => onAction(client)}
            type="button"
          >
            <HandCoins className="size-3.5" />
            Entregar sobrante
          </button>
        ) : client.rowStatus === 'COMPLETED' ? (
          <button
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-subtle px-3.5 text-xs font-bold text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
            onClick={() => onAction(client)}
            type="button"
          >
            <Printer className="size-3.5" />
            Comprobante
          </button>
        ) : canQuickCollect ? (
          <>
            <button
              className="inline-flex h-9 items-center gap-1 rounded-full bg-primary px-3.5 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:opacity-50"
              disabled={savingInline || withdrawnNum <= 0 || inlinePreview.exceedsWithdrawn}
              onClick={() => void submitInline()}
              type="button"
            >
              {savingInline ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
              Cobrar
            </button>
            <button
              aria-label={`Abrir detalle de cobro de ${clientFullName(client)}`}
              className="inline-flex h-9 items-center rounded-full border border-border-soft bg-card px-2.5 text-[11px] font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
              onClick={() => onOpenDetailModal(client)}
              type="button"
            >
              Más
            </button>
          </>
        ) : (
          <button
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-bold text-text-inverse transition hover:bg-primary-hover"
            onClick={() => onAction(client)}
            type="button"
          >
            <Banknote className="size-3.5" />
            Registrar retiro
          </button>
        )}
      </div>
    </div>
  );
}

function PendingChangeRow({
  entry,
  onDeliver,
}: {
  entry: PayrollEntryItem;
  onDeliver: (entry: PayrollEntryItem) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
      <div className="min-w-0">
        <p className="text-sm font-bold text-text-primary">{entry.clientName}</p>
        <p className="mt-0.5 text-[11px] text-text-muted">
          {entry.runTitle ?? 'Jornada de nómina'} ·{' '}
          <span className="font-mono">{formatCardLabel(entry.bankSnapshot, entry.cardLast4Snapshot)}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
        <span className="flex items-center gap-1.5 text-text-muted">
          Retirado
          <ScaledMoney className="font-semibold text-text-primary" decimals={0} value={entry.withdrawnAmount} />
        </span>
        <span className="flex items-center gap-1.5 text-text-muted">
          Cobrado
          <ScaledMoney className="font-semibold text-text-primary" decimals={0} value={entry.appliedTotal} />
        </span>
        <span className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
          Sobrante
          <ScaledMoney className="font-extrabold" decimals={0} value={entry.changeAmount} />
        </span>
        <button
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-amber-400/20 px-3.5 text-xs font-bold text-amber-800 transition hover:bg-amber-400/30 dark:text-amber-300"
          onClick={() => onDeliver(entry)}
          type="button"
        >
          <HandCoins className="size-3.5" />
          Entregar sobrante
        </button>
      </div>
    </div>
  );
}

export function PayrollWorkbenchPage() {
  const [runs, setRuns] = useState<PayrollRunSummary[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PayrollRunDetail | null>(null);
  const [pendingChanges, setPendingChanges] = useState<PayrollEntryItem[]>([]);
  const [portfolios, setPortfolios] = useState<PortfolioItem[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(true);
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
  }, [applyRunsSnapshot, fetchRunsSnapshot]);

  useEffect(() => {
    if (!selectedRunId) return;
    let cancelled = false;
    getPayrollRunDetail(selectedRunId)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch(() => {
        if (!cancelled) {
          setDetail(null);
          setError('No se pudo cargar la jornada seleccionada.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRunId]);

  const refreshAfterMutation = useCallback(async () => {
    const runId = selectedRunId;
    try {
      const [runsData, pendingData] = await Promise.all([getPayrollRuns(), getPendingPayrollChanges()]);
      setRuns(runsData);
      setPendingChanges(pendingData);
      if (runId) setDetail(await getPayrollRunDetail(runId));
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

  const effectiveDetail = selectedRunId && detail?.run.id === selectedRunId ? detail : null;
  const selectedRun = runs.find((run) => run.id === selectedRunId) ?? effectiveDetail?.run ?? null;
  const queue = effectiveDetail?.queue ?? EMPTY_QUEUE;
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
  const loadingDetail = Boolean(selectedRunId) && !effectiveDetail;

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
          setError('El navegador bloqueó la impresión. Permite ventanas emergentes.');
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
      setError('El navegador bloqueó la impresión. Permite ventanas emergentes.');
    }
  }

  async function handleRunCreated(run: PayrollRunSummary) {
    setNewRunOpen(false);
    setRuns((current) => [run, ...current.filter((item) => item.id !== run.id)]);
    setSelectedRunId(run.id);
    invalidateAfterPayrollMutation();
    await loadRuns(run.id);
  }

  if (loadingRuns && runs.length === 0) {
    return <PagePanelSkeleton label="Cargando jornadas de nómina" tone="collection" variant="directory" />;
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

      <header className="iwm-collection-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-16 size-56 rounded-full bg-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-28 size-48 rounded-full bg-white/8"
        />
        <div className="relative z-10 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-xs">
                <ShieldCheck className="size-3.5" /> Nómina del 25 · Orden A–Z
              </span>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight">Nómina del 25</h1>
              <p className="mt-1 max-w-2xl text-sm text-white/85">
                Listado alfabético del día 25: escribe cuánto llegó en cada fila, cobra al instante y
                lleva el control exacto de sobrantes.
              </p>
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
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-xs font-bold text-white backdrop-blur-xs transition hover:bg-white/25 disabled:opacity-50"
                disabled={!selectedRun}
                onClick={handlePrintSheet}
                type="button"
              >
                <Printer className="size-4" /> Imprimir hoja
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

          <div className="grid grid-cols-2 gap-3 border-t border-white/15 pt-5 sm:grid-cols-4">
            <HeroKpi label="Retirado en cajero">
              <ScaledMoney value={Number(selectedRun?.totalWithdrawn ?? 0)} />
            </HeroKpi>
            <HeroKpi hint={`${processedClients} / ${totalClients} clientes`} label="Cobrado a préstamos">
              <ScaledMoney value={Number(selectedRun?.totalApplied ?? 0)} />
            </HeroKpi>
            <HeroKpi
              hint={`${pendingChangeCount} clientes`}
              label="Sobrantes por entregar"
              tone="amber"
            >
              <ScaledMoney value={Number(selectedRun?.pendingChangeTotal ?? 0)} />
            </HeroKpi>
            <HeroKpi hint="Salida de caja" label="Sobrantes entregados" tone="emerald">
              <ScaledMoney value={Number(selectedRun?.deliveredChangeTotal ?? 0)} />
            </HeroKpi>
          </div>
        </div>
      </header>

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
                  className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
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
                className="h-11 w-full rounded-full border border-border-soft bg-surface-subtle pl-11 pr-4 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15"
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
                className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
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
                className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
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
              <p className="flex items-center gap-2 text-sm text-text-secondary" role="status">
                <Loader2 className="size-4 animate-spin" /> Cargando jornada…
              </p>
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
                className={`hidden border-b border-border-soft bg-page/50 px-5 py-2.5 text-[10px] font-bold uppercase tracking-wider text-text-muted lg:grid ${QUEUE_GRID}`}
              >
                <span>Cliente (A–Z)</span>
                <span>Tarjeta(s)</span>
                <span>Le llegó / Retirado</span>
                <span>A cobrar</span>
                <span>Sobrante</span>
                <span className="text-right">Acción</span>
              </div>
              <div className="divide-y divide-border-soft">
                {filteredQueue.map((client) => (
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
            {filteredPending.map((entry) => (
              <PendingChangeRow entry={entry} key={entry.id} onDeliver={setDeliverEntry} />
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
