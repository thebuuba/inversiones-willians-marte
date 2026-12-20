'use client';

import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';

import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, FileText, Landmark, Loader2, Save, Settings2 } from 'lucide-react';
import { isNoLateFeePortfolio } from '@inversiones/shared';
import { formatLoanCode } from '@/lib/codes';
import { getLoan, updateLoan, type LoanDetail } from '@/lib/api/loans';
import { invalidateCachePrefix } from '@/lib/use-client-cache';
import { readClientCache, writeClientCache } from '@/lib/client-cache';
import { formatDop } from '@/lib/currency';
import { formatMonthlyInterestRate, getMonthlyInterestRate } from '@/lib/loan-type';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { polymetInputClass, polymetTextareaClass } from '@/components/ui/polymet-form-primitives';
import { cn } from '@/lib/utils';
import { LoanLateFeeSection } from './loan-optional-sections';

const fmt = (n: number | string) => formatDop(n, { decimals: 2, space: true });

const statusOptions = [
  { value: 'ACTIVE', label: 'Activo' },
  { value: 'PAID', label: 'Pagado' },
  { value: 'OVERDUE', label: 'Vencido' },
  { value: 'RESTRUCTURED', label: 'Reestructurado' },
  { value: 'WRITTEN_OFF', label: 'Castigado' },
];

export function EditLoanPage({ loanId }: { loanId: string }) {
  return <EditLoanForm key={loanId} loanId={loanId} />;
}

function EditLoanForm({ loanId }: { loanId: string }) {
  const router = useRouter();
  const [loan, setLoan] = useState<LoanDetail | null>(() => readClientCache<LoanDetail>(`loan:${loanId}`)?.data ?? null);
  const edited = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(() => !readClientCache(`loan:${loanId}`));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [notes, setNotes] = useState(loan?.notes ?? '');
  const [status, setStatus] = useState(loan?.status ?? 'ACTIVE');
  const [interestRate, setInterestRate] = useState(() => loan ? String(getMonthlyInterestRate(loan.interestRate, loan.paymentFreq)) : '');
  const [lateFeeEnabled, setLateFeeEnabled] = useState(loan?.lateFeeEnabled ?? false);
  const [lateFeeMode, setLateFeeMode] = useState<'PER_INSTALLMENT' | 'DAILY'>(loan?.lateFeeMode ?? 'PER_INSTALLMENT');
  const [lateFeeCalculation, setLateFeeCalculation] = useState<'PERCENTAGE' | 'AMOUNT'>(
    loan?.lateFeeCalculation ?? 'PERCENTAGE',
  );
  const [lateFeeValue, setLateFeeValue] = useState(String(Number(loan?.lateFeeValue ?? 5)));
  const [lateFeeGraceDays, setLateFeeGraceDays] = useState(String(loan?.lateFeeGraceDays ?? 5));

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setLoading(!readClientCache(`loan:${loanId}`));
      setError(null);
    });
    getLoan(loanId)
      .then((data) => {
        if (!active) return;
        writeClientCache(`loan:${loanId}`, data, 60_000);
        setLoan(data);
        if (edited.current) return;
        setNotes(data.notes ?? '');
        setStatus(data.status);
        setInterestRate(String(getMonthlyInterestRate(data.interestRate, data.paymentFreq)));
        setLateFeeEnabled(data.lateFeeEnabled ?? false);
        setLateFeeMode(data.lateFeeMode ?? 'PER_INSTALLMENT');
        setLateFeeCalculation(data.lateFeeCalculation ?? 'PERCENTAGE');
        setLateFeeValue(String(Number(data.lateFeeValue ?? 5)));
        setLateFeeGraceDays(String(data.lateFeeGraceDays ?? 5));
      })
      .catch(() => { if (active) setError('No se pudo cargar el préstamo.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loanId, loadAttempt]);

  const handleSave = async () => {
    if (!loan) return;
    setSaving(true);
    setError(null);
    try {
      await updateLoan(loanId, {
        notes: notes.trim() || undefined,
        lateFeeEnabled,
        lateFeeMode,
        lateFeeCalculation,
        lateFeeValue: Number(lateFeeValue),
        lateFeeGraceDays: Number(lateFeeGraceDays),
      });
      invalidateAfterLoanMutation({ loanId, clientId: loan.clientId, portfolioId: loan.portfolio?.id, includeCash: false });
      invalidateCachePrefix('loan:');
      invalidateCachePrefix('loans:');
      invalidateCachePrefix('client:');
      invalidateCachePrefix('clients:');
      router.push(`/prestamos/${loanId}`);
    } catch {
      setError('Error al guardar los cambios.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <PagePanelSkeleton variant="form" tone="client" label="Cargando préstamo" />
    );
  }

  if (!loan) {
    return (
      <main onChangeCapture={() => { edited.current = true; }} className="min-h-screen bg-page p-5">
        <div className="w-full rounded-panel bg-card p-6 shadow-card">
          <p role="alert" className="text-sm font-medium text-state-danger">
            {error ?? 'Préstamo no encontrado.'}
          </p>
          <button
            type="button"
            className="mt-4 mr-4 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-text-inverse shadow-action"
            onClick={() => {
              setLoading(true);
              setError(null);
              setLoadAttempt((value) => value + 1);
            }}
          >
            Reintentar
          </button>
          <Link
            className="mt-4 inline-flex rounded-full bg-primary-soft px-5 py-3 text-sm font-bold text-primary"
            href={`/prestamos/${loanId}`}
          >
            Volver al préstamo
          </Link>
        </div>
      </main>
    );
  }

  const nextInstallment = loan.schedule.find(
    (row) => row.status !== 'PAID' && row.status !== 'CANCELLED',
  );

  return (
    <main onChangeCapture={() => { edited.current = true; }} className="min-h-screen w-full bg-page text-text-primary">
      <div className="w-full space-y-6 px-4 pb-10 pt-2 sm:px-6 xl:px-8">
        <Link
          className="inline-flex items-center gap-2 rounded-full bg-card px-4 py-2.5 text-sm font-semibold text-primary shadow-soft transition hover:bg-primary-soft"
          href={`/prestamos/${loanId}`}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al préstamo
        </Link>

        <header className="iwm-client-hero-gradient rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
          <div className="flex items-center gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white/15">
              <Landmark className="size-6" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight tabular-nums">Editar préstamo #{formatLoanCode(loan.loanNumber)}</h1>
              <p className="mt-2 break-words text-sm text-white/80">
                {loan.client.firstName} {loan.client.lastName} · {loan.portfolio?.name ?? 'Sin cartera'}
              </p>
            </div>
          </div>
          <dl className="mt-5 flex flex-wrap gap-3 border-t border-white/20 pt-5">
            <div className="flex flex-wrap items-center gap-3 rounded-full bg-white/15 px-5 py-3">
              <dt className="text-xs text-white/80">Capital original</dt>
              <dd className="font-bold tabular-nums"><ScaledMoney value={Number(loan.principal)} decimals={2} /></dd>
            </div>
            <div className="flex flex-wrap items-center gap-3 rounded-full bg-white/15 px-5 py-3">
              <dt className="text-xs text-white/80">Balance pendiente</dt>
              <dd className="font-bold tabular-nums"><ScaledMoney value={Number(loan.balance)} decimals={2} /></dd>
            </div>
          </dl>
        </header>

        <div className="grid items-start gap-6 xl:grid-cols-12">
          <div className="min-w-0 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5 xl:col-span-8">
            <div className="space-y-6">
              {error && (
                <div role="alert" className="rounded-2xl bg-state-danger-bg px-4 py-3 text-sm text-state-danger">
                  {error}
                </div>
              )}

              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <Settings2 className="size-5" aria-hidden="true" />
                </span>
                <h2 className="text-[15px] font-bold text-text-primary">Condiciones financieras</h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-loan-status" className="mb-1.5 block text-sm font-semibold text-text-secondary">
                    Estado
                  </label>
                  <select
                    id="edit-loan-status"
                    value={status}
                    disabled
                    onChange={(e) => setStatus(e.target.value)}
                    className={cn(polymetInputClass, 'cursor-not-allowed appearance-none rounded-full disabled:text-text-secondary')}
                  >
                    {statusOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="edit-loan-rate" className="mb-1.5 block text-sm font-semibold text-text-secondary">
                    Tasa mensual (%)
                  </label>
                  <input
                    id="edit-loan-rate"
                    type="number"
                    step="0.01"
                    min="0"
                    disabled
                    value={interestRate}
                    onChange={(e) => setInterestRate(e.target.value)}
                    className={cn(polymetInputClass, 'cursor-not-allowed rounded-full tabular-nums disabled:text-text-secondary')}
                  />
                </div>
              </div>
              <p className="-mt-3 text-xs text-text-muted tabular-nums">
                Para cambiar el estado o la tasa ({formatMonthlyInterestRate(loan.interestRate, loan.paymentFreq)}) utiliza las
                operaciones de cobro, abono o reestructuración del préstamo.
              </p>

              <div onClickCapture={() => { edited.current = true; }}>
                <LoanLateFeeSection
                  portfolioReady={true}
                  noLateFeePortfolio={isNoLateFeePortfolio(loan.portfolio)}
                  lateFeeEnabled={lateFeeEnabled}
                  onLateFeeEnabledChange={setLateFeeEnabled}
                  lateFeeMode={lateFeeMode}
                  onLateFeeModeChange={setLateFeeMode}
                  lateFeeCalculation={lateFeeCalculation}
                  onLateFeeCalculationChange={setLateFeeCalculation}
                  lateFeeValue={lateFeeValue}
                  onLateFeeValueChange={setLateFeeValue}
                  lateFeeGraceDays={lateFeeGraceDays}
                  onLateFeeGraceDaysChange={setLateFeeGraceDays}
                />
              </div>

              <div>
                <label htmlFor="edit-loan-notes" className="mb-3 flex items-center gap-3 text-sm font-semibold text-text-secondary">
                  <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <FileText className="size-5" aria-hidden="true" />
                  </span>
                  Notas
                </label>
                <textarea
                  id="edit-loan-notes"
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notas del préstamo..."
                  className={cn(polymetTextareaClass, 'rounded-2xl px-5 py-4')}
                />
              </div>
            </div>
          </div>
          <aside className="min-w-0 space-y-6 xl:sticky xl:top-[84px] xl:col-span-4">
            <section
              className="iwm-client-hero-gradient rounded-panel p-6 text-white shadow-card"
              aria-label="Vista previa del contrato"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-white/80">
                Contrato · Vista previa
              </p>
              <h2 className="mt-5 text-sm font-medium">Próxima cuota del calendario</h2>
              <p className="mt-2 break-words text-3xl font-bold tracking-tight tabular-nums">
                {nextInstallment
                  ? fmt(
                      Math.max(
                        0,
                        Number(nextInstallment.amount) - Number(nextInstallment.paidAmount ?? 0),
                      ),
                    )
                  : 'Sin cuotas pendientes'}
              </p>
              <dl className="mt-5 divide-y divide-white/20 text-sm tabular-nums">
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Total intereses del contrato</dt>
                  <dd className="font-bold">
                    {fmt(Math.max(0, Number(loan.totalAmount) - Number(loan.principal)))}
                  </dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Total a pagar</dt>
                  <dd className="font-bold">{fmt(loan.totalAmount)}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Vencimiento</dt>
                  <dd className="font-bold">
                    {loan.interestType === 'INDEFINITE'
                      ? 'Sin fecha final'
                      : loan.endDate
                        ? new Date(loan.endDate).toLocaleDateString('es-DO')
                        : 'Sin fecha'}
                  </dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Tasa a guardar</dt>
                  <dd className="font-bold">{interestRate || '—'}%</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Mora</dt>
                  <dd className="font-bold">
                    {lateFeeEnabled
                      ? lateFeeCalculation === 'PERCENTAGE'
                        ? `${lateFeeValue}%`
                        : fmt(Number(lateFeeValue))
                      : 'Desactivada'}
                  </dd>
                </div>
              </dl>
              <p className="mt-4 text-xs leading-relaxed text-white/80">
                Los importes corresponden al calendario vigente. Cambiar la tasa no recalcula cuotas
                ni intereses del contrato.
              </p>
            </section>
            <div className="flex flex-wrap items-center gap-3 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
              <Link
                className="inline-flex min-h-11 items-center rounded-full border border-border-soft bg-card px-5 py-3 text-sm font-semibold text-text-secondary hover:bg-surface-subtle"
                href={`/prestamos/${loanId}`}
              >
                Cancelar
              </Link>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {saving ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
