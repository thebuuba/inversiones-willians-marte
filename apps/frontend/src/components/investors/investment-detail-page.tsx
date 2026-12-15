'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  ChevronDown,
  ExternalLink,
  History,
  Landmark,
  Lock,
  Pencil,
  Plus,
  Printer,
  ReceiptText,
  X,
} from 'lucide-react';
import {
  addInvestmentCapital,
  getInvestment,
  updateInvestment,
  withdrawInvestmentCapital,
} from '@/lib/api/investments';
import {
  fetchClientCache,
  invalidateClientCache,
  invalidateClientCachePrefix,
  readClientCache,
  writeClientCache,
} from '@/lib/client-cache';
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

function MoneyAmount({
  value,
  mutedClass = 'text-text-muted/75',
}: {
  value: number | string;
  mutedClass?: string;
}) {
  const formatted = fmt(value);
  const dotIndex = formatted.lastIndexOf('.');
  if (dotIndex === -1) return <>{formatted}</>;
  return (
    <>
      {formatted.slice(0, dotIndex)}
      <span className={`font-semibold ${mutedClass}`}>{formatted.slice(dotIndex)}</span>
    </>
  );
}
const fmtDate = (s: string | Date) =>
  new Date(s).toLocaleDateString('es-DO', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

const toInputDate = (s?: string | Date | null) => {
  if (!s) return new Date().toISOString().slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
};

const round2 = (value: number) => Math.round(value * 100) / 100;

const TABS = ['Historial de pagos', 'Movimientos de capital', 'Historial', 'Recibos'];

type InvestmentHistoryEvent = {
  id: string;
  type: 'Inversión' | 'Capital' | 'Retiro' | 'Pago';
  title: string;
  detail?: string;
  amount: number;
  signedPrefix?: '+' | '−';
  author: string;
  createdAt: string;
};

type MovementReceiptState = {
  movement: InvestorInvestmentMovementItem;
  previousCapital: number;
  previousMonthlyPayment: number;
  resultingCapital: number;
  resultingMonthlyPayment: number;
};

function extractErrorMessage(err: unknown, fallback: string) {
  if (err && typeof err === 'object') {
    const response = (err as { response?: { data?: { message?: string | string[] } } }).response;
    const msg = response?.data?.message;
    if (Array.isArray(msg) && msg.length > 0) return String(msg[0]);
    if (typeof msg === 'string' && msg.trim()) return msg;
    if ('message' in err && typeof (err as { message?: unknown }).message === 'string') {
      const m = (err as { message: string }).message;
      if (m && !m.startsWith('Request failed')) return m;
    }
  }
  return fallback;
}

export function InvestmentDetailPage({ investmentId }: { investmentId: string }) {
  const [tab, setTab] = useState<number>(0);
  const cachedInitial = readClientCache<InvestorInvestmentDetail>(`investment:${investmentId}`);
  const [investment, setInvestment] = useState<InvestorInvestmentDetail | null>(
    cachedInitial?.data ?? null,
  );
  const [loading, setLoading] = useState(!cachedInitial);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentRefreshError, setPaymentRefreshError] = useState(false);

  // Add capital modal state
  const [showAddCapital, setShowAddCapital] = useState(false);
  const [amount, setAmount] = useState('');
  const [movementDate, setMovementDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Withdraw capital modal state
  const [showWithdrawCapital, setShowWithdrawCapital] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawDate, setWithdrawDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [withdrawNotes, setWithdrawNotes] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);

  // Edit investment modal state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editTerm, setEditTerm] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editStatus, setEditStatus] = useState<'ACTIVE' | 'CLOSED'>('ACTIVE');
  const [editCapital, setEditCapital] = useState('');
  const [editRate, setEditRate] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Receipts
  const [movementReceipt, setMovementReceipt] = useState<MovementReceiptState | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<InvestorPaymentItem | null>(null);
  const [showInvestmentReceipt, setShowInvestmentReceipt] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const cached = readClientCache<InvestorInvestmentDetail>(`investment:${investmentId}`);
    if (cached && !cached.stale) {
      return;
    }
    fetchClientCache(`investment:${investmentId}`, () => getInvestment(investmentId), 30_000)
      .then((fresh) => {
        if (!cancelled) setInvestment(fresh);
      })
      .catch(() => {
        if (!cancelled && !cached) setInvestment(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [investmentId]);

  function syncUpdatedInvestment(updated: InvestorInvestmentDetail) {
    setInvestment(updated);
    writeClientCache(`investment:${investmentId}`, updated, 30_000);
    invalidateClientCache(`investor:${updated.investorId}`);
    invalidateClientCache('investors');
    invalidateClientCachePrefix('cash:');
    invalidateClientCachePrefix('cash-week:');
  }

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-page px-4 pb-10 pt-2 font-sans sm:px-6">
        <div className="mb-4 h-4 w-40 animate-pulse rounded-lg bg-surface-muted-ui" />
        <div className="h-32 animate-pulse rounded-panel bg-card shadow-card" />
        <div className="mt-4 grid grid-cols-1 gap-4 py-6 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-panel bg-card shadow-card" />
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
            className="mt-4 inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-text-inverse shadow-action hover:bg-primary-hover"
            href="/inversionistas"
          >
            Volver a inversionistas
          </Link>
        </Card>
      </div>
    );
  }

  const investorHref = `/inversionistas/${investment.investorId}`;
  const isClosed = investment.status === 'CLOSED';
  const currentCapital = Number(investment.capital);
  const currentRate = Number(investment.rate);
  const currentMonthlyPayment = Number(investment.monthlyPayment);
  const statusVisual = isClosed
    ? { label: 'Retirada', className: 'bg-surface-muted-ui text-text-secondary' }
    : investmentPaymentStatusVisuals[investment.paymentStatus ?? 'SCHEDULED'];

  const movements = investment.movements ?? [];
  const payments = investment.payments ?? [];
  const hasFinancialHistory = payments.length > 0 || movements.length > 0;

  const initialCapital = round2(
    currentCapital -
      movements.reduce(
        (sum, movement) =>
          sum +
          (movement.type === 'CAPITAL_WITHDRAWAL'
            ? -Number(movement.amount)
            : Number(movement.amount)),
        0,
      ),
  );

  // Compute running capital before/after each movement (sorted oldest -> newest) for historical receipts
  const chronologicalMovements = [...movements].sort(
    (a, b) =>
      new Date(a.movementDate).getTime() - new Date(b.movementDate).getTime() ||
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const movementSnapshots = new Map<
    string,
    {
      previousCapital: number;
      resultingCapital: number;
      previousMonthlyPayment: number;
      resultingMonthlyPayment: number;
    }
  >();
  let runningCapital = initialCapital;
  for (const m of chronologicalMovements) {
    const prevCap = round2(runningCapital);
    const delta = m.type === 'CAPITAL_WITHDRAWAL' ? -Number(m.amount) : Number(m.amount);
    const nextCap = Math.max(0, round2(prevCap + delta));
    movementSnapshots.set(m.id, {
      previousCapital: prevCap,
      resultingCapital: nextCap,
      previousMonthlyPayment: round2((prevCap * currentRate) / 100),
      resultingMonthlyPayment: round2((nextCap * currentRate) / 100),
    });
    runningCapital = nextCap;
  }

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
    ...movements.map((movement) => {
      const isWithdrawal = movement.type === 'CAPITAL_WITHDRAWAL';
      return {
        id: `movement-${movement.id}`,
        type: isWithdrawal ? ('Retiro' as const) : ('Capital' as const),
        title: isWithdrawal ? 'Devolución de capital registrada' : 'Aporte de capital registrado',
        detail: movement.notes,
        amount: Number(movement.amount),
        signedPrefix: isWithdrawal ? ('−' as const) : ('+' as const),
        author: movement.createdBy?.name ?? 'Sistema',
        createdAt: movement.movementDate,
      };
    }),
    ...payments.map((payment) => ({
      id: `payment-${payment.id}`,
      type: 'Pago' as const,
      title: `Pago de ${formatPaymentPeriods(payment)}`,
      detail: `Recibo #${String(payment.receiptNumber).padStart(5, '0')}`,
      amount: Number(payment.amount),
      author: payment.receivedBy?.name ?? 'Sistema',
      createdAt: payment.paymentDate,
    })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  // Live previews for modals
  const parsedAddAmount = Number(amount.replace(/[^\d.]/g, ''));
  const validAddPreview = Number.isFinite(parsedAddAmount) && parsedAddAmount > 0;
  const previewAddCapital = validAddPreview ? round2(currentCapital + parsedAddAmount) : currentCapital;
  const previewAddMonthly = round2((previewAddCapital * currentRate) / 100);

  const parsedWithdrawAmount = Number(withdrawAmount.replace(/[^\d.]/g, ''));
  const validWithdrawPreview =
    Number.isFinite(parsedWithdrawAmount) &&
    parsedWithdrawAmount > 0 &&
    Math.round(parsedWithdrawAmount * 100) <= Math.round(currentCapital * 100);
  const previewWithdrawCapital = validWithdrawPreview
    ? Math.max(0, round2(currentCapital - parsedWithdrawAmount))
    : currentCapital;
  const previewWithdrawMonthly =
    previewWithdrawCapital > 0 ? round2((previewWithdrawCapital * currentRate) / 100) : 0;
  const isFullWithdrawal =
    validWithdrawPreview && Math.round(parsedWithdrawAmount * 100) === Math.round(currentCapital * 100);

  function openAddCapitalModal() {
    setAmount('');
    setMovementDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setError(null);
    setShowAddCapital(true);
  }

  function openWithdrawCapitalModal() {
    setWithdrawAmount('');
    setWithdrawDate(new Date().toISOString().slice(0, 10));
    setWithdrawNotes('');
    setWithdrawError(null);
    setShowWithdrawCapital(true);
  }

  function openEditInvestmentModal() {
    setEditTerm(investment?.term ?? '');
    setEditNotes(investment?.notes ?? '');
    setEditStatus(investment?.status === 'CLOSED' ? 'CLOSED' : 'ACTIVE');
    setEditCapital(String(currentCapital));
    setEditRate(String(currentRate));
    setEditStartDate(toInputDate(investment?.startDate));
    setEditError(null);
    setShowEditModal(true);
  }

  function openMovementReceipt(movement: InvestorInvestmentMovementItem) {
    const snap = movementSnapshots.get(movement.id);
    setMovementReceipt({
      movement,
      previousCapital: snap?.previousCapital ?? currentCapital,
      previousMonthlyPayment: snap?.previousMonthlyPayment ?? currentMonthlyPayment,
      resultingCapital: snap?.resultingCapital ?? currentCapital,
      resultingMonthlyPayment: snap?.resultingMonthlyPayment ?? currentMonthlyPayment,
    });
  }

  async function handleAddCapital(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountNumber = Number(amount.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
      setError('Ingresa un monto válido mayor a cero.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const prevCap = currentCapital;
      const prevMonthly = currentMonthlyPayment;
      const updated = await addInvestmentCapital(investmentId, {
        amount: amountNumber,
        movementDate,
        notes: notes.trim() || undefined,
      });
      const newMovement = updated.movements?.[0];
      syncUpdatedInvestment(updated);
      setAmount('');
      setNotes('');
      setShowAddCapital(false);
      if (newMovement) {
        setMovementReceipt({
          movement: newMovement,
          previousCapital: prevCap,
          previousMonthlyPayment: prevMonthly,
          resultingCapital: Number(updated.capital),
          resultingMonthlyPayment: Number(updated.monthlyPayment),
        });
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'No se pudo sumar el capital.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleWithdrawCapital(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountNumber = Number(withdrawAmount.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
      setWithdrawError('Ingresa un monto válido mayor a cero.');
      return;
    }
    if (Math.round(amountNumber * 100) > Math.round(currentCapital * 100)) {
      setWithdrawError(`El retiro no puede superar el capital actual (${fmt(currentCapital)}).`);
      return;
    }
    setWithdrawing(true);
    setWithdrawError(null);
    try {
      const prevCap = currentCapital;
      const prevMonthly = currentMonthlyPayment;
      const updated = await withdrawInvestmentCapital(investmentId, {
        amount: amountNumber,
        movementDate: withdrawDate,
        notes: withdrawNotes.trim() || undefined,
      });
      const newMovement = updated.movements?.[0];
      syncUpdatedInvestment(updated);
      setWithdrawAmount('');
      setWithdrawNotes('');
      setShowWithdrawCapital(false);
      if (newMovement) {
        setMovementReceipt({
          movement: newMovement,
          previousCapital: prevCap,
          previousMonthlyPayment: prevMonthly,
          resultingCapital: Number(updated.capital),
          resultingMonthlyPayment: Number(updated.monthlyPayment),
        });
      }
    } catch (err) {
      setWithdrawError(extractErrorMessage(err, 'No se pudo registrar la devolución de capital.'));
    } finally {
      setWithdrawing(false);
    }
  }

  async function handleUpdateInvestment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEditing(true);
    setEditError(null);
    try {
      const payload: {
        term?: string;
        notes?: string;
        status: 'ACTIVE' | 'CLOSED';
        capital?: number;
        rate?: number;
        startDate?: string;
      } = {
        term: editTerm.trim(),
        notes: editNotes.trim(),
        status: editStatus,
      };

      if (!hasFinancialHistory) {
        const parsedCapital = Number(editCapital.replace(/[^\d.]/g, ''));
        const parsedRate = Number(editRate.replace(/[^\d.]/g, ''));
        if (!Number.isFinite(parsedCapital) || parsedCapital <= 0) {
          setEditError('El capital debe ser un monto positivo.');
          setEditing(false);
          return;
        }
        if (!Number.isFinite(parsedRate) || parsedRate <= 0 || parsedRate > 100) {
          setEditError('La tasa mensual debe ser mayor a 0% y hasta 100%.');
          setEditing(false);
          return;
        }
        payload.capital = parsedCapital;
        payload.rate = parsedRate;
        if (editStartDate) payload.startDate = editStartDate;
      }

      const updated = await updateInvestment(investmentId, payload);
      syncUpdatedInvestment(updated);
      setShowEditModal(false);
    } catch (err) {
      setEditError(extractErrorMessage(err, 'No se pudo actualizar la inversión.'));
    } finally {
      setEditing(false);
    }
  }

  return (
    <>
      <div className="min-h-screen w-full bg-page px-4 pb-12 pt-3 font-sans text-text-primary sm:px-6 lg:px-8">
        <div className="w-full">
          {/* Cabecera abierta estilo Mercury / Stripe (sin caja flotante redundante) */}
          <header>
            <nav
              aria-label="Ruta"
              className="mb-3 flex flex-wrap items-center gap-2 text-xs font-medium text-text-muted"
            >
              <Link
                className="inline-flex items-center gap-1.5 text-text-secondary transition hover:text-text-primary"
                href={investorHref}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {investment.investor?.name ?? 'Inversionista'}
              </Link>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-text-primary tabular-nums">
                {investment.code}
              </span>
            </nav>

            <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-[29px] font-bold leading-tight text-text-primary">
                    {investment.investor?.name}
                  </h1>
                  <span
                    className={`inline-flex min-h-6 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${statusVisual.className}`}
                  >
                    {statusVisual.label}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className="mt-1 text-base font-semibold tracking-wide text-primary-accent">
                    {investment.code}
                  </p>
                  <span aria-hidden="true" className="text-text-muted">
                    ·
                  </span>
                  <p className="text-xs font-medium text-text-muted tabular-nums">
                    Inicio {investment.startDate ? fmtDate(investment.startDate) : '—'} · Plazo{' '}
                    {investment.term ?? 'Indefinido'}
                  </p>
                </div>
                {investment.notes && (
                  <p className="mt-1.5 max-w-2xl text-xs font-medium text-text-secondary">
                    {investment.notes}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {!isClosed && (
                  <button
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    onClick={() => setPaymentOpen(true)}
                    type="button"
                  >
                    <Banknote className="h-4 w-4" />
                    Pagar intereses
                  </button>
                )}
                {!isClosed && (
                  <button
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-soft bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
                    onClick={openAddCapitalModal}
                    type="button"
                  >
                    <Plus className="h-3.5 w-3.5 text-primary" />
                    Sumar capital
                  </button>
                )}
                {!isClosed && currentCapital > 0 && (
                  <button
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-soft bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
                    onClick={openWithdrawCapitalModal}
                    type="button"
                  >
                    <ArrowDownRight className="h-3.5 w-3.5 text-state-warning" />
                    Retirar capital
                  </button>
                )}
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger asChild>
                    <button
                      type="button"
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-soft bg-card px-3.5 text-xs font-semibold text-text-secondary shadow-soft transition hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      Más
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Portal>
                    <DropdownMenu.Content
                      align="end"
                      sideOffset={6}
                      className="z-50 min-w-52 overflow-hidden rounded-[20px] border border-border-soft bg-card p-1.5 text-text-primary shadow-modal"
                    >
                      <DropdownMenu.Item asChild>
                        <button
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary data-[highlighted]:bg-surface-subtle data-[highlighted]:text-text-primary"
                          onClick={openEditInvestmentModal}
                          type="button"
                        >
                          <Pencil className="h-4 w-4" />
                          Editar inversión
                        </button>
                      </DropdownMenu.Item>
                      <DropdownMenu.Item asChild>
                        <button
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary data-[highlighted]:bg-surface-subtle data-[highlighted]:text-text-primary"
                          onClick={() => setShowInvestmentReceipt(true)}
                          type="button"
                        >
                          <Printer className="h-4 w-4" />
                          Recibo de inversión
                        </button>
                      </DropdownMenu.Item>
                      {!isClosed && (
                        <>
                          <DropdownMenu.Separator className="my-1 h-px bg-border-soft" />
                          <DropdownMenu.Item asChild>
                            <Link
                              href={`/inversionistas/pago?investmentId=${investment.id}`}
                              className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary data-[highlighted]:bg-surface-subtle data-[highlighted]:text-text-primary"
                            >
                              <ExternalLink className="h-4 w-4" />
                              Abrir mesa de pagos
                            </Link>
                          </DropdownMenu.Item>
                        </>
                      )}
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
              </div>
            </div>
          </header>

          {/* Franja financiera única con personalidad (bloque carbón protagonista + 3 métricas continuas) */}
          <section
            aria-label="Resumen financiero de la inversión"
            className="mt-6 grid grid-cols-1 overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5 lg:grid-cols-12"
          >
            <div className="iwm-investor-hero-gradient relative flex flex-col justify-between gap-4 overflow-hidden px-6 py-5 text-white lg:col-span-4">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full bg-white/10"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-16 -left-8 h-36 w-36 rounded-full bg-white/10"
              />
              <div className="relative flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/60">
                  Capital actual
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-white/90 tabular-nums">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${isClosed ? 'bg-white/40' : 'bg-emerald-400'}`}
                    aria-hidden="true"
                  />
                  {investment.rate}% mensual
                </span>
              </div>
              <div className="relative">
                <p className="text-[28px] font-bold leading-none tracking-[-0.03em] text-white tabular-nums">
                  <MoneyAmount value={investment.capital} mutedClass="text-white/50" />
                </p>
                <p className="mt-2 text-xs font-medium text-white/60 tabular-nums">
                  Capital inicial {fmt(initialCapital)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 divide-y divide-border-soft sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:col-span-8">
              <div className="flex flex-col justify-between gap-3 px-6 py-5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
                  Interés pendiente
                </span>
                <div>
                  <p
                    className={`text-[22px] font-bold leading-tight tracking-[-0.025em] tabular-nums ${
                      (investment.pendingAmount ?? 0) > 0
                        ? 'text-state-danger'
                        : 'text-text-primary'
                    }`}
                  >
                    <MoneyAmount
                      value={investment.pendingAmount ?? 0}
                      mutedClass={
                        (investment.pendingAmount ?? 0) > 0
                          ? 'text-state-danger/65'
                          : 'text-text-muted/70'
                      }
                    />
                  </p>
                  <p className="mt-1.5 text-xs font-medium text-text-muted tabular-nums">
                    {(investment.pendingMonths ?? 0) > 0
                      ? `${investment.pendingMonths} ${investment.pendingMonths === 1 ? 'mes por pagar' : 'meses por pagar'}`
                      : 'Al día · Interés simple'}
                  </p>
                </div>
              </div>

              <div className="flex flex-col justify-between gap-3 px-6 py-5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
                  Retorno mensual
                </span>
                <div>
                  <p className="text-[22px] font-bold leading-tight tracking-[-0.025em] text-text-primary tabular-nums">
                    <MoneyAmount value={investment.monthlyPayment} />
                  </p>
                  <p className="mt-1.5 text-xs font-medium text-text-muted">
                    Interés simple pactado
                  </p>
                </div>
              </div>

              <div className="flex flex-col justify-between gap-3 px-6 py-5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
                  Próximo vencimiento
                </span>
                <div>
                  <p className="text-[22px] font-bold leading-tight tracking-[-0.025em] text-text-primary tabular-nums">
                    {investment.nextDueDate ? fmtDate(investment.nextDueDate) : '—'}
                  </p>
                  <p className="mt-1.5 text-xs font-medium text-text-muted tabular-nums">
                    Plazo {investment.term ?? 'Indefinido'}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Tabs directos sobre el lienzo + ledger tabular enfocado en los movimientos */}
          <div className="mt-7">
            <nav
              aria-label="Secciones de la inversión"
              className="scrollbar-none flex w-full gap-7 overflow-x-auto border-b border-border-soft"
              role="tablist"
            >
              {TABS.map((label, index) => (
                <button
                  aria-selected={tab === index}
                  className={`relative -mb-px shrink-0 border-b-2 pb-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    tab === index
                      ? 'border-primary text-text-primary'
                      : 'border-transparent text-text-muted hover:text-text-primary'
                  }`}
                  key={label}
                  onClick={() => setTab(index)}
                  role="tab"
                  type="button"
                >
                  {label}
                  {index === 0 && payments.length > 0 && (
                    <span className="ml-1.5 text-xs font-medium text-text-muted tabular-nums">
                      {payments.length}
                    </span>
                  )}
                  {index === 1 && movements.length > 0 && (
                    <span className="ml-1.5 text-xs font-medium text-text-muted tabular-nums">
                      {movements.length}
                    </span>
                  )}
                </button>
              ))}
            </nav>

            <section className="mt-4 overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
              {tab === 0 && (
                <div className="min-h-[260px]" role="tabpanel">
                  {payments.length === 0 ? (
                    <div className="p-5 sm:p-6">
                      <EmptyState
                        icon={ReceiptText}
                        title="Aún no hay pagos"
                        description="Los pagos registrados aparecerán aquí con su fecha, método, monto y recibo."
                        actionLabel="Registrar primer pago"
                        onAction={() => setPaymentOpen(true)}
                      />
                    </div>
                  ) : (
                    <>
                      <div className="hidden grid-cols-[1.5fr_1fr_0.9fr_1fr_auto] items-center gap-4 border-b border-border-soft px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted sm:grid">
                        <span>Período</span>
                        <span>Fecha</span>
                        <span>Método</span>
                        <span>Monto</span>
                        <span className="sr-only">Acción</span>
                      </div>
                      <div className="divide-y divide-border-soft">
                        {payments.map((payment) => (
                          <div
                            key={payment.id}
                            className="grid grid-cols-1 gap-2 px-5 py-3.5 transition hover:bg-surface-subtle/60 sm:grid-cols-[1.5fr_1fr_0.9fr_1fr_auto] sm:items-center sm:gap-4 sm:px-6"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-text-primary">
                                  {formatPaymentPeriods(payment)}
                                </p>
                                <span className="text-xs font-medium text-text-muted tabular-nums">
                                  #{String(payment.receiptNumber).padStart(5, '0')}
                                </span>
                              </div>
                              {(payment.reference || payment.notes) && (
                                <p className="mt-0.5 truncate text-xs font-medium text-text-muted">
                                  {payment.reference ? `Ref. ${payment.reference}` : ''}
                                  {payment.reference && payment.notes ? ' · ' : ''}
                                  {payment.notes ?? ''}
                                </p>
                              )}
                            </div>
                            <span className="text-xs font-medium text-text-secondary tabular-nums sm:text-sm">
                              {fmtDate(payment.paymentDate)}
                            </span>
                            <div>
                              <span className="inline-flex rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11.5px] font-medium text-text-secondary">
                                {payment.paymentMethod ?? 'Efectivo'}
                              </span>
                            </div>
                            <span className="text-sm font-bold text-primary tabular-nums">
                              {fmt(payment.amount)}
                            </span>
                            <button
                              aria-label={`Ver recibo ${payment.receiptNumber}`}
                              className="inline-flex h-8 w-fit items-center gap-1.5 rounded-lg border border-border-soft bg-card px-3 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
                              onClick={() => setSelectedPayment(payment)}
                              type="button"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              Recibo
                            </button>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              {tab === 1 && (
                <div className="min-h-[260px]" role="tabpanel">
                  {movements.length === 0 ? (
                    <div className="p-5 sm:p-6">
                      <EmptyState
                        icon={Landmark}
                        title="Sin movimientos de capital"
                        description="Los aportes y devoluciones de capital quedarán organizados aquí con su fecha, nota y comprobante."
                        actionLabel="Sumar capital"
                        onAction={openAddCapitalModal}
                      />
                    </div>
                  ) : (
                    <div className="divide-y divide-border-soft">
                      {movements.map((movement) => {
                        const isWithdrawal = movement.type === 'CAPITAL_WITHDRAWAL';
                        return (
                          <div
                            key={movement.id}
                            className="flex flex-col gap-3 px-5 py-4 transition hover:bg-surface-subtle/60 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                          >
                            <div className="flex min-w-0 items-center gap-3.5">
                              <span
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                  isWithdrawal
                                    ? 'bg-state-warning-bg text-state-warning'
                                    : 'bg-primary-soft text-primary'
                                }`}
                              >
                                {isWithdrawal ? (
                                  <ArrowDownRight className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-text-primary">
                                  {isWithdrawal ? 'Devolución de capital' : 'Aporte de capital'}
                                </p>
                                <p className="text-xs font-medium text-text-muted tabular-nums">
                                  {fmtDate(movement.movementDate)}
                                  {movement.createdBy?.name
                                    ? ` · Por ${movement.createdBy.name}`
                                    : ''}
                                </p>
                                {movement.notes && (
                                  <p className="mt-1 text-xs font-medium text-text-secondary">
                                    {movement.notes}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-4">
                              <span
                                className={`text-sm font-bold tabular-nums ${
                                  isWithdrawal ? 'text-state-warning' : 'text-primary'
                                }`}
                              >
                                {isWithdrawal
                                  ? `−${fmt(movement.amount)}`
                                  : `+${fmt(movement.amount)}`}
                              </span>
                              <button
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-soft bg-card px-3 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
                                onClick={() => openMovementReceipt(movement)}
                                type="button"
                              >
                                <Printer className="h-3.5 w-3.5" />
                                Comprobante
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 2 && <InvestmentHistoryTab events={historyEvents} />}

              {tab === 3 && (
                <InvestmentReceiptsTab onOpenReceipt={setSelectedPayment} payments={payments} />
              )}
            </section>
          </div>
        </div>
      </div>

      {/* Modal: Sumar capital */}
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
                  <Plus className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-text-primary">Sumar capital</h2>
                  <p className="text-sm font-medium text-text-muted">
                    Aumenta el capital activo de {investment.code}.
                  </p>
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
                <span className="mb-2 block text-sm font-semibold text-text-secondary">
                  Monto a aportar (RD$)
                </span>
                <input
                  className="h-11 w-full rounded-xl border border-border-strong-ui bg-card px-4 text-sm font-medium text-text-primary outline-none focus:border-primary"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="100,000"
                />
              </label>

              {validAddPreview && (
                <div className="grid grid-cols-2 gap-3 rounded-2xl border border-border-soft bg-surface-subtle p-3.5">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                      Nuevo capital
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-primary tabular-nums">
                      {fmt(previewAddCapital)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                      Nuevo retorno mensual
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-text-primary tabular-nums">
                      {fmt(previewAddMonthly)}
                    </p>
                  </div>
                </div>
              )}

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
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-text-inverse shadow-action hover:bg-primary-hover disabled:opacity-60"
                disabled={saving}
                type="submit"
              >
                <Plus className="h-4 w-4" />
                {saving ? 'Guardando...' : 'Confirmar aporte'}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* Modal: Retirar capital */}
      {showWithdrawCapital && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-4 py-6 backdrop-blur-[2px]"
          onClick={() => setShowWithdrawCapital(false)}
        >
          <section
            className="w-full max-w-lg rounded-[20px] border border-border-soft bg-card p-6 shadow-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-state-warning-bg text-state-warning">
                  <ArrowDownRight className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-text-primary">Retirar capital</h2>
                  <p className="text-sm font-medium text-text-muted tabular-nums">
                    Capital disponible: {fmt(currentCapital)}
                  </p>
                </div>
              </div>
              <button
                aria-label="Cerrar"
                className="rounded-xl p-2 text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
                onClick={() => setShowWithdrawCapital(false)}
                type="button"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleWithdrawCapital} className="space-y-4">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <label
                    htmlFor="withdraw-capital-amount"
                    className="text-sm font-semibold text-text-secondary"
                  >
                    Monto a devolver (RD$)
                  </label>
                  <button
                    type="button"
                    onClick={() => setWithdrawAmount(String(currentCapital))}
                    className="rounded-full bg-surface-subtle px-3 py-1 text-xs font-semibold text-text-primary transition hover:bg-surface-muted-ui"
                  >
                    Retirar todo el capital
                  </button>
                </div>
                <input
                  id="withdraw-capital-amount"
                  className="h-11 w-full rounded-xl border border-border-strong-ui bg-card px-4 text-sm font-medium text-text-primary outline-none focus:border-primary"
                  inputMode="decimal"
                  value={withdrawAmount}
                  onChange={(event) => setWithdrawAmount(event.target.value)}
                  placeholder="Ej. 50000"
                />
              </div>

              {validWithdrawPreview && (
                <div className="grid grid-cols-2 gap-3 rounded-2xl border border-border-soft bg-surface-subtle p-3.5">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                      Nuevo capital
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-text-primary tabular-nums">
                      {fmt(previewWithdrawCapital)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                      Nuevo retorno mensual
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-text-primary tabular-nums">
                      {fmt(previewWithdrawMonthly)}
                    </p>
                  </div>
                </div>
              )}

              {isFullWithdrawal && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-state-warning/30 bg-state-warning-bg/70 p-3.5 text-xs font-medium text-state-warning">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Retirar el 100% dejará el capital en RD$ 0.00 y cerrará automáticamente esta
                    inversión como <strong>Retirada</strong>.
                  </span>
                </div>
              )}

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-text-secondary">
                  Fecha de devolución
                </span>
                <input
                  className="h-11 w-full rounded-xl border border-border-strong-ui bg-card px-4 text-sm font-medium text-text-primary outline-none focus:border-primary"
                  type="date"
                  value={withdrawDate}
                  onChange={(event) => setWithdrawDate(event.target.value)}
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-text-secondary">
                  Nota / Referencia
                </span>
                <textarea
                  className="h-24 w-full resize-none rounded-xl border border-border-strong-ui bg-card px-4 py-3 text-sm font-medium text-text-primary outline-none focus:border-primary"
                  value={withdrawNotes}
                  onChange={(event) => setWithdrawNotes(event.target.value)}
                  placeholder="Ej. Transferencia bancaria, motivo del retiro..."
                />
              </label>

              {withdrawError && (
                <p className="text-sm font-semibold text-state-danger">{withdrawError}</p>
              )}

              <button
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-text-inverse shadow-action hover:bg-primary-hover disabled:opacity-60"
                disabled={withdrawing}
                type="submit"
              >
                <ArrowDownRight className="h-4 w-4" />
                {withdrawing ? 'Registrando retiro...' : 'Confirmar retiro de capital'}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* Modal: Editar inversión */}
      {showEditModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-4 py-6 backdrop-blur-[2px]"
          onClick={() => setShowEditModal(false)}
        >
          <section
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[20px] border border-border-soft bg-card p-6 shadow-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <Pencil className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-text-primary">Editar inversión</h2>
                  <p className="text-sm font-medium text-text-muted">{investment.code}</p>
                </div>
              </div>
              <button
                aria-label="Cerrar"
                className="rounded-xl p-2 text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
                onClick={() => setShowEditModal(false)}
                type="button"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateInvestment} className="space-y-4">
              <div>
                <span className="mb-2 block text-sm font-semibold text-text-secondary">Estado</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: 'ACTIVE', label: 'Activa' },
                      { value: 'CLOSED', label: 'Retirada' },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setEditStatus(option.value)}
                      className={`h-11 rounded-xl border text-sm font-semibold transition ${
                        editStatus === option.value
                          ? 'border-primary bg-primary text-text-inverse'
                          : 'border-border-soft bg-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-text-secondary">Plazo</span>
                <input
                  className="h-11 w-full rounded-xl border border-border-strong-ui bg-card px-4 text-sm font-medium text-text-primary outline-none focus:border-primary"
                  value={editTerm}
                  onChange={(event) => setEditTerm(event.target.value)}
                  placeholder="Ej. Indefinido, 12 meses"
                />
              </label>

              {hasFinancialHistory ? (
                <div className="flex items-start gap-2.5 rounded-2xl border border-border-soft bg-surface-subtle p-3.5 text-xs font-medium text-text-secondary">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
                  <span>
                    Capital, tasa y fecha de inicio están bloqueados porque esta inversión ya tiene
                    pagos o movimientos. Usa <strong>Sumar capital</strong> o{' '}
                    <strong>Retirar capital</strong> para preservar el historial contable.
                  </span>
                </div>
              ) : (
                <div className="space-y-3 rounded-2xl border border-border-soft bg-surface-subtle p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">
                    Condiciones financieras (sin historial aún)
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-text-secondary">
                        Capital (RD$)
                      </span>
                      <input
                        className="h-10 w-full rounded-xl border border-border-strong-ui bg-card px-3 text-sm font-medium text-text-primary outline-none focus:border-primary"
                        inputMode="decimal"
                        value={editCapital}
                        onChange={(event) => setEditCapital(event.target.value)}
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-text-secondary">
                        Tasa mensual (%)
                      </span>
                      <input
                        className="h-10 w-full rounded-xl border border-border-strong-ui bg-card px-3 text-sm font-medium text-text-primary outline-none focus:border-primary"
                        inputMode="decimal"
                        value={editRate}
                        onChange={(event) => setEditRate(event.target.value)}
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-text-secondary">
                      Fecha de inicio
                    </span>
                    <input
                      className="h-10 w-full rounded-xl border border-border-strong-ui bg-card px-3 text-sm font-medium text-text-primary outline-none focus:border-primary"
                      type="date"
                      value={editStartDate}
                      onChange={(event) => setEditStartDate(event.target.value)}
                    />
                  </label>
                </div>
              )}

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-text-secondary">Notas</span>
                <textarea
                  className="h-24 w-full resize-none rounded-xl border border-border-strong-ui bg-card px-4 py-3 text-sm font-medium text-text-primary outline-none focus:border-primary"
                  value={editNotes}
                  onChange={(event) => setEditNotes(event.target.value)}
                  placeholder="Observaciones internas sobre esta inversión"
                />
              </label>

              {editError && <p className="text-sm font-semibold text-state-danger">{editError}</p>}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  className="inline-flex h-11 items-center rounded-xl border border-border-soft bg-card px-4 text-sm font-semibold text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
                  onClick={() => setShowEditModal(false)}
                  type="button"
                >
                  Cancelar
                </button>
                <button
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-text-inverse shadow-action hover:bg-primary-hover disabled:opacity-60"
                  disabled={editing}
                  type="submit"
                >
                  {editing ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {movementReceipt && investment.investor && (
        <CapitalAdditionReceiptModal
          movement={movementReceipt.movement}
          investor={investment.investor}
          investment={investment}
          previousCapital={movementReceipt.previousCapital}
          previousMonthlyPayment={movementReceipt.previousMonthlyPayment}
          resultingCapital={movementReceipt.resultingCapital}
          resultingMonthlyPayment={movementReceipt.resultingMonthlyPayment}
          onClose={() => setMovementReceipt(null)}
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
          invalidateClientCache(`investment:${investmentId}`);
          void getInvestment(investmentId)
            .then(syncUpdatedInvestment)
            .catch(() => setPaymentRefreshError(true));
        }}
      />
    </>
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
        className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover"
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
    Retiro: { icon: ArrowDownRight, className: 'bg-state-warning-bg text-state-warning' },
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
            Creación, aportes, retiros de capital y pagos organizados por fecha.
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
                        <span
                          className={`text-sm font-bold tabular-nums ${
                            event.type === 'Retiro' ? 'text-state-warning' : 'text-primary'
                          }`}
                        >
                          {event.signedPrefix ? `${event.signedPrefix}${fmt(event.amount)}` : fmt(event.amount)}
                        </span>
                      </div>
                      <h3 className="mt-2 text-sm font-semibold text-text-primary">
                        {event.title}
                      </h3>
                      {event.detail && (
                        <p className="mt-1 text-xs font-medium text-text-secondary">
                          {event.detail}
                        </p>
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
                    {formatPaymentPeriods(payment)}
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
