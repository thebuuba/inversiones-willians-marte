'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Banknote,
  CalendarDays,
  Percent,
  TrendingUp,
  ChevronDown,
  History,
  Landmark,
  Plus,
  Printer,
  ReceiptText,
  X,
} from 'lucide-react';
import { addInvestmentCapital, getInvestment } from '@/lib/api/investments';
import { formatDop } from '@/lib/currency';
import { investmentPaymentStatusVisuals } from '@/lib/investment-payment-status';
import type {
  InvestorInvestmentDetail,
  InvestorInvestmentMovementItem,
  InvestorPaymentItem,
} from '@inversiones/shared';
import { CapitalAdditionReceiptModal } from './capital-addition-receipt-modal';
import { InvestorPaymentDialog } from './investor-payment-dialog';
import { PaymentReceiptModal } from './payment-receipt-modal';
import { formatPaymentPeriods } from './payment-period-label';
import { InvestmentReceiptModal } from './investment-receipt-modal';
import { Card } from '@/components/ui/card';

const fmt = (n: number | string) => formatDop(n, { space: true, decimals: 2 });
const fmtDate = (s: string | Date) =>
  new Date(s).toLocaleDateString('es-DO', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

const TABS = ['Historial de pagos', 'Movimientos de capital', 'Historial', 'Recibos'];

type InvestmentHistoryEvent = {
  id: string;
  type: 'Inversión' | 'Capital' | 'Pago';
  title: string;
  detail?: string;
  amount: number;
  author: string;
  createdAt: string;
};

type SummaryVariant = 'default' | 'lime' | 'highlight';

export function InvestmentDetailPage({ investmentId }: { investmentId: string }) {
  const [tab, setTab] = useState<number | null>(null);
  const [investment, setInvestment] = useState<InvestorInvestmentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentRefreshError, setPaymentRefreshError] = useState(false);
  const [amount, setAmount] = useState('');
  const [movementDate, setMovementDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdMovement, setCreatedMovement] = useState<InvestorInvestmentMovementItem | null>(
    null,
  );
  const [previousCapital, setPreviousCapital] = useState(0);
  const [previousMonthlyPayment, setPreviousMonthlyPayment] = useState(0);
  const [selectedPayment, setSelectedPayment] = useState<InvestorPaymentItem | null>(null);
  const [showInvestmentReceipt, setShowInvestmentReceipt] = useState(false);
  const [showAddCapital, setShowAddCapital] = useState(false);

  useEffect(() => {
    getInvestment(investmentId)
      .then(setInvestment)
      .catch(() => setInvestment(null))
      .finally(() => setLoading(false));
  }, [investmentId]);

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-page px-4 pb-10 pt-2 font-sans sm:px-6">
        <div className="mb-4 h-4 w-40 animate-pulse rounded-lg bg-surface-muted-ui" />
        <div className="h-32 animate-pulse rounded-[20px] border border-border-soft bg-card" />
        <div className="mt-4 grid grid-cols-1 gap-4 py-6 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-40 animate-pulse rounded-2xl border border-border-soft bg-card"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!investment) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-page px-4 font-sans">
        <Card className="w-full max-w-md p-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <Banknote className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="mt-4 text-sm font-semibold text-text-primary">Inversión no encontrada.</p>
          <Link
            className="mt-4 inline-flex h-10 items-center rounded-xl bg-text-primary px-4 text-sm font-semibold text-text-inverse hover:opacity-90"
            href="/inversionistas"
          >
            Volver a inversionistas
          </Link>
        </Card>
      </div>
    );
  }

  const investorHref = `/inversionistas/${investment.investorId}`;
  const statusVisual = investmentPaymentStatusVisuals[investment.paymentStatus ?? 'SCHEDULED'];
  const initialCapital =
    Number(investment.capital) -
    (investment.movements ?? []).reduce((sum, movement) => sum + Number(movement.amount), 0);
  const historyEvents: InvestmentHistoryEvent[] = [
    {
      id: `investment-${investment.id}`,
      type: 'Inversión' as const,
      title: 'Inversión creada',
      detail: investment.code,
      amount: initialCapital,
      author: 'Sistema',
      createdAt: investment.createdAt,
    },
    ...(investment.movements ?? []).map((movement) => ({
      id: `movement-${movement.id}`,
      type: 'Capital' as const,
      title: 'Aporte de capital registrado',
      detail: movement.notes,
      amount: Number(movement.amount),
      author: movement.createdBy?.name ?? 'Sistema',
      createdAt: movement.movementDate,
    })),
    ...(investment.payments ?? []).map((payment) => ({
      id: `payment-${payment.id}`,
      type: 'Pago' as const,
      title: `Pago de ${formatPaymentPeriods(payment)}`,
      detail: `Recibo #${String(payment.receiptNumber).padStart(5, '0')}`,
      amount: Number(payment.amount),
      author: payment.receivedBy?.name ?? 'Sistema',
      createdAt: payment.paymentDate,
    })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  async function handleAddCapital(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountNumber = Number(amount.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
      setError('Ingresa un monto valido.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      setPreviousCapital(Number(investment!.capital));
      setPreviousMonthlyPayment(Number(investment!.monthlyPayment));
      const updated = await addInvestmentCapital(investmentId, {
        amount: amountNumber,
        movementDate,
        notes: notes.trim() || undefined,
      });
      const newMovement = updated.movements?.[0];
      if (newMovement) setCreatedMovement(newMovement);
      setInvestment(updated);
      setAmount('');
      setNotes('');
      setShowAddCapital(false);
    } catch {
      setError('No se pudo sumar el capital.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="min-h-screen w-full bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6">
        <div className="w-full">
          <Link
            className="mb-4 inline-flex min-h-10 items-center gap-2 rounded-full px-1 text-sm font-semibold text-primary transition hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            href={investorHref}
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al inversionista
          </Link>

          <header className="overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card">
            <div className="flex flex-col gap-5 p-5 sm:p-6 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[29px] font-bold leading-tight text-text-primary">
                    {investment.investor?.name}
                  </h1>
                  <span
                    className={`inline-flex min-h-7 items-center rounded-full px-3 py-1 text-[11.5px] font-semibold ${statusVisual.className}`}
                  >
                    {statusVisual.label}
                  </span>
                </div>
                <p className="mt-1 text-base font-semibold tracking-wide text-primary-accent">
                  {investment.code}
                </p>
                <p className="mt-2 text-sm font-medium text-text-muted tabular-nums">
                  Inicio {investment.startDate ? fmtDate(investment.startDate) : '—'} · Plazo{' '}
                  {investment.term ?? 'Indefinido'}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <details className="relative">
                  <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl bg-text-primary px-4 text-sm font-semibold text-text-inverse transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                    Acciones
                    <ChevronDown className="h-4 w-4" />
                  </summary>
                  <div className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-2xl border border-border-soft bg-card p-2 shadow-modal">
                    <button
                      className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-medium text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
                      onClick={() => setShowAddCapital(true)}
                      type="button"
                    >
                      <Plus className="h-4 w-4" />
                      Sumar capital
                    </button>
                    <button
                      className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-medium text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
                      type="button"
                      onClick={() => setPaymentOpen(true)}
                    >
                      <Banknote className="h-4 w-4" />
                      Registrar pago
                    </button>
                    <button
                      className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-medium text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
                      onClick={() => setShowInvestmentReceipt(true)}
                      type="button"
                    >
                      <Printer className="h-4 w-4" />
                      Recibo de inversión
                    </button>
                  </div>
                </details>
              </div>
            </div>
          </header>

          <div className="grid grid-cols-1 gap-4 py-6 sm:grid-cols-2 lg:grid-cols-4">
            <Summary
              variant="lime"
              icon={Banknote}
              label="Capital"
              value={fmt(investment.capital)}
            />
            <Summary icon={Percent} label="Tasa" value={`${investment.rate}% mensual`} />
            <Summary
              variant="highlight"
              icon={TrendingUp}
              label="Retorno mensual"
              value={fmt(investment.monthlyPayment)}
            />
            <Summary
              icon={CalendarDays}
              label="Próximo vencimiento"
              value={investment.nextDueDate ? fmtDate(investment.nextDueDate) : '—'}
            />
          </div>

          <section
            aria-label="Intereses pendientes"
            className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-border-soft bg-card p-5 shadow-card sm:p-6"
          >
            <div>
              <p className="text-sm font-semibold text-text-secondary">Interés pendiente acumulado</p>
              <p className="mt-1 text-[28px] font-bold leading-none tracking-[-0.025em] text-text-primary tabular-nums">
                {fmt(investment.pendingAmount ?? 0)}
              </p>
              <p className="mt-1.5 text-xs font-medium text-text-muted tabular-nums">
                {investment.pendingMonths ?? 0} meses pendientes · Interés simple
              </p>
            </div>
            {(investment.pendingAmount ?? 0) > 0 && investment.status === 'ACTIVE' && (
              <button
                type="button"
                onClick={() => setPaymentOpen(true)}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#1F7A2E] px-4 text-sm font-semibold text-white transition hover:bg-[#186224]"
              >
                <Banknote className="h-4 w-4" /> Pagar intereses
              </button>
            )}
          </section>

          <section className="mt-6 overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card">
            <nav
              aria-label="Secciones de la inversión"
              className="scrollbar-none flex w-full gap-2 overflow-x-auto border-b border-border-soft p-3 sm:px-5"
              role="tablist"
            >
              {TABS.map((label, index) => (
                <button
                  aria-selected={tab === index}
                  className={`relative min-h-10 shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    tab === index
                      ? 'bg-text-primary text-text-inverse'
                      : 'text-text-muted hover:bg-surface-subtle hover:text-text-primary'
                  }`}
                  key={label}
                  onClick={() => setTab(index)}
                  role="tab"
                  type="button"
                >
                  {label}
                </button>
              ))}
            </nav>

            {tab === 0 && (
              <div className="min-h-[300px] p-5 sm:p-6" role="tabpanel">
                {(investment.payments ?? []).length === 0 ? (
                  <EmptyState
                    icon={ReceiptText}
                    title="Aún no hay pagos"
                    description="Los pagos registrados aparecerán aquí con su fecha, monto y recibo."
                    actionLabel="Registrar primer pago"
                    onAction={() => setPaymentOpen(true)}
                  />
                ) : (
                  <div className="space-y-3">
                    {(investment.payments ?? []).map((payment) => (
                      <div
                        key={payment.id}
                        className="flex flex-col gap-4 rounded-2xl border border-border-soft bg-surface-subtle p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-semibold text-text-primary">
                            Período {payment.periodMonth}/{payment.periodYear}
                          </p>
                          <p className="text-xs font-medium text-text-muted tabular-nums">
                            {fmtDate(payment.paymentDate)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-bold text-primary tabular-nums">
                            {fmt(payment.amount)}
                          </span>
                          <button
                            aria-label={`Ver recibo ${payment.receiptNumber}`}
                            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border-soft bg-card px-3.5 text-sm font-semibold text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
                            onClick={() => setSelectedPayment(payment)}
                            type="button"
                          >
                            <Printer className="h-4 w-4" />
                            Recibo
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 1 && (
              <div className="min-h-[300px] p-5 sm:p-6" role="tabpanel">
                {(investment.movements ?? []).length === 0 ? (
                  <EmptyState
                    icon={Landmark}
                    title="Sin movimientos de capital"
                    description="Los aportes adicionales quedarán organizados aquí con su fecha y nota."
                    actionLabel="Sumar capital"
                    onAction={() => setShowAddCapital(true)}
                  />
                ) : (
                  <div className="space-y-3">
                    {(investment.movements ?? []).map((movement) => (
                      <div
                        key={movement.id}
                        className="flex items-center justify-between gap-4 rounded-2xl border border-border-soft bg-surface-subtle p-4"
                      >
                        <div>
                          <p className="text-sm font-semibold text-text-primary">Aporte de capital</p>
                          <p className="text-xs font-medium text-text-muted tabular-nums">
                            {fmtDate(movement.movementDate)}
                          </p>
                          {movement.notes && (
                            <p className="mt-1 text-xs font-medium text-text-secondary">
                              {movement.notes}
                            </p>
                          )}
                        </div>
                        <span className="text-sm font-bold text-primary tabular-nums">
                          {fmt(movement.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 2 && <InvestmentHistoryTab events={historyEvents} />}

            {tab === 3 && (
              <InvestmentReceiptsTab
                onOpenReceipt={setSelectedPayment}
                payments={investment.payments ?? []}
              />
            )}
          </section>
        </div>
      </div>

      {showAddCapital && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-4 py-6 backdrop-blur-[2px]"
          onClick={() => setShowAddCapital(false)}
        >
          <section
            className="w-full max-w-lg rounded-[20px] border border-border-soft bg-card p-6 shadow-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <Banknote className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-text-primary">Sumar capital</h2>
                  <p className="text-sm font-medium text-text-muted">Aumenta esta inversión.</p>
                </div>
              </div>
              <button
                aria-label="Cerrar"
                className="rounded-xl p-2 text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
                onClick={() => setShowAddCapital(false)}
                type="button"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddCapital} className="space-y-4">
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-text-secondary">Monto</span>
                <input
                  className="h-11 w-full rounded-xl border border-border-strong-ui bg-card px-4 text-sm font-medium text-text-primary outline-none focus:border-primary"
                  inputMode="numeric"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="100,000"
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-text-secondary">Fecha</span>
                <input
                  className="h-11 w-full rounded-xl border border-border-strong-ui bg-card px-4 text-sm font-medium text-text-primary outline-none focus:border-primary"
                  type="date"
                  value={movementDate}
                  onChange={(event) => setMovementDate(event.target.value)}
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-text-secondary">Nota</span>
                <textarea
                  className="h-24 w-full resize-none rounded-xl border border-border-strong-ui bg-card px-4 py-3 text-sm font-medium text-text-primary outline-none focus:border-primary"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Opcional"
                />
              </label>
              {error && <p className="text-sm font-semibold text-state-danger">{error}</p>}
              <button
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-text-primary px-5 text-sm font-semibold text-text-inverse disabled:opacity-60"
                disabled={saving}
                type="submit"
              >
                <Plus className="h-4 w-4" />
                {saving ? 'Guardando...' : 'Sumar capital'}
              </button>
            </form>
          </section>
        </div>
      )}

      {createdMovement && investment.investor && (
        <CapitalAdditionReceiptModal
          movement={createdMovement}
          investor={investment.investor}
          investment={investment}
          previousCapital={previousCapital}
          previousMonthlyPayment={previousMonthlyPayment}
          onClose={() => setCreatedMovement(null)}
        />
      )}
      {selectedPayment && investment.investor && (
        <PaymentReceiptModal
          investment={investment}
          investor={investment.investor}
          onClose={() => setSelectedPayment(null)}
          payment={selectedPayment}
        />
      )}
      {showInvestmentReceipt && investment.investor && (
        <InvestmentReceiptModal
          investment={investment}
          investor={investment.investor}
          onClose={() => setShowInvestmentReceipt(false)}
        />
      )}
      {paymentRefreshError && (
        <p role="alert" className="px-4 pb-4 text-sm font-medium text-state-danger sm:px-6">
          El pago se registró, pero no se pudo actualizar el saldo. Recarga la inversión.
        </p>
      )}
      <InvestorPaymentDialog
        investmentId={paymentOpen ? investment.id : null}
        onClose={() => setPaymentOpen(false)}
        onPaid={() => {
          setPaymentRefreshError(false);
          void getInvestment(investmentId)
            .then(setInvestment)
            .catch(() => setPaymentRefreshError(true));
        }}
      />
    </>
  );
}

function Summary({
  label,
  value,
  variant = 'default',
  icon: Icon,
}: {
  label: string;
  value: string;
  variant?: SummaryVariant;
  icon: typeof Banknote;
}) {
  const surface =
    variant === 'lime'
      ? 'iwm-cash-card-gradient border-transparent text-white'
      : variant === 'highlight'
        ? 'border-chart-interest bg-chart-interest text-[#111315]'
        : 'border-border-soft bg-card';
  const iconSurface =
    variant === 'lime'
      ? 'bg-white/20 text-white'
      : variant === 'highlight'
        ? 'bg-[#111315]/10 text-[#111315]'
        : 'bg-primary-soft text-primary';
  return (
    <div
      className={`flex min-h-[160px] flex-col justify-between rounded-2xl p-5 shadow-card ${surface}`}
    >
      <span
        className={`flex h-10 w-10 items-center justify-center rounded-xl ${iconSurface}`}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div>
        <p
          className={`text-sm font-semibold ${variant === 'lime' ? 'text-white/85' : variant === 'highlight' ? 'text-[#111315]/75' : 'text-text-secondary'}`}
        >
          {label}
        </p>
        <p className="mt-0.5 text-lg font-bold tabular-nums">{value}</p>
      </div>
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: typeof Banknote;
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="mt-6 flex min-h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong-ui bg-surface-subtle px-5 py-8 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <h3 className="mt-4 text-base font-bold text-text-primary">{title}</h3>
      <p className="mt-1 max-w-md text-sm leading-6 text-text-secondary">{description}</p>
      <button
        className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-xl bg-text-primary px-4 text-sm font-semibold text-text-inverse transition hover:opacity-90"
        type="button"
        onClick={onAction}
      >
        <Plus className="h-4 w-4" />
        {actionLabel}
      </button>
    </div>
  );
}

function InvestmentHistoryTab({ events }: { events: InvestmentHistoryEvent[] }) {
  const visuals = {
    Inversión: { icon: History, className: 'bg-state-info-bg text-state-info' },
    Capital: { icon: Landmark, className: 'bg-state-success-bg text-state-success' },
    Pago: { icon: Banknote, className: 'bg-primary-soft text-primary' },
  } as const;

  return (
    <div className="min-h-[300px] p-5 sm:p-6" role="tabpanel">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
            Historial de la inversión
          </h2>
          <p className="mt-1 text-sm font-medium text-text-secondary">
            Creación, aportes y pagos organizados por fecha.
          </p>
        </div>
        <span className="w-fit rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary tabular-nums">
          {events.length} {events.length === 1 ? 'evento' : 'eventos'}
        </span>
      </div>

      <div className="relative">
        <div className="absolute bottom-0 left-[14px] top-0 w-px bg-border-soft" />
        <div className="space-y-4">
          {events.map((event) => {
            const visual = visuals[event.type];
            const Icon = visual.icon;
            return (
              <div className="relative grid grid-cols-[30px_1fr] gap-4" key={event.id}>
                <span
                  className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full ${visual.className}`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <article className="rounded-2xl border border-border-soft bg-surface-subtle px-4 py-3.5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${visual.className}`}
                        >
                          {event.type}
                        </span>
                        <span className="text-sm font-bold text-primary tabular-nums">
                          {fmt(event.amount)}
                        </span>
                      </div>
                      <h3 className="mt-2 text-sm font-semibold text-text-primary">
                        {event.title}
                      </h3>
                      {event.detail && (
                        <p className="mt-1 text-xs font-medium text-text-secondary">{event.detail}</p>
                      )}
                      <p className="mt-1 text-xs font-medium text-text-muted">
                        Registrado por {event.author}
                      </p>
                    </div>
                    <time className="shrink-0 text-xs font-medium text-text-subtle tabular-nums">
                      {fmtDate(event.createdAt)}
                    </time>
                  </div>
                </article>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function InvestmentReceiptsTab({
  onOpenReceipt,
  payments,
}: {
  onOpenReceipt: (payment: InvestorPaymentItem) => void;
  payments: InvestorPaymentItem[];
}) {
  const total = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);

  return (
    <div className="min-h-[300px]" role="tabpanel">
      <div className="flex flex-col gap-4 border-b border-border-soft px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
            Recibos de pagos
          </h2>
          <p className="mt-1 text-sm font-medium text-text-secondary">
            Todos los comprobantes emitidos para esta inversión.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary tabular-nums">
            {payments.length} {payments.length === 1 ? 'recibo' : 'recibos'}
          </span>
          <span className="rounded-full bg-state-success-bg px-3 py-1 text-xs font-semibold text-state-success tabular-nums">
            {fmt(total)}
          </span>
        </div>
      </div>

      {payments.length === 0 ? (
        <div className="flex min-h-56 flex-col items-center justify-center px-5 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <ReceiptText className="h-6 w-6" aria-hidden="true" />
          </span>
          <h3 className="mt-4 text-base font-bold text-text-primary">No hay recibos todavía</h3>
          <p className="mt-1 text-sm font-medium text-text-secondary">
            Los recibos aparecerán aquí cuando se registre el primer pago.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border-soft">
          {payments.map((payment) => (
            <div
              className="grid gap-4 px-5 py-4 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-center sm:px-6"
              key={payment.id}
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <ReceiptText className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-text-primary tabular-nums">
                    Recibo #{String(payment.receiptNumber).padStart(5, '0')}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-text-secondary tabular-nums">
                    Período {payment.periodMonth}/{payment.periodYear}
                  </p>
                </div>
              </div>
              <div>
                <p className="text-sm font-semibold text-text-primary tabular-nums">
                  {fmtDate(payment.paymentDate)}
                </p>
                <p className="mt-0.5 text-xs font-medium text-text-secondary">
                  {payment.paymentMethod ?? 'Método no indicado'}
                </p>
              </div>
              <span className="text-sm font-bold tabular-nums text-text-primary">
                {fmt(payment.amount)}
              </span>
              <button
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border-soft bg-card px-4 text-sm font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                onClick={() => onOpenReceipt(payment)}
                type="button"
              >
                <Printer className="h-4 w-4" />
                Ver recibo
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
