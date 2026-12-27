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
  ScanLine,
  Undo2,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type {
  ClientCardSummary,
  PayrollEntryItem,
  PayrollQueueClient,
} from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { formatCurrencyInput, formatDop, parseCurrencyInput } from '@/lib/currency';
import {
  allocatePartialPayrollWithdrawal,
  computeWithdrawalPreview,
  formatCardLabel,
} from './payroll.helpers';
import {
  clientFullName,
  getInitials,
  MONEY_PREFIX_CLASS,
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
  canVoidPayments = false,
  onVoidEntry,
  onClearVoucherDraft,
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
  canVoidPayments?: boolean;
  onVoidEntry?: (entry: PayrollEntryItem) => Promise<void>;
  onClearVoucherDraft?: (client: PayrollQueueClient) => Promise<void>;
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
    client.withdrawnInRun <= 0 &&
    client.externalAppliedInRun > 0;
  const extraAmount =
    client.expectedTotal > 0 && client.appliedInRun > client.expectedTotal
      ? Math.round((client.appliedInRun - client.expectedTotal) * 100) / 100
      : 0;
  const latestCollectedEntry =
    [...client.entries]
      .reverse()
      .find(
        (entry) => entry.entryStatus !== 'SKIPPED' && entry.changeStatus !== 'DELIVERED',
      ) ?? null;
  const [withdrawnText, setWithdrawnText] = useState('');
  const [userEditedWithdrawn, setUserEditedWithdrawn] = useState(false);
  const [clearingDraft, setClearingDraft] = useState(false);
  const [savingInline, setSavingInline] = useState(false);
  const [inlineError, setInlineError] = useState('');
  const [skipping, setSkipping] = useState(false);
  const [unskipping, setUnskipping] = useState(false);
  const [voidConfirming, setVoidConfirming] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [voidError, setVoidError] = useState('');

  const isSkipped = client.rowStatus === 'SKIPPED';
  const canSkip = runOpen && client.rowStatus === 'PENDING_COLLECTION' && !hasPartialProgress;
  const canQuickCollect =
    runOpen && client.rowStatus === 'PENDING_COLLECTION' && unpaidLoans.length > 0;
  const canVoidCurrent =
    (client.rowStatus === 'COMPLETED' || client.rowStatus === 'PENDING_CHANGE') &&
    latestCollectedEntry != null &&
    runOpen &&
    canVoidPayments &&
    onVoidEntry != null;
  const draftFormatted = client.voucherDraft
    ? formatCurrencyInput(String(client.voucherDraft.amount))
    : '';
  const effectiveWithdrawnText = userEditedWithdrawn
    ? withdrawnText
    : withdrawnText || draftFormatted;
  const withdrawnNum = parseCurrencyInput(effectiveWithdrawnText);
  const inlinePreview = computeWithdrawalPreview(withdrawnNum, { total: totalToCollect });
  const deficit = Math.max(0, Math.round((totalToCollect - withdrawnNum) * 100) / 100);

  async function handleVoidEntry() {
    if (!latestCollectedEntry || !onVoidEntry || voiding) return;
    setVoiding(true);
    setVoidError('');
    try {
      await onVoidEntry(latestCollectedEntry);
      setVoidConfirming(false);
    } catch {
      setVoidError('No se pudo anular');
    } finally {
      setVoiding(false);
    }
  }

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

  async function handleClearDraft() {
    if (!onClearVoucherDraft || clearingDraft || savingInline) return;
    setClearingDraft(true);
    setInlineError('');
    try {
      await onClearVoucherDraft(client);
      setUserEditedWithdrawn(false);
      setWithdrawnText('');
    } catch {
      setInlineError('No se pudo quitar el monto escaneado');
    } finally {
      setClearingDraft(false);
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
        cardId: client.voucherDraft?.cardId ?? cards[0]?.id ?? null,
        withdrawnAmount: withdrawnNum,
        withdrawnDate: batchDate || todayIso(),
        loans: loansPayload,
      });
      setWithdrawnText('');
      setUserEditedWithdrawn(false);
    } catch {
      setInlineError('No se pudo cobrar');
    } finally {
      setSavingInline(false);
    }
  }

  async function submitPartial() {
    if (!canQuickCollect || savingInline) return;
    if (withdrawnNum <= 0) {
      setInlineError('Escribe cuánto llegó');
      return;
    }
    const loansPayload = allocatePartialPayrollWithdrawal(
      withdrawnNum,
      unpaidLoans.map((loan) => ({
        id: loan.id,
        dueAmount: Number(loan.nextInstallmentAmount || loan.balance || 0),
      })),
    );
    if (loansPayload.length === 0) {
      setInlineError('No se pudo aplicar el monto');
      return;
    }
    setSavingInline(true);
    setInlineError('');
    try {
      await onQuickCollect(client, {
        cardId: client.voucherDraft?.cardId ?? cards[0]?.id ?? null,
        withdrawnAmount: withdrawnNum,
        withdrawnDate: batchDate || todayIso(),
        loans: loansPayload,
      });
      setWithdrawnText('');
      setUserEditedWithdrawn(false);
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

      <div className="flex min-w-0 flex-col space-y-1.5 lg:items-end lg:text-right">
        <span className="block text-xs font-semibold text-text-muted lg:hidden">
          Total a cobrar
        </span>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <ScaledMoney
            className={`text-sm font-extrabold tabular-nums ${isSkipped ? 'text-text-muted' : 'text-text-primary'}`}
            decimals={0}
            prefixClassName={MONEY_PREFIX_CLASS}
            value={displayTotal}
          />
          {extraAmount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">
              Extra +{formatDop(extraAmount, { decimals: 0, space: true })}
            </span>
          ) : null}
          {hasPartialProgress ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-state-success-bg px-2 py-0.5 text-xs font-semibold text-state-success tabular-nums">
              Cobrado <ScaledMoney decimals={0} prefixClassName={MONEY_PREFIX_CLASS} value={client.appliedInRun} />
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
            Fuera de nómina
          </span>
        ) : null}
        {client.activeLoans.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 lg:justify-end">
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
                  className="inline-flex items-center gap-1 rounded-full border border-state-success/30 bg-state-success-bg px-2.5 py-1 text-xs font-semibold text-state-success tabular-nums transition hover:border-state-success"
                >
                  <Check className="size-3" aria-hidden="true" />
                  <span className="font-mono font-bold">#{loan.loanNumber} · Pagado</span>
                  <ScaledMoney
                    decimals={0}
                    prefixClassName={MONEY_PREFIX_CLASS}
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
                    prefixClassName={MONEY_PREFIX_CLASS}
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

      <div className="flex min-w-0 flex-col space-y-1 lg:items-end lg:text-right">
        <span className="block text-xs font-semibold text-text-muted lg:hidden">
          Retirado / Sobrante
        </span>
        {isSkipped ? (
          <p className="text-xs font-semibold text-text-muted">— Sin cobro</p>
        ) : canQuickCollect ? (
          <>
            {client.voucherDraft ? (
              <div className="flex items-center justify-between gap-1.5 lg:justify-end">
                <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary tabular-nums">
                  <ScanLine className="size-3" aria-hidden="true" />
                  {client.voucherDraft.scanCount > 1
                    ? `${client.voucherDraft.scanCount} vouchers`
                    : 'Voucher escaneado'}
                </span>
                {onClearVoucherDraft ? (
                  <button
                    aria-label="Quitar monto escaneado"
                    className="flex size-5 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:bg-surface-muted-ui hover:text-text-primary disabled:opacity-50"
                    disabled={clearingDraft || savingInline}
                    onClick={() => void handleClearDraft()}
                    title="Quitar monto escaneado"
                    type="button"
                  >
                    {clearingDraft ? (
                      <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <X className="size-3" aria-hidden="true" />
                    )}
                  </button>
                ) : null}
              </div>
            ) : null}
            <input
              aria-label={`Monto retirado de ${clientFullName(client)}`}
              className="h-9 w-full rounded-xl border border-border-soft bg-surface-subtle px-2.5 text-right text-xs font-bold text-text-primary tabular-nums outline-none transition placeholder:font-normal placeholder:text-text-muted focus:border-primary/50 focus:bg-card focus:ring-2 focus:ring-primary/15"
              disabled={savingInline}
              inputMode="decimal"
              onChange={(event) => {
                setUserEditedWithdrawn(true);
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
              value={effectiveWithdrawnText}
            />
            {totalToCollect > 0 && !effectiveWithdrawnText.trim() ? (
              <button
                className="inline-flex h-7 items-center gap-1 self-start rounded-full bg-primary-soft px-2.5 text-xs font-bold text-primary tabular-nums transition hover:bg-primary hover:text-text-inverse disabled:opacity-50 lg:self-end"
                disabled={savingInline}
                onClick={() => {
                  setUserEditedWithdrawn(true);
                  setWithdrawnText(formatCurrencyInput(String(totalToCollect)));
                  setInlineError('');
                }}
                title="Rellenar monto exacto"
                type="button"
              >
                {`= ${formatDop(totalToCollect, { decimals: 0, space: true })}`}
              </button>
            ) : null}
            {inlineError ? (
              <p className="text-xs font-semibold text-state-danger">{inlineError}</p>
            ) : withdrawnNum > 0 ? (
              inlinePreview.exceedsWithdrawn ? (
                <div className="space-y-1.5 lg:flex lg:flex-col lg:items-end">
                  <p className="text-xs font-bold text-amber-700 tabular-nums dark:text-amber-300">
                    {`Faltan ${formatDop(deficit, { decimals: 2, space: true })}`}
                  </p>
                  <button
                    className="inline-flex h-7 items-center gap-1 rounded-full bg-amber-400/20 px-2.5 text-xs font-bold text-amber-800 transition hover:bg-amber-400/30 disabled:opacity-50 dark:text-amber-300"
                    disabled={savingInline}
                    onClick={() => void submitPartial()}
                    type="button"
                  >
                    {savingInline ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <HandCoins className="size-3" />
                    )}
                    Aplicar parcial
                  </button>
                </div>
              ) : inlinePreview.changeAmount > 0 ? (
                <p className="text-xs font-bold text-amber-700 tabular-nums dark:text-amber-300">
                  {`Sobran ${formatDop(inlinePreview.changeAmount, { decimals: 2, space: true })}`}
                </p>
              ) : (
                <p className="text-xs font-semibold text-state-success">Exacto</p>
              )
            ) : null}
          </>
        ) : collectedOutsidePayroll ? (
          <div className="space-y-0.5 text-xs">
            <p className="font-bold text-text-primary">
              Pagado fuera{' '}
              <ScaledMoney
                decimals={0}
                prefixClassName={MONEY_PREFIX_CLASS}
                value={client.externalAppliedInRun}
              />
            </p>
          </div>
        ) : (
          <div className="space-y-0.5 text-xs">
            <p className="font-bold text-text-primary">
              Retirado{' '}
              <ScaledMoney
                decimals={0}
                prefixClassName={MONEY_PREFIX_CLASS}
                value={client.withdrawnInRun}
              />
            </p>
            {client.pendingChangeInRun > 0 ? (
              <p className="font-bold text-amber-700 tabular-nums dark:text-amber-300">
                Sobrante{' '}
                <ScaledMoney
                  decimals={0}
                  prefixClassName={MONEY_PREFIX_CLASS}
                  value={client.pendingChangeInRun}
                />
              </p>
            ) : client.deliveredChangeInRun > 0 ? (
              <p className="inline-flex items-center gap-1 font-bold text-state-success tabular-nums">
                <Check className="size-3.5" aria-hidden="true" />
                Entregado{' '}
                <ScaledMoney
                  decimals={0}
                  prefixClassName={MONEY_PREFIX_CLASS}
                  value={client.deliveredChangeInRun}
                />
              </p>
            ) : (
              <p className="text-text-secondary tabular-nums">
                Cobrado{' '}
                <ScaledMoney
                  decimals={0}
                  prefixClassName={MONEY_PREFIX_CLASS}
                  value={client.appliedInRun}
                />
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
                {totalToCollect > 0
                  ? `Cobrar ${formatDop(totalToCollect, { decimals: 0, space: true })}`
                  : 'Cobrar'}
              </button>
            )}
            {canVoidCurrent ? (
              voidConfirming ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-2 py-1 text-xs font-semibold">
                  <span className="text-text-secondary">¿Anular?</span>
                  <button
                    className="inline-flex h-7 items-center rounded-full bg-state-danger px-2.5 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-50"
                    disabled={voiding}
                    onClick={() => void handleVoidEntry()}
                    type="button"
                  >
                    {voiding ? <Loader2 className="size-3 animate-spin" /> : 'Sí'}
                  </button>
                  <button
                    className="inline-flex h-7 items-center rounded-full border border-border-soft bg-card px-2.5 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle disabled:opacity-50"
                    disabled={voiding}
                    onClick={() => {
                      setVoidConfirming(false);
                      setVoidError('');
                    }}
                    type="button"
                  >
                    No
                  </button>
                </span>
              ) : (
                <button
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3 text-xs font-semibold text-text-secondary transition hover:border-state-danger/40 hover:bg-state-danger-bg hover:text-state-danger disabled:opacity-60"
                  disabled={voiding}
                  onClick={() => {
                    setVoidConfirming(true);
                    setVoidError('');
                  }}
                  title="Anular el cobro registrado en esta jornada"
                  type="button"
                >
                  <Undo2 className="size-3.5" />
                  Deshacer
                </button>
              )
            ) : null}
            {voidError ? (
              <span className="w-full text-xs font-semibold text-state-danger lg:text-right">
                {voidError}
              </span>
            ) : null}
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
          <ScaledMoney
            className="font-semibold text-text-primary"
            decimals={0}
            prefixClassName={MONEY_PREFIX_CLASS}
            value={entry.withdrawnAmount}
          />
        </span>
        <span className="flex items-center gap-1.5 text-text-muted">
          Cobrado
          <ScaledMoney
            className="font-semibold text-text-primary"
            decimals={0}
            prefixClassName={MONEY_PREFIX_CLASS}
            value={entry.appliedTotal}
          />
        </span>
        <span className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
          Sobrante
          <ScaledMoney
            className="font-extrabold"
            decimals={0}
            prefixClassName={MONEY_PREFIX_CLASS}
            value={entry.changeAmount}
          />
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
