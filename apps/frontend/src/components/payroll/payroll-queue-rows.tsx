'use client';

import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import Link from 'next/link';
import {
  ArrowUpRight,
  Ban,
  Banknote,
  Check,
  CreditCard,
  FileText,
  HandCoins,
  KeyRound,
  Landmark,
  Loader2,
  MoreHorizontal,
  Plus,
  Printer,
  ScanLine,
  Undo2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  ClientCardSummary,
  PayrollEntryItem,
  PayrollQueueClient,
} from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { actionMotionClass } from '@/components/ui/visual-system';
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

const ACCENT_STRIPE_BY_STATUS: Record<PayrollQueueClient['rowStatus'], string> = {
  PENDING_COLLECTION: 'bg-sky-500',
  PENDING_CHANGE: 'bg-amber-400',
  COMPLETED: 'bg-action-primary',
  SKIPPED: 'bg-border-strong-ui',
};

const AVATAR_TONE_BY_STATUS: Record<PayrollQueueClient['rowStatus'], string> = {
  PENDING_COLLECTION: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  PENDING_CHANGE: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  COMPLETED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  SKIPPED: 'bg-surface-muted-ui text-text-muted',
};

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
  onViewReceipts,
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
  onViewReceipts?: (client: PayrollQueueClient) => void;
}) {
  const cards = client.cards.filter((card) => card.active !== false);
  const status = STATUS_VISUALS[client.rowStatus];
  const hasPartialProgress = client.rowStatus === 'PENDING_COLLECTION' && client.appliedInRun > 0;
  const unpaidLoans = client.activeLoans.filter((loan) => !loan.coveredInRun && loan.balance > 0);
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
  const deliveredEntry =
    [...client.entries].reverse().find((entry) => entry.changeStatus === 'DELIVERED') ?? null;
  const receiptEntry =
    [...client.entries]
      .filter((entry) => entry.paymentIds.length > 0)
      .sort(
        (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
      )[0] ?? null;
  const receiptCount = receiptEntry?.paymentIds.length ?? 0;
  const receiptsLabel = receiptCount > 1 ? `Recibos (${receiptCount})` : 'Recibos';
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
  const canAddCardInMenu = cards.length === 0;
  const showCompletedReceiptsPrimary =
    client.rowStatus === 'COMPLETED' && !deliveredEntry && receiptCount > 0 && onViewReceipts != null;
  const showMenuReceipts =
    receiptCount > 0 && onViewReceipts != null && !showCompletedReceiptsPrimary;
  const showMenuHandover = showCompletedReceiptsPrimary;
  const hasMenuItems =
    (client.rowStatus === 'PENDING_COLLECTION' && (canSkip || canAddCardInMenu)) ||
    (client.rowStatus === 'PENDING_CHANGE' &&
      (showMenuReceipts || canVoidCurrent || canAddCardInMenu)) ||
    (client.rowStatus === 'COMPLETED' &&
      (showMenuReceipts || showMenuHandover || canVoidCurrent || canAddCardInMenu));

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
    <article
      className={`relative rounded-panel border border-border-soft/60 bg-card shadow-card transition-all duration-150 hover:border-border-strong-ui/70 hover:shadow-md dark:border-white/8 dark:ring-1 dark:ring-white/5 motion-reduce:transition-none ${
        isSkipped ? 'opacity-80' : ''
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-4 left-2.5 w-1 rounded-full ${ACCENT_STRIPE_BY_STATUS[client.rowStatus]}`}
      />

      <div className={`grid ${QUEUE_GRID}`}>
        {/* Zone 1 — Client Identity, Status & Card */}
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${AVATAR_TONE_BY_STATUS[client.rowStatus]}`}
          >
            {getInitials(client)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                className={`truncate text-[14.5px] font-bold leading-tight transition ${
                  isSkipped
                    ? 'text-text-muted line-through'
                    : 'text-text-primary hover:text-primary hover:underline'
                }`}
                href={`/clientes/${client.clientId}`}
                title={clientFullName(client)}
              >
                {clientFullName(client)}
              </Link>
              <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-text-muted tabular-nums">
                N.º {rowNumber}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold leading-none ${status.className}`}
              >
                {status.label}
              </span>
              {cards.length > 0 ? (
                cards.map((card) => (
                  <span className="inline-flex min-w-0 items-center gap-1 rounded-full bg-sky-50 px-2 py-1 dark:bg-sky-500/10" key={card.id}>
                    <CreditCard
                      aria-hidden="true"
                      className="size-3 shrink-0 text-text-muted"
                    />
                    <span
                      className={`truncate text-[11px] font-semibold tabular-nums ${
                        isSkipped ? 'text-text-muted line-through' : 'text-text-secondary'
                      }`}
                      title={formatCardLabel(card.bank, card.last4)}
                    >
                      {formatCardLabel(card.bank, card.last4)}
                    </span>
                    {card.hasPin ? (
                      <button
                        aria-label={`Ver PIN de ${formatCardLabel(card.bank, card.last4)}`}
                        className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-primary-soft px-1.5 text-[10.5px] font-bold text-primary hover:bg-action-primary-hover hover:text-action-foreground ${actionMotionClass}`}
                        onClick={() => onRevealPin(client, card)}
                        type="button"
                      >
                        <KeyRound className="size-2.5" aria-hidden="true" />
                        Ver PIN
                      </button>
                    ) : null}
                  </span>
                ))
              ) : (
                <button
                  className={`inline-flex items-center gap-1 rounded-full border border-dashed border-border-strong-ui bg-card px-2 py-0.5 text-[11px] font-semibold text-text-secondary hover:border-primary hover:text-primary ${actionMotionClass}`}
                  onClick={() => onAddCard(client)}
                  type="button"
                >
                  <Plus className="size-3" aria-hidden="true" /> Tarjeta
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Zone 2 — A cobrar & Dual Loan Pills */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">A cobrar</span>
            <ScaledMoney
              className={`text-[16px] font-extrabold leading-tight tabular-nums ${
                isSkipped ? 'text-text-muted' : 'text-text-primary'
              }`}
              decimals={0}
              prefixClassName={MONEY_PREFIX_CLASS}
              value={displayTotal}
            />
            {hasPartialProgress ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-state-success-bg px-1.5 py-0.5 text-[10.5px] font-semibold leading-none text-state-success tabular-nums">
                Cobrado{' '}
                <ScaledMoney
                  decimals={0}
                  prefixClassName={MONEY_PREFIX_CLASS}
                  value={client.appliedInRun}
                />
              </span>
            ) : null}
          </div>
          {client.activeLoans.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {client.activeLoans.map((loan) => {
                const isPaidLoan = loan.status === 'PAID';
                const covered = loan.coveredInRun || isPaidLoan;
                const amount = covered
                  ? loan.paidInRun > 0
                    ? loan.paidInRun
                    : loan.nextInstallmentAmount
                  : Number(loan.nextInstallmentAmount || loan.balance);
                const chipClass = covered
                  ? 'border-state-success/30 bg-state-success-bg text-state-success'
                  : hasPartialProgress
                    ? 'border-amber-300/70 bg-amber-100 text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200'
                    : `border-border-soft bg-surface-subtle/80 ${
                        isSkipped ? 'text-text-muted' : 'text-text-primary'
                      }`;
                const linkHoverClass = covered
                  ? 'hover:bg-state-success/10'
                  : hasPartialProgress
                    ? 'hover:bg-amber-400/20'
                    : 'hover:bg-primary-soft hover:text-primary';
                return (
                  <span
                    className={`inline-flex items-center rounded-full border p-px text-[10.5px] font-semibold leading-none ${chipClass}`}
                    key={loan.id}
                  >
                    <Link
                      className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 transition ${linkHoverClass}`}
                      href={`/prestamos/${loan.id}?from=nomina`}
                      title={`Ver préstamo #${loan.loanNumber}${covered ? ' · Pagado' : ''}`}
                    >
                      {covered ? <Check className="size-2.5" aria-hidden="true" /> : null}
                      <span className="font-mono font-bold">#{loan.loanNumber}</span>
                    </Link>
                    <Link
                      className={`inline-flex items-center gap-0.5 rounded-r-full border-l border-current/15 px-1.5 py-0.5 tabular-nums transition ${linkHoverClass}`}
                      href={`/prestamos/cobrar?loanId=${loan.id}&from=nomina`}
                      title={`Abrir cobro del préstamo #${loan.loanNumber}`}
                    >
                      <ScaledMoney
                        decimals={0}
                        prefixClassName={MONEY_PREFIX_CLASS}
                        value={amount}
                      />
                      <ArrowUpRight className="size-2.5 opacity-70" aria-hidden="true" />
                    </Link>
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="mt-1 text-[11px] text-text-muted">Sin préstamos activos</p>
          )}
        </div>

        {/* Zone 3 — Middle Financial Context */}
        <div className="min-w-0">
          {isSkipped ? (
            <p className="rounded-2xl bg-surface-subtle/75 px-3.5 py-2.5 text-xs font-semibold text-text-muted">— Sin cobro</p>
          ) : canQuickCollect ? (
            <div className="space-y-1.5">
              {client.voucherDraft ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[10.5px] font-bold text-primary tabular-nums">
                    <ScanLine className="size-3" aria-hidden="true" />
                    {client.voucherDraft.scanCount > 1
                      ? `${client.voucherDraft.scanCount} vouchers`
                      : 'Voucher escaneado'}
                  </span>
                  {onClearVoucherDraft ? (
                    <button
                      aria-label="Quitar monto escaneado"
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted-ui hover:text-text-primary disabled:opacity-50 ${actionMotionClass}`}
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
              <div className="relative flex w-full items-center">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 text-xs font-semibold text-text-muted"
                >
                  RD$
                </span>
                <input
                  aria-label={`Monto retirado de ${clientFullName(client)}`}
                  className="h-10 w-full rounded-2xl border border-border-soft bg-surface-subtle pl-11 pr-3.5 text-sm font-semibold text-text-primary tabular-nums outline-none transition placeholder:font-normal placeholder:text-text-muted focus:border-primary/50 focus:bg-card focus:ring-2 focus:ring-primary/15"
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
                  placeholder="¿Cuánto le llegó?"
                  value={effectiveWithdrawnText}
                />
              </div>
              <div className="mt-1.5 flex min-h-6 flex-wrap items-center justify-between gap-2 px-1" aria-live="polite">
                {inlineError ? (
                  <p className="text-xs font-semibold text-state-danger">{inlineError}</p>
                ) : withdrawnNum > 0 ? (
                  inlinePreview.exceedsWithdrawn ? (
                    <>
                      <p className="text-[11px] font-semibold text-amber-700 tabular-nums dark:text-amber-300">
                        {`Faltan ${formatDop(deficit, { decimals: 2, space: true })}`}
                      </p>
                      <button
                        className={`inline-flex h-7 items-center gap-1 rounded-full bg-amber-400/20 px-2.5 text-[11px] font-bold text-amber-800 hover:bg-amber-400/30 disabled:opacity-50 dark:text-amber-300 ${actionMotionClass}`}
                        disabled={savingInline}
                        onClick={() => void submitPartial()}
                        type="button"
                      >
                        {savingInline ? (
                          <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <HandCoins className="size-3" aria-hidden="true" />
                        )}
                        Aplicar parcial
                      </button>
                    </>
                  ) : inlinePreview.changeAmount > 0 ? (
                    <p className="text-xs font-bold text-amber-700 tabular-nums dark:text-amber-300">
                      {`Sobran ${formatDop(inlinePreview.changeAmount, { decimals: 2, space: true })}`}
                    </p>
                  ) : (
                    <p className="text-xs font-semibold text-state-success">Exacto</p>
                  )
                ) : totalToCollect > 0 ? (
                  <button
                    className={`inline-flex items-center rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary-border tabular-nums disabled:opacity-50 ${actionMotionClass}`}
                    disabled={savingInline}
                    onClick={() => {
                      setUserEditedWithdrawn(true);
                      setWithdrawnText(formatCurrencyInput(String(totalToCollect)));
                      setInlineError('');
                    }}
                    title="Rellenar monto exacto"
                    type="button"
                  >
                    {`Usar monto exacto: ${formatDop(totalToCollect, { decimals: 0, space: true })}`}
                  </button>
                ) : null}
              </div>
            </div>
          ) : collectedOutsidePayroll ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50/70 px-3.5 py-2.5 dark:bg-emerald-500/10">
              <div className="min-w-0">
                <p className="flex items-center gap-1 text-[11px] font-medium text-text-secondary">
                  <Landmark className="size-3 shrink-0" aria-hidden="true" />
                  Pagado fuera de nómina
                </p>
                <ScaledMoney
                  className="mt-0.5 block text-[15px] font-extrabold text-text-primary tabular-nums"
                  decimals={0}
                  prefixClassName={MONEY_PREFIX_CLASS}
                  value={client.externalAppliedInRun}
                />
              </div>
              {extraAmount > 0 ? (
                <span className="inline-flex shrink-0 items-center rounded-full bg-violet-100 px-2 py-0.5 text-[10.5px] font-semibold text-violet-700 tabular-nums dark:bg-violet-500/15 dark:text-violet-300">
                  Extra +{formatDop(extraAmount, { decimals: 0, space: true })}
                </span>
              ) : null}
            </div>
          ) : (
            <div className="rounded-2xl bg-surface-subtle/75 px-3 py-2 dark:bg-white/[0.04]">
              <div className={`grid gap-2 tabular-nums ${client.pendingChangeInRun > 0 || client.deliveredChangeInRun > 0 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <div className="min-w-0">
                  <p className="text-[10.5px] font-medium text-text-muted">Retirado</p>
                  <ScaledMoney
                    className="mt-0.5 block text-[13px] font-bold text-text-primary"
                    decimals={0}
                    prefixClassName={MONEY_PREFIX_CLASS}
                    value={client.withdrawnInRun}
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[10.5px] font-medium text-text-muted">Cobrado</p>
                  <ScaledMoney
                    className="mt-0.5 block text-[13px] font-bold text-text-primary"
                    decimals={0}
                    prefixClassName={MONEY_PREFIX_CLASS}
                    value={client.appliedInRun}
                  />
                </div>
                {client.pendingChangeInRun > 0 ? (
                  <div className="min-w-0">
                    <p className="text-[10.5px] font-bold text-amber-700 dark:text-amber-300">Sobrante</p>
                    <ScaledMoney
                      className="mt-0.5 block text-[13px] font-extrabold text-amber-700 dark:text-amber-300"
                      decimals={0}
                      prefixClassName={MONEY_PREFIX_CLASS}
                      value={client.pendingChangeInRun}
                    />
                  </div>
                ) : client.deliveredChangeInRun > 0 ? (
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-[10.5px] font-bold text-state-success">
                      <Check className="size-3 shrink-0" aria-hidden="true" />
                      Entregado
                    </p>
                    <ScaledMoney
                      className="mt-0.5 block text-[13px] font-extrabold text-state-success"
                      decimals={0}
                      prefixClassName={MONEY_PREFIX_CLASS}
                      value={client.deliveredChangeInRun}
                    />
                  </div>
                ) : null}
              </div>
              {extraAmount > 0 ? (
                <div className="mt-1.5 flex items-center">
                  <span className="inline-flex items-center rounded-full bg-violet-100 px-2 py-0.5 text-[10.5px] font-semibold text-violet-700 tabular-nums dark:bg-violet-500/15 dark:text-violet-300">
                    Extra +{formatDop(extraAmount, { decimals: 0, space: true })}
                  </span>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* Zone 4 — Clean Actions + Radix DropdownMenu */}
        <div className="flex flex-col items-start gap-1 lg:items-end">
          <div className="flex flex-wrap items-center justify-start gap-1.5 lg:flex-nowrap lg:justify-end">
            {isSkipped ? (
              <button
                className={`inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-surface-muted-ui px-3.5 text-xs font-bold text-text-primary hover:bg-surface-subtle disabled:opacity-60 ${actionMotionClass}`}
                disabled={unskipping}
                onClick={() => void handleUnskip()}
                type="button"
              >
                {unskipping ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Undo2 className="size-3.5" aria-hidden="true" />
                )}
                Deshacer
              </button>
            ) : voidConfirming ? (
              <span className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-border-soft bg-surface-subtle px-2.5 text-xs font-semibold">
                <span className="text-text-secondary">¿Anular?</span>
                <button
                  className={`inline-flex h-6 items-center rounded-full bg-state-danger px-2.5 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50 ${actionMotionClass}`}
                  disabled={voiding}
                  onClick={() => void handleVoidEntry()}
                  type="button"
                >
                  {voiding ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : 'Sí'}
                </button>
                <button
                  className={`inline-flex h-6 items-center rounded-full border border-border-soft bg-card px-2.5 text-[11px] font-semibold text-text-secondary hover:bg-surface-subtle disabled:opacity-50 ${actionMotionClass}`}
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
              <>
                {client.rowStatus === 'PENDING_CHANGE' ? (
                  <button
                    className={`inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-amber-400 px-3.5 text-xs font-bold text-amber-950 shadow-sm hover:bg-amber-300 ${actionMotionClass}`}
                    onClick={() => onAction(client)}
                    type="button"
                  >
                    <HandCoins className="size-3.5" aria-hidden="true" />
                    Entregar sobrante
                  </button>
                ) : client.rowStatus === 'COMPLETED' ? (
                  showCompletedReceiptsPrimary && onViewReceipts ? (
                    <button
                      className={`inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-primary-soft px-3.5 text-xs font-bold text-primary hover:bg-action-primary-hover hover:text-action-foreground ${actionMotionClass}`}
                      onClick={() => onViewReceipts(client)}
                      type="button"
                    >
                      <FileText className="size-3.5" aria-hidden="true" />
                      {receiptsLabel}
                    </button>
                  ) : (
                    <button
                      className={`inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-primary-soft px-3.5 text-xs font-bold text-primary hover:bg-action-primary-hover hover:text-action-foreground ${actionMotionClass}`}
                      onClick={() => onAction(client)}
                      type="button"
                    >
                      <Printer className="size-3.5" aria-hidden="true" />
                      Comprobante
                    </button>
                  )
                ) : canQuickCollect && withdrawnNum > 0 ? (
                  <>
                    <button
                      className={`inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-action-primary px-4 text-xs font-bold text-action-foreground shadow-action hover:bg-action-primary-hover disabled:opacity-50 ${actionMotionClass}`}
                      disabled={savingInline || inlinePreview.exceedsWithdrawn}
                      onClick={() => void submitInline()}
                      type="button"
                    >
                      {savingInline ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Check className="size-3.5" aria-hidden="true" />
                      )}
                      Cobrar
                    </button>
                    <button
                      aria-label={`Abrir detalle de cobro de ${clientFullName(client)}`}
                      className={`inline-flex h-9 shrink-0 whitespace-nowrap items-center rounded-full border border-border-soft bg-card px-3 text-xs font-semibold text-text-secondary hover:bg-surface-subtle hover:text-text-primary ${actionMotionClass}`}
                      onClick={() => onOpenDetailModal(client)}
                      type="button"
                    >
                      Más
                    </button>
                  </>
                ) : (
                  <button
                    className={`inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-action-primary px-4 text-xs font-bold text-action-foreground shadow-action hover:bg-action-primary-hover ${actionMotionClass}`}
                    onClick={() => onOpenDetailModal(client)}
                    type="button"
                  >
                    <Banknote className="size-3.5" aria-hidden="true" />
                    Cobrar
                  </button>
                )}

                {hasMenuItems ? (
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                      <button
                        aria-label={`Más opciones para ${clientFullName(client)}`}
                        className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-border-soft bg-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary disabled:opacity-50 ${actionMotionClass}`}
                        disabled={skipping || voiding}
                        type="button"
                      >
                        {skipping || voiding ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <MoreHorizontal className="size-4" aria-hidden="true" />
                        )}
                      </button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                      <DropdownMenu.Content
                        align="end"
                        sideOffset={6}
                        className="z-50 min-w-44 overflow-hidden rounded-[20px] border border-border-soft bg-card p-1.5 shadow-modal"
                      >
                        {showMenuReceipts && onViewReceipts ? (
                          <DropdownMenu.Item
                            className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none transition hover:bg-surface-subtle hover:text-text-primary focus:bg-surface-subtle focus:text-text-primary"
                            onSelect={() => onViewReceipts(client)}
                          >
                            <FileText className="size-3.5" aria-hidden="true" />
                            {receiptsLabel}
                          </DropdownMenu.Item>
                        ) : null}

                        {showMenuHandover ? (
                          <DropdownMenu.Item
                            className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none transition hover:bg-surface-subtle hover:text-text-primary focus:bg-surface-subtle focus:text-text-primary"
                            onSelect={() => onAction(client)}
                          >
                            <Printer className="size-3.5" aria-hidden="true" />
                            Comprobante
                          </DropdownMenu.Item>
                        ) : null}

                        {canSkip ? (
                          <DropdownMenu.Item
                            className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none transition hover:bg-surface-subtle hover:text-text-primary focus:bg-surface-subtle focus:text-text-primary"
                            onSelect={() => void handleSkip()}
                            title="Marcar que no pagó este mes (pasar raya)"
                          >
                            <Ban className="size-3.5" aria-hidden="true" />
                            No pagó
                          </DropdownMenu.Item>
                        ) : null}

                        {canAddCardInMenu ? (
                          <DropdownMenu.Item
                            className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none transition hover:bg-surface-subtle hover:text-text-primary focus:bg-surface-subtle focus:text-text-primary"
                            onSelect={() => onAddCard(client)}
                          >
                            <CreditCard className="size-3.5" aria-hidden="true" />
                            Agregar tarjeta
                          </DropdownMenu.Item>
                        ) : null}

                        {canVoidCurrent ? (
                          <DropdownMenu.Item
                            className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-state-danger outline-none transition hover:bg-state-danger-bg focus:bg-state-danger-bg"
                            onSelect={() => {
                              setVoidConfirming(true);
                              setVoidError('');
                            }}
                            title="Anular el cobro registrado en esta jornada"
                          >
                            <Undo2 className="size-3.5" aria-hidden="true" />
                            Deshacer cobro
                          </DropdownMenu.Item>
                        ) : null}
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                ) : null}
              </>
            )}
          </div>
          {voidError ? (
            <span className="text-xs font-semibold text-state-danger lg:text-right">
              {voidError}
            </span>
          ) : null}
        </div>
      </div>
    </article>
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
    <article className="relative rounded-panel border border-border-soft/60 bg-card px-4 py-3.5 pl-6 shadow-card transition-all duration-150 hover:border-border-strong-ui/70 hover:shadow-md dark:border-white/8 dark:ring-1 dark:ring-white/5 motion-reduce:transition-none">
      <span
        aria-hidden="true"
        className="absolute inset-y-4 left-2.5 w-1 rounded-full bg-amber-400"
      />
      <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_236px] lg:gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-extrabold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
            <HandCoins className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <p className="truncate text-[14.5px] font-bold text-text-primary">{entry.clientName}</p>
              <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 tabular-nums dark:bg-amber-500/15 dark:text-amber-300">
                N.º {rowNumber}
              </span>
            </div>
            <p className="mt-1.5 truncate text-[11px] text-text-muted">
              {entry.runTitle ?? 'Jornada de nómina'} ·{' '}
              <span className="font-semibold tabular-nums">
                {formatCardLabel(entry.bankSnapshot, entry.cardLast4Snapshot)}
              </span>
            </p>
          </div>
        </div>
        <div className="rounded-2xl bg-surface-subtle/75 px-3 py-2 dark:bg-white/[0.04]">
          <div className="grid grid-cols-3 gap-2 tabular-nums">
            <div className="min-w-0">
              <p className="text-[10.5px] font-medium text-text-muted">Retirado</p>
              <ScaledMoney
                className="mt-0.5 block text-[13px] font-bold text-text-primary"
                decimals={0}
                prefixClassName={MONEY_PREFIX_CLASS}
                value={entry.withdrawnAmount}
              />
            </div>
            <div className="min-w-0">
              <p className="text-[10.5px] font-medium text-text-muted">Cobrado</p>
              <ScaledMoney
                className="mt-0.5 block text-[13px] font-bold text-text-primary"
                decimals={0}
                prefixClassName={MONEY_PREFIX_CLASS}
                value={entry.appliedTotal}
              />
            </div>
            <div className="min-w-0">
              <p className="text-[10.5px] font-bold text-amber-700 dark:text-amber-300">Sobrante</p>
              <ScaledMoney
                className="mt-0.5 block text-[13px] font-extrabold text-amber-700 dark:text-amber-300"
                decimals={0}
                prefixClassName={MONEY_PREFIX_CLASS}
                value={entry.changeAmount}
              />
            </div>
          </div>
        </div>
        <div className="flex items-center lg:justify-end">
          <button
            className={`inline-flex h-9 items-center gap-1.5 rounded-full bg-amber-400 px-3.5 text-xs font-bold text-amber-950 shadow-sm hover:bg-amber-300 ${actionMotionClass}`}
            onClick={() => onDeliver(entry)}
            type="button"
          >
            <HandCoins className="size-3.5" aria-hidden="true" />
            Entregar sobrante
          </button>
        </div>
      </div>
    </article>
  );
}
