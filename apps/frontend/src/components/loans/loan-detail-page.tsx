'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  CircleDollarSign,
  Info,
  LayoutDashboard,
  Pencil,
  PhoneCall,
  Plus,
  ReceiptText,
} from 'lucide-react';
import {
  addLoanCapital,
  generateLoanReceipt,
  getLoan,
  getPayoffQuote,
  type LoanDetail,
} from '@/lib/api/loans';
import { invalidateCachePrefix } from '@/lib/use-client-cache';
import {
  fetchClientCache,
  invalidateClientCache,
  readClientCache,
  writeClientCache,
} from '@/lib/client-cache';
import { formatDop } from '@/lib/currency';
import { getLoanTypeLabel } from '@/lib/loan-type';
import { getLoanStatusBadgeClass } from '@/lib/loan-status-visuals';
import {
  getLoanDetailTotals,
  getLoanOperationalSummary,
  getScheduleDisplayStatus,
  getScheduleRemaining,
} from './loan-detail.helpers';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import type { LoanPayoffQuote } from '@inversiones/shared';
import { CollectionManagementPanel } from './collection-management-panel';
import { LoanDisbursementReceiptModal } from './loan-disbursement-receipt-modal';
import type { LoanReceipt } from '@inversiones/shared';

const fmt = (value: number | string) => formatDop(value, { decimals: 2, space: true });
const fmtDate = (value: string) =>
  new Date(value).toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' });
const empty = '—';
const today = () => new Date().toISOString().slice(0, 10);

function getStatusLabel(status: string) {
  if (status === 'ACTIVE') return 'Activo';
  if (status === 'PAID') return 'Pagado';
  if (status === 'OVERDUE') return 'Vencido';
  if (status === 'PARTIAL') return 'Parcial';
  if (status === 'PENDING') return 'Pendiente';
  return status;
}

function StatusBadge({
  status,
  dueDate,
  graceDays = 5,
}: {
  status: string;
  dueDate?: string;
  graceDays?: number;
}) {
  const label = dueDate
    ? getScheduleDisplayStatus(status, dueDate, new Date(), graceDays)
    : getStatusLabel(status);
  const tone = getLoanStatusBadgeClass(label);

  return (
    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${tone}`}>
      {label}
    </span>
  );
}

type LoanTab = 'Resumen' | 'Cuotas' | 'Pagos' | 'Cobranza';

const loanTabs: Array<{ label: LoanTab; icon: typeof LayoutDashboard }> = [
  { label: 'Cuotas', icon: CalendarDays },
  { label: 'Pagos', icon: ReceiptText },
  { label: 'Cobranza', icon: PhoneCall },
  { label: 'Resumen', icon: LayoutDashboard },
];

function DataRow({
  label,
  tone = 'text-text-primary',
  value,
}: {
  label: string;
  tone?: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border-soft py-2.5 last:border-b-0">
      <span className="text-sm font-medium text-text-muted">{label}</span>
      <span className={`text-right text-sm font-semibold ${tone}`}>{value}</span>
    </div>
  );
}

function InfoPanel({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card">
      <div className="flex items-center gap-3 border-b border-border-soft bg-card px-5 py-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary-accent">
          {icon}
        </div>
        <h2 className="text-base font-semibold text-text-primary">{title}</h2>
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function LoanDetailPage({ loanId }: { loanId: string }) {
  const searchParams = useSearchParams();
  const cachedInitialLoan = readClientCache<LoanDetail>(`loan:${loanId}`);
  const [loan, setLoan] = useState<LoanDetail | null>(cachedInitialLoan?.data ?? null);
  const [loading, setLoading] = useState(!cachedInitialLoan);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [payoffDate, setPayoffDate] = useState(today);
  const [payoffQuote, setPayoffQuote] = useState<LoanPayoffQuote | null>(null);
  const [capitalAmount, setCapitalAmount] = useState('');
  const [capitalDate, setCapitalDate] = useState(today);
  const [capitalNotes, setCapitalNotes] = useState('');
  const [capitalError, setCapitalError] = useState<string | null>(null);
  const [capitalSaving, setCapitalSaving] = useState(false);
  const [agreementOpen, setAgreementOpen] = useState(searchParams.get('agreement') === '1');
  const [activeTab, setActiveTab] = useState<LoanTab>(
    searchParams.get('agreement') === '1' ? 'Cobranza' : 'Cuotas',
  );
  const [openReceipt, setOpenReceipt] = useState<LoanReceipt | null>(null);
  const [receiptSaving, setReceiptSaving] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const loadLoan = useCallback(async () => {
    try {
      invalidateClientCache(`loan:${loanId}`);
      const nextLoan = await getLoan(loanId);
      writeClientCache(`loan:${loanId}`, nextLoan, 30_000);
      setLoan(nextLoan);
      setLoadError(null);
    } catch {
      setLoadError('No se pudo cargar el detalle del préstamo.');
    } finally {
      setLoading(false);
    }
  }, [loanId]);

  useEffect(() => {
    let active = true;
    const cached = readClientCache<LoanDetail>(`loan:${loanId}`);
    if (cached && !cached.stale) {
      return;
    }

    fetchClientCache(`loan:${loanId}`, () => getLoan(loanId), 30_000)
      .then((nextLoan) => {
        if (!active) return;
        setLoan(nextLoan);
        setLoadError(null);
      })
      .catch(() => {
        if (active && !cached) setLoadError('No se pudo cargar el detalle del préstamo.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loanId]);

  useEffect(() => {
    if (!loan || loan.status !== 'ACTIVE') return;
    let active = true;
    const quoteKey = `loan-payoff:${loan.id}:${payoffDate}`;
    const cachedQuote = readClientCache<LoanPayoffQuote>(quoteKey);
    if (cachedQuote) {
      queueMicrotask(() => {
        if (active) setPayoffQuote(cachedQuote.data);
      });
      if (!cachedQuote.stale) return () => { active = false; };
    }
    fetchClientCache(quoteKey, () => getPayoffQuote(loan.id, payoffDate), 30_000)
      .then((quote) => {
        if (active) setPayoffQuote(quote);
      })
      .catch(() => {
        if (active && !cachedQuote) setPayoffQuote(null);
      });
    return () => {
      active = false;
    };
  }, [loan, payoffDate]);

  useEffect(() => {
    const hash = window.location.hash;
    const tab =
      hash === '#calendario-cuotas' ? 'Cuotas' : hash === '#recibos-pagos' ? 'Pagos' : null;
    if (!tab) return;
    const timer = window.setTimeout(() => setActiveTab(tab), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const totals = useMemo(
    () =>
      loan
        ? getLoanDetailTotals({
            principal: Number(loan.principal),
            balance: Number(loan.balance),
            totalAmount: Number(loan.totalAmount),
            term: loan.term,
            payments: loan.payments.map((payment) => ({ amount: Number(payment.amount) })),
            schedule: loan.schedule,
          })
        : null,
    [loan],
  );

  const operational = useMemo(
    () =>
      loan
        ? getLoanOperationalSummary({
            schedule: loan.schedule,
            payments: loan.payments,
            lateFees: loan.lateFees ?? [],
          })
        : null,
    [loan],
  );

  async function handleAddCapital() {
    if (!loan) return;
    const amount = Number(capitalAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setCapitalError('Ingresa un monto válido.');
      return;
    }
    setCapitalSaving(true);
    setCapitalError(null);
    try {
      await addLoanCapital(loan.id, {
        amount,
        effectiveDate: capitalDate,
        notes: capitalNotes.trim() || undefined,
      });
      invalidateCachePrefix('loans:');
      invalidateCachePrefix('clients:');
      setCapitalAmount('');
      setCapitalNotes('');
      await loadLoan();
    } catch {
      setCapitalError('No se pudo agregar capital a este préstamo.');
    } finally {
      setCapitalSaving(false);
    }
  }

  async function handleReceipt() {
    if (!loan) return;
    if (loan.receipt) {
      setOpenReceipt(loan.receipt);
      return;
    }
    setReceiptSaving(true);
    setReceiptError(null);
    try {
      const receipt = await generateLoanReceipt(loan.id);
      setLoan((current) => (current ? { ...current, receipt } : current));
      setOpenReceipt(receipt);
    } catch {
      setReceiptError('No se pudo generar el recibo. Inténtalo de nuevo.');
    } finally {
      setReceiptSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-page text-sm font-medium text-text-muted">
        Cargando préstamo...
      </main>
    );
  }

  if (!loan || !totals || !operational) {
    return (
      <main className="min-h-screen bg-page p-5">
        <div className="mx-auto max-w-[1480px] rounded-[20px] border border-border-soft bg-card p-6 shadow-card">
          <p className="text-sm font-medium text-state-danger">
            {loadError ?? 'Préstamo no encontrado.'}
          </p>
          <button
            type="button"
            onClick={loadLoan}
            className="mt-4 mr-4 rounded-xl bg-surface-subtle px-4 py-2 text-sm text-text-primary"
          >
            Reintentar
          </button>
          <Link
            className="mt-4 inline-flex text-sm font-bold text-primary-accent"
            href="/prestamos"
          >
            Volver a préstamos
          </Link>
        </div>
      </main>
    );
  }

  const frequency =
    loan.paymentFreq === 'MONTHLY'
      ? 'Mensual'
      : loan.paymentFreq === 'DAILY'
        ? 'Diario'
        : loan.paymentFreq;
  const interestType = getLoanTypeLabel(loan.interestType, loan.interestRate);
  const nextSchedule = operational.nextSchedule;
  const lastPayment = operational.lastPayment;

  return (
    <main className="min-h-screen bg-page">
      <div className="w-full px-4 sm:px-6 pb-10 pt-2 tabular-nums">
        <Link
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-primary-accent transition hover:text-primary"
          href={`/clientes/${loan.clientId}`}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al cliente
        </Link>

        <header className="grid min-w-0 gap-4 xl:grid-cols-12">
          <section className="min-w-0 rounded-[20px] border border-border-soft bg-card p-5 shadow-card xl:col-span-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-surface-subtle px-3 py-1 text-xs font-semibold text-text-secondary">
                Préstamo #{loan.loanNumber}
              </span>
              <StatusBadge status={loan.status} />
              <span className="text-xs text-text-muted">
                {loan.product.name} · {interestType}
              </span>
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-text-primary">
              <Link href={`/clientes/${loan.clientId}`} className="hover:text-primary">
                {loan.client.firstName} {loan.client.lastName}
              </Link>
            </h1>
            <div className="mt-5 grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)]">
              <div className="min-w-0">
                <p className="text-sm text-text-secondary">Balance pendiente</p>
                <p className="mt-2 break-words text-4xl font-bold tracking-tight text-text-primary">
                  {fmt(totals.balance)}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('Pagos')}
                  className="mt-6 block w-full rounded-xl p-2 text-left transition hover:bg-surface-subtle"
                  aria-label="Ver pagos y progreso de recuperación"
                >
                  <span className="flex justify-between gap-2 text-xs font-semibold text-text-secondary">
                    <span>
                      {loan.interestType === 'INDEFINITE'
                        ? 'Capital recuperado'
                        : 'Progreso de pago'}
                    </span>
                    <span className="text-primary">{totals.progress}%</span>
                  </span>
                  <progress
                    value={totals.progress}
                    max={100}
                    aria-label="Porcentaje pagado"
                    className="my-3 block h-2.5 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-surface-muted-ui [&::-webkit-progress-value]:bg-accent-lime [&::-moz-progress-bar]:bg-accent-lime"
                  />
                  <span className="block text-xs text-text-muted">
                    {totals.paidInstallments}/{totals.totalInstallments} cuotas pagadas ·{' '}
                    {fmt(totals.totalPaid)} de {fmt(loan.totalAmount)}
                  </span>
                </button>
              </div>
              <dl className="divide-y divide-border-soft rounded-2xl bg-surface-subtle px-4">
                <div className="py-3">
                  <dt className="text-xs text-text-muted">Capital original</dt>
                  <dd className="mt-1 font-bold text-text-primary">{fmt(totals.principal)}</dd>
                </div>
                <div className="py-3">
                  <dt className="text-xs text-text-muted">Tasa / Frecuencia</dt>
                  <dd className="mt-1 text-sm font-semibold text-text-primary">
                    {Number(loan.interestRate)}% · {frequency}
                  </dd>
                </div>
                <div className="py-3">
                  <dt className="text-xs text-text-muted">Próximo vencimiento / Mora</dt>
                  <dd className="mt-1 text-sm font-semibold text-text-primary">
                    {nextSchedule ? fmtDate(nextSchedule.dueDate) : 'Sin cuotas pendientes'}
                  </dd>
                  <dd className="mt-1 text-xs text-state-danger">
                    Mora: {fmt(operational.unpaidLateFees)}
                  </dd>
                </div>
              </dl>
            </div>
          </section>
          <aside className="min-w-0 space-y-4 xl:col-span-4">
            <section className="iwm-cash-card-gradient rounded-[20px] border border-border-soft p-5 text-[#111315] shadow-card">
              <p className="text-xs font-semibold uppercase tracking-wider">Centro de cobro</p>
              <h2 className="mt-5 text-sm font-medium">Próxima cuota</h2>
              <p className="mt-2 break-words text-3xl font-bold tracking-tight">
                {fmt(operational.nextSchedulePending)}
              </p>
              <p className="mt-2 text-xs">Mora pendiente: {fmt(operational.unpaidLateFees)}</p>
              <Link
                className="mt-5 flex h-11 items-center justify-center gap-2 rounded-xl bg-[#111315] px-4 text-sm font-semibold text-white hover:bg-[#23272D]"
                href={`/prestamos/cobrar?loanId=${loan.id}`}
              >
                <Plus className="h-4 w-4" />
                Registrar cobro
              </Link>
            </section>
            <div className="grid grid-cols-2 gap-2 rounded-[20px] border border-border-soft bg-card p-3 shadow-card">
              <Link
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-surface-subtle p-2 text-xs font-semibold text-text-primary hover:bg-surface-muted-ui"
                href={`/prestamos/${loan.id}/editar`}
              >
                <Pencil className="h-4 w-4" />
                Editar
              </Link>
              <button
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-surface-subtle p-2 text-xs font-semibold text-text-primary hover:bg-surface-muted-ui disabled:opacity-50"
                disabled={receiptSaving}
                onClick={handleReceipt}
                type="button"
              >
                <ReceiptText className="h-4 w-4" />
                {receiptSaving ? 'Generando…' : 'Recibo desembolso'}
              </button>
              <button
                className="min-h-12 rounded-xl bg-surface-subtle p-2 text-xs font-semibold text-text-primary hover:bg-surface-muted-ui"
                type="button"
                onClick={() => {
                  setActiveTab('Resumen');
                  requestAnimationFrame(() =>
                    document
                      .getElementById('saldo-anticipado')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
                  );
                }}
              >
                Saldar / Cotizar
              </button>
              <button
                className="min-h-12 rounded-xl bg-surface-subtle p-2 text-xs font-semibold text-text-primary hover:bg-surface-muted-ui"
                type="button"
                onClick={() => setActiveTab('Cobranza')}
              >
                Más acciones
              </button>
            </div>
          </aside>
        </header>
        {receiptError && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-state-danger-bg p-4 text-sm text-state-danger"
          >
            {receiptError}
          </p>
        )}

        <nav
          className="mt-4 grid w-full grid-cols-2 gap-1 rounded-[20px] border border-border-soft bg-card p-1.5 shadow-card sm:grid-cols-4"
          aria-label="Secciones del préstamo"
        >
          {loanTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.label;
            return (
              <button
                className={`flex min-h-11 shrink-0 items-center gap-2 rounded-control-comfortable px-3 py-2 text-sm font-semibold transition sm:px-5 ${
                  active
                    ? 'bg-[#111315] text-white shadow-card'
                    : 'text-text-muted hover:bg-primary-soft hover:text-primary-accent'
                }`}
                key={
                  {
                    Cuotas: 'Calendario de cuotas',
                    Pagos: 'Pagos y recibos',
                    Cobranza: 'Cobranza / Gestión',
                    Resumen: 'Detalles del contrato',
                  }[tab.label]
                }
                onClick={() => setActiveTab(tab.label)}
                type="button"
              >
                <Icon className="hidden h-4 w-4 sm:block" />
                {
                  {
                    Cuotas: 'Calendario de cuotas',
                    Pagos: 'Pagos y recibos',
                    Cobranza: 'Cobranza / Gestión',
                    Resumen: 'Detalles del contrato',
                  }[tab.label]
                }
              </button>
            );
          })}
        </nav>

        <section
          className={`mt-5 ${activeTab === 'Resumen' ? 'grid grid-cols-1 gap-5 xl:grid-cols-2' : ''}`}
        >
          <div className={activeTab === 'Resumen' ? 'contents' : 'space-y-5'}>
            {activeTab === 'Cobranza' ? (
              <CollectionManagementPanel
                agreementOpen={agreementOpen}
                altPhone={loan.client.altPhone}
                loanId={loan.id}
                onAgreementClose={() => setAgreementOpen(false)}
                phone={loan.client.phone}
              />
            ) : null}

            {activeTab === 'Resumen' ? (
              <div className="xl:col-span-2">
                <InfoPanel icon={<CalendarDays className="h-5 w-5" />} title="Estado de cuenta">
                  <div className="grid gap-x-8 sm:grid-cols-2">
                    <DataRow
                      label="Próximo vencimiento"
                      value={nextSchedule ? fmtDate(nextSchedule.dueDate) : empty}
                    />
                    <DataRow label="Próxima cuota" value={fmt(operational.nextSchedulePending)} />
                    <DataRow label="Cuotas vencidas" value={operational.overdueInstallments} />
                    <DataRow label="Cuotas pendientes" value={operational.pendingInstallments} />
                    <DataRow
                      label="Mora existente"
                      tone="text-state-danger"
                      value={fmt(operational.unpaidLateFees)}
                    />
                    <DataRow
                      label="Último pago"
                      value={
                        lastPayment
                          ? `${fmt(lastPayment.amount)} · ${fmtDate(lastPayment.paymentDate)}`
                          : empty
                      }
                    />
                  </div>
                </InfoPanel>
              </div>
            ) : null}

            {activeTab === 'Resumen' ? (
              <InfoPanel icon={<Info className="h-5 w-5" />} title="Detalles del préstamo">
                <div className="grid gap-x-8 sm:grid-cols-2">
                  <DataRow label="Capital" value={fmt(totals.principal)} />
                  <DataRow label="Cuota regular" value={fmt(totals.installment)} />
                  <DataRow label="Tipo de préstamo" value={interestType} />
                  <DataRow label="Tasa" value={`${Number(loan.interestRate)}%`} />
                  <DataRow
                    label="Fecha final"
                    value={
                      loan.interestType === 'INDEFINITE'
                        ? 'Indefinido'
                        : loan.endDate
                          ? fmtDate(loan.endDate)
                          : empty
                    }
                  />
                  <DataRow label="Creado por" value={loan.createdBy?.name ?? empty} />
                  <DataRow label="Cartera" value={loan.portfolio?.name ?? empty} />
                </div>
              </InfoPanel>
            ) : null}

            {activeTab === 'Cuotas' ? (
              <section
                className="scroll-mt-5 overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card"
                id="calendario-cuotas"
              >
                <div className="border-b border-border-soft px-5 py-4">
                  <h2 className="text-base font-semibold text-text-primary">
                    Calendario de cuotas
                  </h2>
                  <p className="mt-1 text-sm font-medium text-text-secondary">
                    Detalle de vencimientos y pagos aplicados.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left tabular-nums">
                    <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-[0.08em] text-text-secondary">
                      <tr>
                        <th className="px-5 py-3">Cuota</th>
                        <th className="px-5 py-3">Vencimiento</th>
                        <th className="px-5 py-3">Monto</th>
                        <th className="px-5 py-3">Pagado</th>
                        <th className="px-5 py-3">Pendiente</th>
                        <th className="px-5 py-3">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loan.schedule.map((row, index) => {
                        const amount = Number(row.amount);
                        const paidAmount = Number(row.paidAmount ?? 0);
                        return (
                          <tr
                            className="border-t border-border-soft text-sm font-medium text-text-primary"
                            key={row.id}
                          >
                            <td className="px-5 py-4 font-semibold text-text-primary">
                              #{index + 1}
                            </td>
                            <td className="px-5 py-4">{fmtDate(row.dueDate)}</td>
                            <td className="px-5 py-4">{fmt(amount)}</td>
                            <td className="px-5 py-4">{fmt(paidAmount)}</td>
                            <td className="px-5 py-4">
                              {fmt(getScheduleRemaining(amount, paidAmount))}
                            </td>
                            <td className="px-5 py-4">
                              <StatusBadge
                                dueDate={row.dueDate}
                                graceDays={loan.graceDays}
                                status={row.status}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}

            {activeTab === 'Pagos' ? (
              <section
                className="scroll-mt-5 overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card"
                id="recibos-pagos"
              >
                <div className="border-b border-border-soft px-5 py-4">
                  <h2 className="text-base font-semibold text-text-primary">Recibos y pagos</h2>
                  <p className="mt-1 text-sm font-medium text-text-secondary">
                    Historial de cobros registrados en este préstamo.
                  </p>
                </div>
                {loan.payments.length ? (
                  <div className="divide-y divide-border-soft">
                    {loan.payments.map((payment) => (
                      <article
                        className="grid gap-2 px-5 py-4 sm:grid-cols-[1fr_1fr_auto] sm:items-center"
                        key={payment.id}
                      >
                        <div>
                          <p className="text-sm font-semibold text-text-primary">
                            Recibo {payment.id.slice(0, 8).toUpperCase()}
                          </p>
                          <p className="mt-0.5 text-xs font-medium text-text-muted">
                            {fmtDate(payment.paymentDate)} ? {payment.paymentMethod ?? 'Sin método'}
                          </p>
                        </div>
                        <p className="text-xs font-medium text-text-secondary">
                          Recibido por {payment.receivedBy?.name ?? '—'}
                        </p>
                        <p className="text-base font-semibold tabular-nums text-primary-accent">
                          {fmt(payment.amount)}
                        </p>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="px-5 py-8 text-center text-sm font-medium text-text-muted">
                    Todavía no hay pagos registrados.
                  </p>
                )}
              </section>
            ) : null}
          </div>

          {activeTab === 'Resumen' ? (
            <aside className="contents">
              <div className="scroll-mt-5" id="saldo-anticipado">
                <InfoPanel icon={<CircleDollarSign className="h-5 w-5" />} title="Saldo anticipado">
                  <label className="mb-3 block">
                    <span className="mb-2 block text-sm font-semibold text-text-secondary">
                      Fecha de saldo
                    </span>
                    <DatePickerInput
                      className="h-10 w-full rounded-control-comfortable border border-primary-border bg-card px-3 text-sm font-bold text-text-primary outline-none"
                      onChange={setPayoffDate}
                      value={payoffDate}
                    />
                  </label>
                  <DataRow
                    label="Capital pendiente"
                    tone="text-text-primary"
                    value={payoffQuote ? fmt(payoffQuote.capitalOutstanding) : empty}
                  />
                  <DataRow
                    label="Interés generado"
                    tone="text-state-warning"
                    value={payoffQuote ? fmt(payoffQuote.earnedInterest) : empty}
                  />
                  <DataRow
                    label="Interés futuro descontado"
                    tone="text-primary-accent"
                    value={payoffQuote ? fmt(payoffQuote.unearnedInterestDiscount) : empty}
                  />
                  <DataRow label="Días generados" value={payoffQuote?.daysGenerated ?? empty} />
                  <DataRow
                    label="Interés diario"
                    value={payoffQuote ? fmt(payoffQuote.dailyInterest) : empty}
                  />
                  <DataRow
                    label="Mora/cargos"
                    value={payoffQuote ? fmt(payoffQuote.fees) : empty}
                  />
                  <DataRow
                    label="Total para saldar"
                    tone="text-text-primary"
                    value={payoffQuote ? fmt(payoffQuote.totalToPay) : empty}
                  />
                </InfoPanel>
              </div>

              {loan.interestType === 'INDEFINITE' && loan.status === 'ACTIVE' ? (
                <InfoPanel icon={<Plus className="h-5 w-5" />} title="Agregar capital">
                  <div className="space-y-3">
                    <label className="block">
                      <span className="mb-2 block text-sm font-semibold text-text-secondary">
                        Monto
                      </span>
                      <input
                        className="h-10 w-full rounded-control-comfortable border border-primary-border bg-card px-3 text-sm font-bold text-text-primary outline-none"
                        inputMode="decimal"
                        onChange={(event) => setCapitalAmount(event.target.value)}
                        placeholder="0.00"
                        value={capitalAmount}
                      />
                    </label>
                    <label className="block">
                      <span className="mb-2 block text-sm font-semibold text-text-secondary">
                        Fecha efectiva
                      </span>
                      <DatePickerInput
                        className="h-10 w-full rounded-control-comfortable border border-primary-border bg-card px-3 text-sm font-bold text-text-primary outline-none"
                        onChange={setCapitalDate}
                        value={capitalDate}
                      />
                    </label>
                    <textarea
                      className="h-20 w-full resize-none rounded-control-comfortable border border-primary-border bg-card px-3 py-2 text-sm font-medium text-text-primary outline-none"
                      onChange={(event) => setCapitalNotes(event.target.value)}
                      placeholder="Notas"
                      value={capitalNotes}
                    />
                    {capitalError ? (
                      <p className="text-sm font-semibold text-state-danger">{capitalError}</p>
                    ) : null}
                    <button
                      className="h-10 w-full rounded-full bg-primary-accent text-sm font-bold text-white disabled:opacity-60"
                      disabled={capitalSaving}
                      onClick={handleAddCapital}
                      type="button"
                    >
                      {capitalSaving ? 'Guardando...' : 'Agregar capital'}
                    </button>
                  </div>
                </InfoPanel>
              ) : null}
            </aside>
          ) : null}
        </section>
      </div>
      {openReceipt && (
        <LoanDisbursementReceiptModal onClose={() => setOpenReceipt(null)} receipt={openReceipt} />
      )}
    </main>
  );
}
