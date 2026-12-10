'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, Save } from 'lucide-react';
import { getLoan, updateLoan, type LoanDetail } from '@/lib/api/loans';
import { formatDop } from '@/lib/currency';
import { LoanStatusEnum } from '@inversiones/shared';

const fmt = (n: number | string) => formatDop(n, { decimals: 2, space: true });

const statusOptions = [
  { value: 'ACTIVE', label: 'Activo' },
  { value: 'PAID', label: 'Pagado' },
  { value: 'OVERDUE', label: 'Vencido' },
  { value: 'RESTRUCTURED', label: 'Reestructurado' },
  { value: 'WRITTEN_OFF', label: 'Castigado' },
];

export function EditLoanPage({ loanId }: { loanId: string }) {
  const router = useRouter();
  const [loan, setLoan] = useState<LoanDetail | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const [interestRate, setInterestRate] = useState('');
  const [lateFeeEnabled, setLateFeeEnabled] = useState(false);
  const [lateFeeMode, setLateFeeMode] = useState<'PER_INSTALLMENT' | 'DAILY'>('PER_INSTALLMENT');
  const [lateFeeCalculation, setLateFeeCalculation] = useState<'PERCENTAGE' | 'AMOUNT'>(
    'PERCENTAGE',
  );
  const [lateFeeValue, setLateFeeValue] = useState('5');
  const [lateFeeGraceDays, setLateFeeGraceDays] = useState('5');

  useEffect(() => {
    getLoan(loanId)
      .then((data) => {
        setLoan(data);
        setNotes(data.notes ?? '');
        setStatus(data.status);
        setInterestRate(String(Number(data.interestRate)));
        setLateFeeEnabled(data.lateFeeEnabled ?? false);
        setLateFeeMode(data.lateFeeMode ?? 'PER_INSTALLMENT');
        setLateFeeCalculation(data.lateFeeCalculation ?? 'PERCENTAGE');
        setLateFeeValue(String(Number(data.lateFeeValue ?? 5)));
        setLateFeeGraceDays(String(data.lateFeeGraceDays ?? 5));
      })
      .catch(() => setError('No se pudo cargar el préstamo.'))
      .finally(() => setLoading(false));
  }, [loanId, loadAttempt]);

  const handleSave = async () => {
    if (!loan) return;
    setSaving(true);
    setError(null);
    try {
      await updateLoan(loanId, {
        notes: notes.trim() || undefined,
        status: status as keyof typeof LoanStatusEnum,
        interestRate: interestRate ? Number(interestRate) : undefined,
        lateFeeEnabled,
        lateFeeMode,
        lateFeeCalculation,
        lateFeeValue: Number(lateFeeValue),
        lateFeeGraceDays: Number(lateFeeGraceDays),
      });
      router.push(`/prestamos/${loanId}`);
    } catch {
      setError('Error al guardar los cambios.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-page text-sm font-medium text-text-muted">
        Cargando préstamo...
      </main>
    );
  }

  if (!loan) {
    return (
      <main className="min-h-screen bg-page p-5">
        <div className="mx-auto max-w-2xl rounded-panel border border-border-soft bg-card p-6 shadow-card">
          <p className="text-sm font-medium text-state-danger">
            {error ?? 'Préstamo no encontrado.'}
          </p>
          <button
            type="button"
            className="mt-4 mr-4 rounded-xl bg-surface-subtle px-4 py-2 text-sm text-text-primary"
            onClick={() => {
              setLoading(true);
              setLoadAttempt((value) => value + 1);
            }}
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

  const nextInstallment = loan.schedule.find(
    (row) => row.status !== 'PAID' && row.status !== 'CANCELLED',
  );

  return (
    <main className="min-h-screen bg-page">
      <div className="w-full px-4 sm:px-6 pb-10 pt-2 tabular-nums">
        <Link
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-primary-accent hover:text-primary-accent"
          href={`/prestamos/${loanId}`}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al préstamo
        </Link>

        <div className="grid items-start gap-4 xl:grid-cols-12">
          <div className="min-w-0 rounded-[20px] bg-card shadow-card border border-border-soft xl:col-span-8">
            <div className="border-b border-border-soft px-5 py-6">
              <h1 className="text-xl font-bold text-text-primary">Editar préstamo</h1>
              <p className="mt-1 text-sm text-text-subtle">
                #{loan.loanNumber} — {loan.client.firstName} {loan.client.lastName}
              </p>
            </div>

            <div className="space-y-6 px-5 py-6">
              {error && (
                <div className="rounded-control-comfortable bg-state-danger-bg px-4 py-3 text-sm text-state-danger">
                  {error}
                </div>
              )}

              <h2 className="text-base font-semibold text-text-primary">Cliente / Cartera</h2>
              <p className="text-sm text-text-secondary">
                {loan.client.firstName} {loan.client.lastName} ·{' '}
                {loan.portfolio?.name ?? 'Sin cartera'}
              </p>
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-control-comfortable bg-surface-subtle px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-text-subtle">
                    Capital
                  </p>
                  <p className="mt-1 text-lg font-bold text-text-primary">{fmt(loan.principal)}</p>
                </div>
                <div className="rounded-control-comfortable bg-surface-subtle px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-text-subtle">
                    Balance
                  </p>
                  <p className="mt-1 text-lg font-bold text-text-primary">{fmt(loan.balance)}</p>
                </div>
              </div>

              <h2 className="text-base font-semibold text-text-primary">Condiciones financieras</h2>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-text-secondary">
                  Estado
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full appearance-none rounded-control-comfortable border border-primary-border bg-card px-4 py-2.5 text-sm text-text-primary outline-none focus:border-primary-accent focus:ring-1 focus:ring-primary-accent"
                >
                  {statusOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-text-secondary">
                  Tasa de interés (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={interestRate}
                  onChange={(e) => setInterestRate(e.target.value)}
                  className="w-full rounded-control-comfortable border border-primary-border bg-card px-4 py-2.5 text-sm text-text-primary outline-none focus:border-primary-accent focus:ring-1 focus:ring-primary-accent"
                />
                <p className="mt-1 text-xs text-text-subtle">
                  La tasa actual es {Number(loan.interestRate)}%. Cambiarla no recalcula el
                  calendario de pagos existente.
                </p>
              </div>

              <h2 className="text-base font-semibold text-text-primary">Plan de pagos / Mora</h2>
              <section className="overflow-hidden rounded-panel border border-primary-border">
                <label className="flex items-center justify-between gap-4 bg-surface-subtle px-4 py-3.5">
                  <span>
                    <strong className="block text-sm text-text-primary">Aplicar mora</strong>
                    <small className="text-xs font-medium text-text-secondary">
                      Desactívala para eliminar los cargos pendientes
                    </small>
                  </span>
                  <input
                    checked={lateFeeEnabled}
                    className="h-5 w-5 accent-primary-accent"
                    onChange={(event) => setLateFeeEnabled(event.target.checked)}
                    type="checkbox"
                  />
                </label>
                {lateFeeEnabled && (
                  <div className="grid gap-4 border-t border-primary-border p-4 sm:grid-cols-2">
                    <label>
                      <span className="mb-1.5 block text-sm font-semibold text-text-secondary">
                        Modalidad
                      </span>
                      <select
                        className="w-full rounded-control-comfortable border border-primary-border bg-card px-4 py-2.5 text-sm text-text-primary outline-none focus:border-primary-accent"
                        onChange={(event) =>
                          setLateFeeMode(event.target.value as 'PER_INSTALLMENT' | 'DAILY')
                        }
                        value={lateFeeMode}
                      >
                        <option value="PER_INSTALLMENT">Monto fijo por cuota</option>
                        <option value="DAILY">Mora diaria</option>
                      </select>
                    </label>
                    <label>
                      <span className="mb-1.5 block text-sm font-semibold text-text-secondary">
                        Tipo de cálculo
                      </span>
                      <select
                        className="w-full rounded-control-comfortable border border-primary-border bg-card px-4 py-2.5 text-sm text-text-primary outline-none focus:border-primary-accent"
                        onChange={(event) =>
                          setLateFeeCalculation(event.target.value as 'PERCENTAGE' | 'AMOUNT')
                        }
                        value={lateFeeCalculation}
                      >
                        <option value="PERCENTAGE">Porcentaje de la cuota</option>
                        <option value="AMOUNT">Monto fijo</option>
                      </select>
                    </label>
                    <label>
                      <span className="mb-1.5 block text-sm font-semibold text-text-secondary">
                        {lateFeeCalculation === 'PERCENTAGE'
                          ? 'Porcentaje de mora'
                          : 'Monto de mora'}
                      </span>
                      <input
                        className="w-full rounded-control-comfortable border border-primary-border bg-card px-4 py-2.5 text-sm text-text-primary outline-none focus:border-primary-accent"
                        min="0"
                        onChange={(event) => setLateFeeValue(event.target.value)}
                        step="0.01"
                        type="number"
                        value={lateFeeValue}
                      />
                    </label>
                    <label>
                      <span className="mb-1.5 block text-sm font-semibold text-text-secondary">
                        Días de gracia
                      </span>
                      <input
                        className="w-full rounded-control-comfortable border border-primary-border bg-card px-4 py-2.5 text-sm text-text-primary outline-none focus:border-primary-accent"
                        min="0"
                        onChange={(event) => setLateFeeGraceDays(event.target.value)}
                        step="1"
                        type="number"
                        value={lateFeeGraceDays}
                      />
                    </label>
                  </div>
                )}
              </section>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-text-secondary">
                  Notas
                </label>
                <textarea
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notas del préstamo..."
                  className="w-full resize-none rounded-control-comfortable border border-primary-border bg-card px-4 py-2.5 text-sm text-text-primary outline-none focus:border-primary-accent focus:ring-1 focus:ring-primary-accent"
                />
              </div>
            </div>
          </div>
          <aside className="min-w-0 space-y-4 xl:col-span-4 xl:sticky xl:top-4">
            <section
              className="iwm-cash-card-gradient rounded-[20px] border border-border-soft p-5 text-[#111315] shadow-card"
              aria-label="Vista previa del contrato"
            >
              <p className="text-xs font-semibold uppercase tracking-wider">
                Contrato · Vista previa
              </p>
              <h2 className="mt-5 text-sm font-medium">Próxima cuota del calendario</h2>
              <p className="mt-2 break-words text-3xl font-bold tracking-tight">
                {nextInstallment
                  ? fmt(
                      Math.max(
                        0,
                        Number(nextInstallment.amount) - Number(nextInstallment.paidAmount ?? 0),
                      ),
                    )
                  : 'Sin cuotas pendientes'}
              </p>
              <dl className="mt-5 divide-y divide-black/10 text-sm">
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
              <p className="mt-4 text-xs">
                Los importes corresponden al calendario vigente. Cambiar la tasa no recalcula cuotas
                ni intereses del contrato.
              </p>
            </section>
            <div className="flex flex-wrap items-center gap-3 rounded-[20px] border border-border-soft bg-card p-5 shadow-card">
              <Link
                className="inline-flex h-10 items-center rounded-xl border border-primary-border bg-card px-5 text-sm font-semibold text-text-secondary hover:bg-surface-subtle"
                href={`/prestamos/${loanId}`}
              >
                Cancelar
              </Link>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#111315] px-6 text-sm font-semibold text-white hover:bg-[#23272D] disabled:opacity-50"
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
