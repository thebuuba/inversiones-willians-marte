'use client';

import * as Dialog from '@radix-ui/react-dialog';
import Link from 'next/link';
import {
  ArrowUpRight,
  Ban,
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
  Undo2,
  UserMinus,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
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
import { getPortfolios, type PortfolioItem } from '@/lib/api/portfolios';
import {
  createPayrollEntry,
  createPayrollRun,
  deliverPayrollChange,
  getPayrollRunDetail,
  getPayrollRuns,
  getPendingPayrollChanges,
  skipPayrollClient,
  unskipPayrollClient,
  updatePayrollRunStatus,
} from '@/lib/api/payroll';
import { readClientCache, writeClientCache } from '@/lib/client-cache';
import { formatCurrencyInput, parseCurrencyInput } from '@/lib/currency';
import {
  buildPayrollHandoverPrintHtml,
  buildPayrollSheetPrintHtml,
  computeWithdrawalPreview,
  filterPayrollQueue,
  formatCardLabel,
  PAYROLL_BANKS,
  PAYROLL_STATUS_FILTERS,
  sortPayrollQueueAlphabetically,
  type PayrollStatusFilter,
} from './payroll.helpers';

const QUEUE_GRID =
  'grid-cols-1 gap-3 lg:grid-cols-[38px_minmax(175px,1.15fr)_minmax(160px,1fr)_minmax(215px,1.35fr)_minmax(145px,0.85fr)_minmax(155px,auto)] lg:items-center lg:gap-4';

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
  SKIPPED: {
    label: 'No pagó',
    className: 'bg-surface-muted-ui text-text-muted',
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

function PayrollKpiCard({
  label,
  icon,
  children,
  hint,
  tone = 'default',
}: {
  label: string;
  icon: ReactNode;
  children: ReactNode;
  hint?: string;
  tone?: 'default' | 'amber' | 'emerald' | 'teal';
}) {
  const badgeClass =
    tone === 'amber'
      ? 'bg-amber-400/20 text-amber-700 dark:text-amber-300'
      : tone === 'emerald'
        ? 'bg-state-success-bg text-state-success'
        : tone === 'teal'
          ? 'bg-primary-soft text-primary'
          : 'bg-surface-subtle text-text-secondary';
  const valueClass =
    tone === 'amber'
      ? 'text-amber-700 dark:text-amber-300'
      : tone === 'emerald'
        ? 'text-state-success'
        : 'text-text-primary';

  return (
    <div className="flex min-h-[88px] items-center gap-3.5 rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5">
      <span
        aria-hidden="true"
        className={`flex size-11 shrink-0 items-center justify-center rounded-full ${badgeClass}`}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-text-muted">{label}</p>
        <div
          className={`mt-0.5 truncate text-xl font-extrabold leading-tight tracking-tight tabular-nums ${valueClass}`}
        >
          {children}
        </div>
        {hint ? (
          <p className="mt-1 truncate text-xs font-medium text-text-muted tabular-nums">
            {hint}
          </p>
        ) : null}
      </div>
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
  const defaultWithdrawn =
    client.remainingToCollect > 0 ? client.remainingToCollect : client.expectedTotal;
  const [cards, setCards] = useState<ClientCardSummary[]>(initialCards);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(initialCards[0]?.id ?? null);
  const [withdrawn, setWithdrawn] = useState(() =>
    defaultWithdrawn > 0 ? formatCurrencyInput(String(defaultWithdrawn)) : '',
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

function RegisterCashOutflowDialog({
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

function QueueRow({
  rowNumber,
  client,
  runOpen,
  batchDate,
  onQuickCollect,
  onOpenDetailModal,
  onAction,
  onAddCard,
  onRevealPin,
  onSkip,
  onUnskip,
}: {
  rowNumber: number;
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
  onSkip: (client: PayrollQueueClient) => Promise<void>;
  onUnskip: (client: PayrollQueueClient) => Promise<void>;
}) {
  const cards = client.cards.filter((card) => card.active !== false);
  const status = STATUS_VISUALS[client.rowStatus];
  const hasPartialProgress = client.rowStatus === 'PENDING_COLLECTION' && client.appliedInRun > 0;
  const unpaidLoans = client.activeLoans.filter((loan) => !loan.coveredInRun && loan.balance > 0);
  const singleLoan = unpaidLoans.length === 1 ? unpaidLoans[0] : null;
  const totalToCollect =
    client.remainingToCollect > 0 ? client.remainingToCollect : client.expectedTotal;
  const displayTotal =
    client.rowStatus === 'PENDING_COLLECTION'
      ? (client.remainingToCollect ?? client.expectedTotal)
      : client.activeLoans.reduce(
          (sum, loan) => sum + Number(loan.nextInstallmentAmount || loan.balance || 0),
          0,
        );
  const collectedOutsidePayroll =
    client.rowStatus === 'COMPLETED' &&
    client.externalAppliedInRun > 0 &&
    client.entries.every((entry) => entry.entryStatus === 'SKIPPED');
  const [withdrawnText, setWithdrawnText] = useState('');
  const [savingInline, setSavingInline] = useState(false);
  const [inlineError, setInlineError] = useState('');
  const [skipping, setSkipping] = useState(false);
  const [unskipping, setUnskipping] = useState(false);

  const isSkipped = client.rowStatus === 'SKIPPED';
  const canSkip = runOpen && client.rowStatus === 'PENDING_COLLECTION' && !hasPartialProgress;
  const canQuickCollect =
    runOpen && client.rowStatus === 'PENDING_COLLECTION' && unpaidLoans.length > 0;
  const withdrawnNum = parseCurrencyInput(withdrawnText);
  const inlinePreview = computeWithdrawalPreview(withdrawnNum, { total: totalToCollect });

  async function handleSkip() {
    if (skipping) return;
    setSkipping(true);
    try {
      await onSkip(client);
    } finally {
      setSkipping(false);
    }
  }

  async function handleUnskip() {
    if (unskipping) return;
    setUnskipping(true);
    try {
      await onUnskip(client);
    } finally {
      setUnskipping(false);
    }
  }

  async function submitInline() {
    if (!canQuickCollect || savingInline) return;
    if (withdrawnNum <= 0) {
      setInlineError('Escribe cuánto llegó');
      return;
    }
    if (totalToCollect <= 0) {
      onOpenDetailModal(client);
      return;
    }
    if (inlinePreview.exceedsWithdrawn) {
      setInlineError('Supera lo retirado');
      return;
    }
    const loansPayload = unpaidLoans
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
    <div
      className={`${QUEUE_GRID} grid px-4 py-3.5 transition sm:px-5 ${
        isSkipped ? 'bg-surface-subtle/30' : 'hover:bg-surface-subtle/35'
      }`}
    >
      <div className="hidden items-center text-xs font-bold text-text-muted tabular-nums lg:flex">
        {rowNumber}
      </div>

      <div className="flex min-w-0 items-center gap-3">
        <span className="text-xs font-bold text-text-muted tabular-nums lg:hidden">
          #{rowNumber}
        </span>
        <span
          className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
            isSkipped ? 'bg-surface-muted-ui text-text-muted' : 'bg-primary-soft text-primary'
          }`}
        >
          {getInitials(client)}
        </span>
        <div className="min-w-0">
          <Link
            className={`block truncate text-sm font-bold transition ${
              isSkipped
                ? 'text-text-muted line-through'
                : 'text-text-primary hover:text-primary hover:underline'
            }`}
            href={`/clientes/${client.clientId}`}
          >
            {clientFullName(client)}
          </Link>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
            <span className={`rounded-full px-2 py-0.5 font-semibold ${status.className}`}>
              {status.label}
            </span>
          </div>
        </div>
      </div>

      <div className="min-w-0 space-y-1">
        <span className="block text-xs font-semibold text-text-muted lg:hidden">Tarjeta(s)</span>
        {cards.length ? (
          cards.map((card) => (
            <div className="flex flex-wrap items-center gap-1.5" key={card.id}>
              <span
                className={`truncate font-mono text-xs font-bold ${
                  isSkipped ? 'text-text-muted line-through' : 'text-text-primary'
                }`}
                title={formatCardLabel(card.bank, card.last4)}
              >
                {formatCardLabel(card.bank, card.last4)}
              </span>
              {card.storageLocation ? (
                <span className="rounded-full bg-state-info-bg px-1.5 py-0.5 text-xs font-semibold text-state-info">
                  {card.storageLocation}
                </span>
              ) : null}
              {card.hasPin ? (
                <button
                  aria-label={`Ver PIN de ${formatCardLabel(card.bank, card.last4)}`}
                  className="inline-flex h-6 items-center gap-1 rounded-full bg-primary-soft px-2 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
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
            className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
            onClick={() => onAddCard(client)}
            type="button"
          >
            <Plus className="size-3" /> Tarjeta
          </button>
        )}
      </div>

      <div className="min-w-0 space-y-1.5">
        <span className="block text-xs font-semibold text-text-muted lg:hidden">
          Total a cobrar
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <ScaledMoney
            className={`text-sm font-extrabold tabular-nums ${isSkipped ? 'text-text-muted' : 'text-text-primary'}`}
            decimals={0}
            value={displayTotal}
          />
          {hasPartialProgress ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-state-success-bg text-state-success px-2 py-0.5 text-xs font-semibold tabular-nums">
              Cobrado <ScaledMoney decimals={0} value={client.appliedInRun} />
            </span>
          ) : null}
          {client.activeLoans.length > 1 ? (
            <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-semibold text-text-secondary tabular-nums">
              {client.activeLoans.length} préstamos
            </span>
          ) : null}
        </div>
        {collectedOutsidePayroll ? (
          <span className="inline-flex rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-medium text-text-secondary">
            Cobrado fuera de nómina
          </span>
        ) : null}
        {client.activeLoans.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {client.activeLoans.map((loan) =>
              loan.coveredInRun ? (
                <Link
                  key={loan.id}
                  href={
                    loan.status === 'PAID'
                      ? `/prestamos/${loan.id}`
                      : `/prestamos/cobrar?loanId=${loan.id}`
                  }
                  title={`Ver préstamo #${loan.loanNumber} · Pagado`}
                  className="inline-flex items-center gap-1 rounded-full border border-state-success/30 bg-state-success-bg text-state-success px-2.5 py-1 text-xs font-semibold tabular-nums transition hover:border-state-success"
                >
                  <Check className="size-3" aria-hidden="true" />
                  <span className="font-mono font-bold">#{loan.loanNumber} · Pagado</span>
                  <ScaledMoney
                    decimals={0}
                    value={loan.paidInRun > 0 ? loan.paidInRun : loan.nextInstallmentAmount}
                  />
                </Link>
              ) : (
                <Link
                  key={loan.id}
                  href={`/prestamos/cobrar?loanId=${loan.id}`}
                  title={`Abrir cobro del préstamo #${loan.loanNumber}`}
                  className={`inline-flex items-center gap-1 rounded-full border border-border-soft bg-surface-subtle/80 px-2.5 py-1 text-xs font-semibold transition hover:border-primary/40 hover:bg-primary-soft hover:text-primary ${
                    isSkipped ? 'text-text-muted' : 'text-text-primary'
                  }`}
                >
                  <span className="font-mono font-bold">#{loan.loanNumber}</span>
                  <span aria-hidden="true" className="text-text-muted">
                    ·
                  </span>
                  <ScaledMoney
                    decimals={0}
                    value={Number(loan.nextInstallmentAmount || loan.balance)}
                  />
                  <ArrowUpRight className="size-3 opacity-70" aria-hidden="true" />
                </Link>
              ),
            )}
          </div>
        ) : (
          <span className="text-xs text-text-muted">Sin préstamos activos</span>
        )}
      </div>

      <div className="min-w-0 space-y-1">
        <span className="block text-xs font-semibold text-text-muted lg:hidden">
          Retirado / Sobrante
        </span>
        {isSkipped ? (
          <p className="text-xs font-semibold text-text-muted">— Sin cobro</p>
        ) : canQuickCollect ? (
          <>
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
              placeholder="Le llegó (RD$)"
              value={withdrawnText}
            />
            {inlineError ? (
              <p className="text-xs font-semibold text-state-danger">{inlineError}</p>
            ) : withdrawnNum > 0 ? (
              inlinePreview.exceedsWithdrawn ? (
                <p className="text-xs font-semibold text-state-danger">
                  No cubre el total a cobrar
                </p>
              ) : inlinePreview.changeAmount > 0 ? (
                <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                  Sobrante <ScaledMoney decimals={0} value={inlinePreview.changeAmount} />
                </p>
              ) : (
                <p className="text-xs font-semibold text-state-success">Monto exacto</p>
              )
            ) : null}
          </>
        ) : (
          <div className="space-y-0.5 text-xs">
            <p className="font-bold text-text-primary">
              Retirado <ScaledMoney decimals={0} value={client.withdrawnInRun} />
            </p>
            {client.pendingChangeInRun > 0 ? (
              <p className="font-bold text-amber-700 dark:text-amber-300">
                Sobrante <ScaledMoney decimals={0} value={client.pendingChangeInRun} />
              </p>
            ) : client.deliveredChangeInRun > 0 ? (
              <p className="inline-flex items-center gap-1 font-bold text-state-success">
                <Check className="size-3.5" aria-hidden="true" />
                Entregado <ScaledMoney decimals={0} value={client.deliveredChangeInRun} />
              </p>
            ) : (
              <p className="text-text-secondary">
                Cobrado <ScaledMoney decimals={0} value={client.appliedInRun} />
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-start gap-1.5 lg:justify-end">
        {isSkipped ? (
          <button
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-muted-ui px-3.5 text-xs font-bold text-text-primary transition hover:bg-surface-subtle disabled:opacity-60"
            disabled={unskipping}
            onClick={() => void handleUnskip()}
            type="button"
          >
            {unskipping ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Undo2 className="size-3.5" />
            )}
            Deshacer
          </button>
        ) : (
          <>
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
            ) : canQuickCollect && withdrawnNum > 0 ? (
              <>
                <button
                  className="inline-flex h-9 items-center gap-1 rounded-full bg-primary px-3.5 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:opacity-50"
                  disabled={savingInline || inlinePreview.exceedsWithdrawn}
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
                  className="inline-flex h-9 items-center rounded-full border border-border-soft bg-card px-2.5 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
                  onClick={() => onOpenDetailModal(client)}
                  type="button"
                >
                  Más
                </button>
              </>
            ) : canQuickCollect && singleLoan ? (
              <>
                <Link
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
                  href={`/prestamos/cobrar?loanId=${singleLoan.id}`}
                >
                  <Banknote className="size-3.5" />
                  Cobrar
                </Link>
                <button
                  className="inline-flex h-9 items-center rounded-full border border-border-soft bg-card px-3 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
                  onClick={() => onOpenDetailModal(client)}
                  type="button"
                >
                  Retiro
                </button>
              </>
            ) : (
              <button
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
                onClick={() => onOpenDetailModal(client)}
                type="button"
              >
                <Banknote className="size-3.5" />
                {client.activeLoans.length > 1 ? 'Cobrar juntos' : 'Registrar retiro'}
              </button>
            )}
            {canSkip ? (
              <button
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-muted-ui px-3 text-xs font-semibold text-text-muted transition hover:bg-surface-subtle hover:text-text-primary disabled:opacity-60"
                disabled={skipping}
                onClick={() => void handleSkip()}
                title="Marcar que no pagó este mes (pasar raya)"
                type="button"
              >
                {skipping ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Ban className="size-3.5" />
                )}
                No pagó
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

function PendingChangeRow({
  rowNumber,
  entry,
  onDeliver,
}: {
  rowNumber: number;
  entry: PayrollEntryItem;
  onDeliver: (entry: PayrollEntryItem) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="w-7 shrink-0 text-xs font-bold text-text-muted tabular-nums">
          {rowNumber}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-text-primary">{entry.clientName}</p>
          <p className="mt-0.5 text-xs text-text-muted">
            {entry.runTitle ?? 'Jornada de nómina'} ·{' '}
            <span className="font-mono">{formatCardLabel(entry.bankSnapshot, entry.cardLast4Snapshot)}</span>
          </p>
        </div>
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

function AddPayrollClientDialog({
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

export function PayrollWorkbenchPage() {
  const [runs, setRuns] = useState<PayrollRunSummary[]>(() => readClientCache<PayrollRunSummary[]>('payroll:runs')?.data ?? []);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(() => runs.find((run) => run.status === 'OPEN')?.id ?? runs[0]?.id ?? null);
  const selectedRunRef = useRef(selectedRunId);
  const detailVersion = useRef(0);
  useEffect(() => { selectedRunRef.current = selectedRunId; }, [selectedRunId]);
  const [failedRunId, setFailedRunId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PayrollRunDetail | null>(() => selectedRunId ? readClientCache<PayrollRunDetail>(`payroll:run:${selectedRunId}`)?.data ?? null : null);
  const [pendingChanges, setPendingChanges] = useState<PayrollEntryItem[]>(() => readClientCache<PayrollEntryItem[]>('payroll:pending')?.data ?? []);
  const [portfolios, setPortfolios] = useState<PortfolioItem[]>(() => readClientCache<PortfolioItem[]>('portfolios')?.data ?? []);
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
      writeClientCache('portfolios', portfolioData, 60_000);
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
  }, [selectedRunId]);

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
