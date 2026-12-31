'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { inferDefaultPaymentMethodForPortfolio, type CashAccountItem } from '@inversiones/shared';
import { getLoan, type LoanDetail, type LoanDetailPayment } from '@/lib/api/loans';
import { getCashAccounts } from '@/lib/api/cash';
import { createPayment, type Payment } from '@/lib/api/payments';
import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';
import { formatLoanCode, getLoanPaymentSequence } from '@/lib/codes';
import { formatCurrencyInput, parseCurrencyInput } from '@/lib/currency';
import { findRecentPayment, isSamePaymentAmount } from '@/lib/recent-payment-guard';
import { toast } from '@/lib/toast';
import { useClientCache } from '@/lib/use-client-cache';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { CountInCashToggle } from '@/components/ui/count-in-cash-toggle';
import {
  RecentPaymentBanner,
  RecentPaymentConfirmModal,
} from '@/components/ui/recent-payment-guard-ui';
import { LoanPaymentReceiptModal } from './loan-payment-receipt-modal';
import {
  DEFAULT_PENDING_GRACE_DAYS,
  getLoanDueBreakdown,
  getNextScheduledAmount,
} from './loan-payment.helpers';

export interface QuickCollectLoanModalProps {
  loanId: string | null;
  open: boolean;
  onClose: () => void;
  onPaymentRecorded?: () => void | Promise<void>;
  advancedHref?: string;
}

const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo' }).format(new Date());
const moneyInput = (amount: number) => formatCurrencyInput(amount.toFixed(2));
const pill =
  'inline-flex min-h-10 items-center justify-center rounded-full px-4 py-2 text-xs font-semibold transition disabled:opacity-50';
const methods = ['Efectivo', 'Depósito bancario', 'Tarjeta de crédito', 'Cheque', 'Otro'];

function errorMessage(error: unknown) {
  const data = (error as { response?: { data?: { message?: unknown } } })?.response?.data;
  return typeof data?.message === 'string'
    ? data.message
    : 'No se pudo confirmar el cobro. Revisa los recibos antes de intentarlo de nuevo.';
}

function asReceipt(payment: Payment): LoanDetailPayment {
  return {
    ...payment,
    paymentMethod: payment.paymentMethod ?? null,
    reference: payment.reference ?? null,
    notes: payment.notes ?? null,
  };
}

export function QuickCollectLoanModal(props: QuickCollectLoanModalProps) {
  if (!props.open || !props.loanId) return null;
  return <QuickCollectLoader key={props.loanId} {...props} loanId={props.loanId} />;
}

function QuickCollectLoader(props: QuickCollectLoanModalProps & { loanId: string }) {
  const sessionId = useId();
  const { data, error, retry } = useClientCache(
    `quick-collect:${props.loanId}:${sessionId}`,
    async () => {
      const [loan, accounts] = await Promise.all([getLoan(props.loanId), getCashAccounts()]);
      return { loan, accounts: accounts.filter((account) => account.active) };
    },
    0,
    'No se pudieron cargar los datos del cobro.',
  );

  if (data) return <QuickCollectForm {...props} initialLoan={data.loan} accounts={data.accounts} />;
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(94vw,540px)] -translate-x-1/2 -translate-y-1/2 rounded-[20px] border border-border-soft bg-card p-5 text-text-primary shadow-modal">
          <Dialog.Title className="text-lg font-bold">Cobro rápido</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-text-secondary">
            Preparando los datos del préstamo y las cuentas de destino.
          </Dialog.Description>
          {error ? (
            <div role="alert" className="mt-4 space-y-3 text-sm text-state-danger">
              <p>No se pudieron cargar los datos del cobro.</p>
              <button
                type="button"
                onClick={retry}
                className={`${pill} bg-primary-soft text-primary`}
              >
                Reintentar
              </button>
            </div>
          ) : (
            <div role="status" aria-label="Cargando cobro" className="mt-5 space-y-4">
              <SkeletonBone className="h-16 w-full" />
              <SkeletonBone className="h-11 w-full" />
              <SkeletonBone className="h-11 w-2/3" />
            </div>
          )}
          <Dialog.Close className={`${pill} mt-4 border border-border-soft`}>Cancelar</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function QuickCollectForm({
  initialLoan: loan,
  accounts,
  loanId,
  onClose,
  onPaymentRecorded,
  advancedHref,
}: QuickCollectLoanModalProps & {
  loanId: string;
  initialLoan: LoanDetail;
  accounts: CashAccountItem[];
}) {
  const [todayIso] = useState(today);
  const dueBreakdown = getLoanDueBreakdown(
    loan.schedule,
    todayIso,
    loan.lateFees ?? [],
    loan.graceDays ?? DEFAULT_PENDING_GRACE_DAYS,
  );
  const nextAmount = getNextScheduledAmount(loan.schedule);
  const [amountInput, setAmountInput] = useState(() =>
    moneyInput(
      dueBreakdown.totalDueNow > 0
        ? dueBreakdown.totalDueNow
        : nextAmount > 0
          ? nextAmount
          : Number(loan.balance),
    ),
  );
  const [paymentMethod, setPaymentMethod] = useState<string>(() =>
    inferDefaultPaymentMethodForPortfolio(loan.portfolio),
  );
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIso);
  const [affectsBalance, setAffectsBalance] = useState(true);
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [createdPayment, setCreatedPayment] = useState<Payment | null>(null);
  const [receipt, setReceipt] = useState<{
    payment: LoanDetailPayment;
    remainingBalance: number;
    paymentSequence?: number;
  } | null>(null);
  const inFlight = useRef(false);
  const [refreshRequired, setRefreshRequired] = useState(false);
  const amount = parseCurrencyInput(amountInput);
  // The shared guard accepts date options; filter identical amounts before looking for a recent payment.
  const recentPayment = findRecentPayment(
    (loan.payments ?? []).filter((payment) => isSamePaymentAmount(Number(payment.amount), amount)),
    { targetDate: paymentDate },
  );
  const clientName = `${loan.client.firstName} ${loan.client.lastName}`.trim();
  const canSubmit =
    Number.isFinite(amount) &&
    amount > 0 &&
    Boolean(paymentDate) &&
    loan.status !== 'PAID' &&
    !busy &&
    !refreshRequired &&
    !createdPayment;
  const badges = [
    {
      label: 'Atrasado',
      amount: dueBreakdown.overdueAmount,
      style: 'bg-state-warning-bg text-state-warning',
    },
    {
      label: 'Pendiente',
      amount: dueBreakdown.pendingAmount,
      style: 'bg-state-info-bg text-state-info',
    },
    {
      label: 'Próximo',
      amount: dueBreakdown.upcomingAmount,
      style: 'bg-primary-soft text-primary',
    },
  ].filter((badge) => badge.amount > 0);
  const quickAmounts = [
    ...(dueBreakdown.totalDueNow > 0
      ? [{ label: 'Pendiente hoy', amount: dueBreakdown.totalDueNow }]
      : []),
    ...(nextAmount > 0 && nextAmount !== dueBreakdown.totalDueNow
      ? [{ label: 'Cuota regular', amount: nextAmount }]
      : []),
    ...(Number(loan.balance) > 0 ? [{ label: 'Saldo total', amount: Number(loan.balance) }] : []),
  ];

  async function finishPayment(created: Payment) {
    const refreshed = await getLoan(loanId);
    const payment =
      refreshed.payments?.find((item) => item.id === created.id) ?? asReceipt(created);
    setReceipt({
      payment,
      remainingBalance: Number(refreshed.balance),
      paymentSequence: getLoanPaymentSequence(refreshed.payments ?? [], created.id),
    });
    setError(null);
    try {
      await onPaymentRecorded?.();
    } catch {
      toast.error('El cobro está registrado. No se pudo actualizar el detalle del préstamo.');
    }
  }

  async function executePayment() {
    if (inFlight.current || !canSubmit) return;
    inFlight.current = true;
    setBusy(true);
    setConfirmOpen(false);
    setError(null);
    try {
      const created = await createPayment({
        loanId,
        clientId: loan.clientId,
        amount,
        paymentDate,
        paymentMethod,
        applicationMode: 'AUTOMATIC',
        reference: reference.trim() || undefined,
        affectsBalance,
        accountId: selectedAccountId || undefined,
      });
      setCreatedPayment(created);
      invalidateAfterLoanMutation({ loanId, clientId: loan.clientId });
      toast.success('Cobro registrado correctamente.');
      try {
        await finishPayment(created);
      } catch {
        setError(
          'El cobro está registrado. No se pudo cargar el recibo actualizado. Reintenta para abrirlo sin registrar otro pago.',
        );
      }
    } catch (paymentError) {
      setRefreshRequired(true);
      setError(errorMessage(paymentError));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function retryReceipt() {
    if (!createdPayment || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await finishPayment(createdPayment);
    } catch {
      setError(
        'El cobro está registrado. No se pudo cargar el recibo actualizado. Reintenta de nuevo.',
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || inFlight.current) return;
    if (recentPayment) setConfirmOpen(true);
    else void executePayment();
  }

  if (receipt)
    return (
      <LoanPaymentReceiptModal
        open
        payment={receipt.payment}
        remainingBalance={receipt.remainingBalance}
        paymentSequence={receipt.paymentSequence}
        loanNumber={loan.loanNumber}
        clientName={clientName}
        clientIdentification={loan.client.identification}
        clientPhone={loan.client.phone}
        onClose={onClose}
      />
    );

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy && !confirmOpen) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs" />
        <Dialog.Content
          onEscapeKeyDown={(event) => {
            if (busy || confirmOpen) event.preventDefault();
          }}
          onPointerDownOutside={(event) => event.preventDefault()}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-[min(94vw,560px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] border border-border-soft bg-card text-text-primary shadow-modal outline-none"
        >
          <header className="iwm-client-hero-gradient flex shrink-0 items-start justify-between gap-3 p-5 text-white">
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-extrabold">
                Cobro rápido · {clientName}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-white/80 tabular-nums">
                Préstamo #{formatLoanCode(loan.loanNumber)} · Saldo actual
              </Dialog.Description>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                <ScaledMoney
                  value={Number(loan.balance)}
                  decimals={2}
                  prefixClassName="text-white/80"
                />
              </p>
            </div>
            <Dialog.Close
              disabled={busy}
              aria-label="Cerrar cobro rápido"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-50"
            >
              <X className="size-4" aria-hidden="true" />
            </Dialog.Close>
          </header>
          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-4 overflow-y-auto p-5">
              <div className="flex flex-wrap gap-2">
                {badges.length ? (
                  badges.map((badge) => (
                    <span
                      key={badge.label}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold tabular-nums ${badge.style}`}
                    >
                      {badge.label} <ScaledMoney value={badge.amount} decimals={2} />
                    </span>
                  ))
                ) : (
                  <span className="rounded-full bg-state-success-bg px-3 py-1 text-xs font-semibold text-state-success">
                    Al día
                  </span>
                )}
              </div>
              {loan.status === 'PAID' && (
                <p role="status" className="text-sm text-text-secondary">
                  Este préstamo ya está saldado.
                </p>
              )}
              <fieldset
                disabled={busy || Boolean(createdPayment) || refreshRequired}
                className="space-y-4 disabled:opacity-70"
              >
                <div>
                  <label htmlFor={`quick-amount-${loanId}`} className="text-xs font-semibold">
                    Monto a cobrar (RD$)
                  </label>
                  <input
                    id={`quick-amount-${loanId}`}
                    inputMode="decimal"
                    autoComplete="off"
                    required
                    value={amountInput}
                    onChange={(event) => setAmountInput(formatCurrencyInput(event.target.value))}
                    className={`${polymetInputClass} mt-1 text-lg tabular-nums`}
                  />
                  <div className="mt-2 flex flex-wrap gap-2">
                    {quickAmounts.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => setAmountInput(moneyInput(item.amount))}
                        className="rounded-full bg-primary-soft px-3 py-1.5 text-[11px] font-semibold text-primary hover:bg-primary-border"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
                <fieldset>
                  <legend className="mb-2 text-xs font-semibold">Método de pago</legend>
                  <div className="flex flex-wrap gap-2">
                    {methods.map((method) => (
                      <button
                        key={method}
                        type="button"
                        aria-pressed={paymentMethod === method}
                        onClick={() => {
                          setPaymentMethod(method);
                          setSelectedAccountId('');
                        }}
                        className={`rounded-full px-3 py-2 text-xs font-semibold transition ${paymentMethod === method ? 'bg-action-primary text-action-foreground' : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary'}`}
                      >
                        {method}
                      </button>
                    ))}
                  </div>
                </fieldset>
                {paymentMethod !== 'Efectivo' && accounts.length > 0 && (
                  <div>
                    <label htmlFor={`quick-account-${loanId}`} className="text-xs font-semibold">
                      Cuenta de destino
                    </label>
                    <select
                      id={`quick-account-${loanId}`}
                      value={selectedAccountId}
                      onChange={(event) => setSelectedAccountId(event.target.value)}
                      className={`${polymetInputClass} mt-1`}
                    >
                      <option value="">Cuenta predeterminada</option>
                      {accounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {paymentMethod !== 'Efectivo' && accounts.length === 0 && (
                  <p className="text-xs text-text-secondary">No hay cuentas de destino activas.</p>
                )}
                <div>
                  <label
                    htmlFor={`quick-date-${loanId}`}
                    className="mb-1 block text-xs font-semibold"
                  >
                    Fecha del pago
                  </label>
                  <DatePickerInput
                    id={`quick-date-${loanId}`}
                    value={paymentDate}
                    onChange={setPaymentDate}
                    className="tabular-nums"
                  />
                </div>
                <CountInCashToggle
                  checked={affectsBalance}
                  onChange={setAffectsBalance}
                  direction="in"
                />
                <div>
                  <label htmlFor={`quick-reference-${loanId}`} className="text-xs font-semibold">
                    Referencia / nota{' '}
                    <span className="font-normal text-text-muted">(opcional)</span>
                  </label>
                  <input
                    id={`quick-reference-${loanId}`}
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    className={`${polymetInputClass} mt-1`}
                  />
                </div>
              </fieldset>
              <RecentPaymentBanner match={recentPayment} currentAmount={amount} />
              {error && (
                <div
                  role="alert"
                  className="space-y-2 rounded-2xl bg-state-danger-bg p-3 text-sm text-state-danger"
                >
                  <p>{error}</p>
                  {createdPayment && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void retryReceipt()}
                      className={`${pill} bg-card text-text-primary`}
                    >
                      Reintentar recibo
                    </button>
                  )}
                  {refreshRequired && (
                    <p>Actualiza el préstamo y revisa sus recibos antes de iniciar otro cobro.</p>
                  )}
                </div>
              )}
            </div>
            <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border-soft p-4">
              {!busy && (
                <Link
                  href={advancedHref ?? `/prestamos/cobrar?loanId=${encodeURIComponent(loanId)}`}
                  className="mr-auto py-2 text-xs font-semibold text-text-secondary underline-offset-4 hover:text-primary hover:underline"
                >
                  Cobro avanzado
                </Link>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className={`${pill} border border-border-soft hover:bg-surface-subtle`}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                aria-busy={busy}
                className={`${pill} bg-action-primary text-action-foreground shadow-action hover:bg-action-primary-hover`}
              >
                {busy ? 'Registrando…' : 'Registrar cobro'}
              </button>
            </footer>
          </form>
          <RecentPaymentConfirmModal
            open={confirmOpen}
            match={recentPayment}
            currentAmount={amount}
            targetDate={paymentDate}
            targetLabel={`el préstamo #${formatLoanCode(loan.loanNumber)}`}
            busy={busy}
            onCancel={() => setConfirmOpen(false)}
            onConfirm={() => void executePayment()}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
