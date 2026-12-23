'use client';

import Link from 'next/link';
import {
  ArrowUpRight,
  Ban,
  Banknote,
  Check,
  HandCoins,
  KeyRound,
  Loader2,
  Plus,
  Printer,
  Undo2,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type {
  ClientCardSummary,
  PayrollEntryItem,
  PayrollQueueClient,
} from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { formatCurrencyInput, parseCurrencyInput } from '@/lib/currency';
import {
  computeWithdrawalPreview,
  formatCardLabel,
} from './payroll.helpers';
import {
  clientFullName,
  getInitials,
  QUEUE_GRID,
  STATUS_VISUALS,
  todayIso,
} from './payroll-shared';

export function PayrollKpiCard({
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

export function QueueRow({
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

export function PendingChangeRow({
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
