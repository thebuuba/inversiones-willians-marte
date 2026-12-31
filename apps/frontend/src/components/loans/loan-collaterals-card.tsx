'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { Plus, ShieldCheck, Trash2, UserCheck, X } from 'lucide-react';
import {
  COLLATERAL_TYPE_LABELS,
  type CollateralType,
  type LoanCollateralItem,
} from '@inversiones/shared';
import {
  addLoanCollateral,
  removeLoanCollateral,
  type LoanDetail,
} from '@/lib/api/loans';
import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';
import { formatCurrencyInput, formatDop, parseCurrencyInput } from '@/lib/currency';
import { toast } from '@/lib/toast';
import {
  PolymetPillGroup,
  polymetInputClass,
} from '@/components/ui/polymet-form-primitives';

export interface LoanCollateralsCardProps {
  loan: LoanDetail;
  onChanged: () => Promise<void> | void;
}

const COLLATERAL_OPTIONS = (Object.entries(COLLATERAL_TYPE_LABELS) as Array<
  [CollateralType, string]
>).map(([value, label]) => ({ value, label }));

function extractErrorMessage(error: unknown, fallback: string): string {
  const data = (error as { response?: { data?: { message?: unknown; error?: unknown } } })
    ?.response?.data;
  const msg = data?.message ?? data?.error;
  if (Array.isArray(msg)) return msg.map(String).join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

function getCollateralIdentifier(item: LoanCollateralItem): string | null {
  const raw = item as LoanCollateralItem & { identifier?: string | null };
  return item.serialOrPlate?.trim() || raw.identifier?.trim() || null;
}

export function LoanCollateralsCard({ loan, onChanged }: LoanCollateralsCardProps) {
  const id = useId();
  const submitting = useRef(false);
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState<CollateralType>('VEHICLE');
  const [description, setDescription] = useState('');
  const [serialOrPlate, setSerialOrPlate] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasGuarantor = Boolean(
    loan.guarantorName?.trim() ||
      loan.guarantorIdentification?.trim() ||
      loan.guarantorPhone?.trim(),
  );
  const collaterals = loan.collaterals ?? [];

  function resetForm() {
    setType('VEHICLE');
    setDescription('');
    setSerialOrPlate('');
    setEstimatedValue('');
    setNotes('');
    setError(null);
  }

  async function handleAddCollateral(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setError('Ingresa una descripción de la garantía.');
      return;
    }

    const parsedValue = estimatedValue.trim() ? parseCurrencyInput(estimatedValue) : undefined;
    if (parsedValue !== undefined && (!Number.isFinite(parsedValue) || parsedValue < 0)) {
      setError('Ingresa un valor estimado válido.');
      return;
    }

    submitting.current = true;
    setSaving(true);
    setError(null);
    try {
      await addLoanCollateral(loan.id, {
        type,
        description: trimmedDesc,
        serialOrPlate: serialOrPlate.trim() || undefined,
        estimatedValue: parsedValue && parsedValue > 0 ? parsedValue : undefined,
        notes: notes.trim() || undefined,
      });
      invalidateAfterLoanMutation({
        loanId: loan.id,
        clientId: loan.clientId,
        portfolioId: loan.portfolio?.id,
        includeCash: false,
      });
      toast.success('Garantía agregada correctamente.');
      resetForm();
      setAdding(false);
      await onChanged();
    } catch (cause) {
      setError(extractErrorMessage(cause, 'No se pudo registrar la garantía.'));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  async function handleDeleteCollateral(collateralId: string) {
    if (deletingId) return;
    setDeletingId(collateralId);
    setError(null);
    try {
      await removeLoanCollateral(loan.id, collateralId);
      invalidateAfterLoanMutation({
        loanId: loan.id,
        clientId: loan.clientId,
        portfolioId: loan.portfolio?.id,
        includeCash: false,
      });
      setConfirmDeleteId(null);
      toast.success('Garantía eliminada.');
      await onChanged();
    } catch (cause) {
      setError(extractErrorMessage(cause, 'No se pudo eliminar la garantía.'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="min-w-0 rounded-2xl border border-border-soft bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <ShieldCheck className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id={`${id}-title`} className="text-[15px] font-bold text-text-primary">
              Garante y garantías
            </h2>
            <p className="text-xs text-text-muted tabular-nums">
              {collaterals.length}{' '}
              {collaterals.length === 1 ? 'garantía registrada' : 'garantías registradas'}
              {hasGuarantor ? ' · Con garante solidario' : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setAdding((current) => !current);
          }}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-primary-soft px-3.5 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary-border"
        >
          {adding ? (
            <>
              <X className="size-3.5" aria-hidden="true" />
              Cancelar
            </>
          ) : (
            <>
              <Plus className="size-3.5" aria-hidden="true" />
              + Agregar garantía
            </>
          )}
        </button>
      </div>

      {hasGuarantor && (
        <div className="mt-4 rounded-2xl bg-surface-subtle p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-text-secondary">
            <UserCheck className="size-4 text-primary" aria-hidden="true" />
            <span>Garante solidario</span>
            {loan.guarantorRelation?.trim() && (
              <span className="rounded-full bg-card px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
                {loan.guarantorRelation.trim()}
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
            <p className="font-bold text-text-primary">{loan.guarantorName || '—'}</p>
            <p className="text-xs text-text-secondary tabular-nums">
              {[
                loan.guarantorIdentification ? `Cédula: ${loan.guarantorIdentification}` : null,
                loan.guarantorPhone ? `Tel.: ${loan.guarantorPhone}` : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'Sin datos adicionales'}
            </p>
          </div>
        </div>
      )}

      {adding && (
        <form
          onSubmit={handleAddCollateral}
          aria-busy={saving}
          className="mt-4 space-y-3.5 rounded-2xl border border-border-soft bg-surface-subtle/60 p-4"
        >
          <div>
            <p className="mb-1.5 text-xs font-bold text-text-secondary">Tipo de garantía</p>
            <PolymetPillGroup
              ariaLabel="Tipo de garantía"
              options={COLLATERAL_OPTIONS}
              value={type}
              onChange={(next) => setType(next as CollateralType)}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-bold text-text-secondary">
                Descripción
              </span>
              <input
                required
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Ej. Toyota Corolla 2019 blanco, matrícula en custodia"
                className={polymetInputClass}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-text-secondary">
                Serie / placa / identificador
              </span>
              <input
                value={serialOrPlate}
                onChange={(event) => setSerialOrPlate(event.target.value)}
                placeholder="Opcional"
                className={`${polymetInputClass} tabular-nums`}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-text-secondary">
                Valor estimado (RD$)
              </span>
              <input
                inputMode="decimal"
                autoComplete="off"
                value={estimatedValue}
                onChange={(event) => setEstimatedValue(formatCurrencyInput(event.target.value))}
                placeholder="0.00"
                className={`${polymetInputClass} tabular-nums`}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-bold text-text-secondary">
                Notas (opcional)
              </span>
              <input
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Ubicación, estado o condición de custodia"
                className={polymetInputClass}
              />
            </label>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                resetForm();
                setAdding(false);
              }}
              className="inline-flex min-h-9 items-center justify-center rounded-full border border-border-soft bg-card px-4 py-1.5 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-9 items-center justify-center rounded-full bg-action-primary px-4 py-1.5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
            >
              {saving ? 'Guardando…' : 'Guardar garantía'}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-2xl bg-state-danger-bg px-3.5 py-2.5 text-xs font-medium text-state-danger"
        >
          {error}
        </p>
      )}

      {collaterals.length > 0 ? (
        <ul className="mt-4 divide-y divide-border-soft">
          {collaterals.map((item) => {
            const label =
              COLLATERAL_TYPE_LABELS[item.type as CollateralType] ?? item.type ?? 'Otra garantía';
            const identifier = getCollateralIdentifier(item);
            const isConfirming = confirmDeleteId === item.id;
            const isDeleting = deletingId === item.id;

            return (
              <li
                key={item.id}
                className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-1 last:pb-0"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                      {label}
                    </span>
                    {identifier && (
                      <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary tabular-nums">
                        {identifier}
                      </span>
                    )}
                  </div>
                  <p className="break-words text-sm font-semibold text-text-primary">
                    {item.description}
                  </p>
                  {item.notes?.trim() && (
                    <p className="break-words text-xs text-text-muted">{item.notes.trim()}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {item.estimatedValue != null && Number(item.estimatedValue) > 0 && (
                    <span className="text-sm font-bold text-text-primary tabular-nums">
                      {formatDop(Number(item.estimatedValue), { space: true, decimals: 2 })}
                    </span>
                  )}
                  {isConfirming ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleDeleteCollateral(item.id)}
                        className="inline-flex min-h-8 items-center rounded-full bg-state-danger px-3 text-xs font-bold text-text-inverse transition hover:opacity-90 disabled:opacity-50"
                      >
                        {isDeleting ? 'Eliminando…' : 'Eliminar'}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="inline-flex min-h-8 items-center rounded-full border border-border-soft bg-card px-2.5 text-xs font-semibold text-text-secondary hover:bg-surface-subtle disabled:opacity-50"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(deletingId)}
                      onClick={() => setConfirmDeleteId(item.id)}
                      title="Eliminar garantía"
                      aria-label={`Eliminar garantía: ${item.description}`}
                      className="inline-flex size-8 items-center justify-center rounded-full border border-border-soft bg-card text-text-secondary transition hover:border-state-danger/40 hover:bg-state-danger-bg hover:text-state-danger disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        !hasGuarantor &&
        !adding && (
          <p className="mt-4 rounded-2xl bg-surface-subtle px-4 py-5 text-center text-xs text-text-muted">
            Sin garante ni garantías registradas en este préstamo.
          </p>
        )
      )}
    </section>
  );
}
