'use client';

import { AlertTriangle, CalendarDays, Lock, RotateCcw } from 'lucide-react';
import { formatDop } from '@/lib/currency';
import type { LoanDetail } from '@/lib/api/loans';
import { cn } from '@/lib/utils';
import {
  rebalanceLastEditablePrincipal,
  resetAllScheduleDrafts,
  resetScheduleDraftRow,
  summarizeScheduleDrafts,
  updateScheduleDraftField,
  type EditableScheduleRow,
} from './loan-schedule-editor.helpers';

export interface LoanScheduleEditorCardProps {
  loan: LoanDetail;
  drafts: EditableScheduleRow[];
  onChangeDrafts: (next: EditableScheduleRow[]) => void;
  disabled?: boolean;
  disabledReason?: string | null;
  idPrefix?: string;
}

const money = (value: number) => formatDop(value, { space: true, decimals: 2 });

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validNonNegative(value: string): boolean {
  return value.trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;
}

function lockedStatus(row: EditableScheduleRow) {
  if (row.status === 'PAID') {
    return { label: 'Pagada', className: 'bg-state-success-bg text-state-success' };
  }
  if (row.status === 'PARTIAL' || row.paidAmount > 0) {
    return { label: 'Parcial', className: 'bg-state-warning-bg text-state-warning' };
  }
  return { label: 'Cancelada', className: 'bg-surface-subtle text-text-muted' };
}

const inputClass =
  'h-9 w-full min-w-[118px] rounded-xl border border-border-soft bg-card px-2.5 text-right text-xs font-semibold text-text-primary outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-text-muted tabular-nums';

export function LoanScheduleEditorCard({
  loan,
  drafts,
  onChangeDrafts,
  disabled = false,
  disabledReason = null,
  idPrefix = 'loan-schedule',
}: LoanScheduleEditorCardProps) {
  const summary = summarizeScheduleDrafts(loan, drafts);
  const isIndefinite = loan.interestType === 'INDEFINITE';
  const hasPrincipalMismatch =
    !isIndefinite && Math.abs(summary.principalDelta) >= 0.01 && !disabled;
  const issueLabels = [
    summary.duplicateDateIds.size > 0
      ? `${summary.duplicateDateIds.size} cuota(s) tienen fechas duplicadas.`
      : null,
    summary.invalidRowIds.size > 0
      ? `${summary.invalidRowIds.size} cuota(s) tienen fechas o montos inválidos.`
      : null,
  ].filter(Boolean);

  return (
    <section
      aria-labelledby={`${idPrefix}-title`}
      className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <CalendarDays className="size-5" aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 id={`${idPrefix}-title`} className="text-[15px] font-bold tracking-tight text-text-primary">
              Calendario de cuotas
            </h2>
            <span className="rounded-full bg-surface-subtle px-2.5 py-1 text-[11px] font-bold text-text-secondary tabular-nums">
              {drafts.length}
            </span>
          </div>
        </div>

        {summary.changedCount > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-bold text-primary tabular-nums">
              {summary.changedCount} modificada(s)
            </span>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChangeDrafts(resetAllScheduleDrafts(drafts))}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft px-3.5 text-xs font-semibold text-text-secondary transition hover:bg-primary-soft hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Restablecer cuotas
            </button>
          </div>
        ) : null}
      </header>

      <div className="mt-4 space-y-3">
        {disabledReason ? (
          <div className="flex items-start gap-2.5 rounded-2xl bg-state-warning-bg px-4 py-3 text-sm font-medium text-state-warning">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>{disabledReason}</p>
          </div>
        ) : null}

        {summary.hasErrors ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl bg-state-danger-bg px-4 py-3 text-sm font-medium text-state-danger"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-bold">Revisa el calendario antes de guardar.</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {issueLabels.map((issue) => <li key={issue}>{issue}</li>)}
              </ul>
            </div>
          </div>
        ) : null}

        {hasPrincipalMismatch ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-state-warning-bg px-4 py-3 text-sm text-state-warning">
            <p className="font-medium tabular-nums">
              La suma de capital en cuotas ({money(summary.totalPrincipal)}) difiere del capital del
              préstamo ({money(Number(loan.principal))}) por {summary.principalDelta > 0 ? '+' : '−'}
              {money(Math.abs(summary.principalDelta))}.
            </p>
            <button
              type="button"
              onClick={() => onChangeDrafts(rebalanceLastEditablePrincipal(loan, drafts))}
              className="shrink-0 rounded-full border border-state-warning/30 bg-card px-3.5 py-2 text-xs font-bold text-state-warning transition hover:opacity-80"
            >
              Ajustar última cuota
            </button>
          </div>
        ) : null}
      </div>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-border-soft">
        <table className="w-full min-w-[980px] border-collapse text-xs">
          <thead className="bg-surface-subtle text-left text-[11px] font-bold tracking-wide text-text-muted uppercase">
            <tr>
              <th className="px-3 py-3">#</th>
              <th className="px-3 py-3">Fecha</th>
              <th className="px-3 py-3 text-right">Capital (RD$)</th>
              <th className="px-3 py-3 text-right">Interés (RD$)</th>
              <th className="px-3 py-3 text-right">Total cuota (RD$)</th>
              <th className="px-3 py-3 text-right">Saldo</th>
              <th className="px-3 py-3 text-right">Acción/Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-soft">
            {summary.rowsWithBalance.map(
              ({ row, index, balanceAfter, modified, hasDuplicateDate }) => {
                const status = row.locked ? lockedStatus(row) : null;
                const dateError = hasDuplicateDate || !validDate(row.dueDate);
                const principalError = !validNonNegative(row.principalPart);
                const interestError = !validNonNegative(row.interestPart);
                const amountError =
                  row.amount.trim() === '' ||
                  !Number.isFinite(Number(row.amount)) ||
                  Number(row.amount) <= 0;

                return (
                  <tr key={row.id} className={cn(row.locked && 'bg-surface-subtle/50')}>
                    <td className="px-3 py-2.5 font-bold text-text-secondary tabular-nums">
                      {index + 1}
                    </td>
                    <td className="px-3 py-2.5">
                      {row.locked ? (
                        <span className="whitespace-nowrap text-text-secondary tabular-nums">{row.dueDate}</span>
                      ) : (
                        <input
                          id={`${idPrefix}-${row.id}-date`}
                          type="date"
                          value={row.dueDate}
                          disabled={disabled}
                          aria-label={`Fecha cuota ${index + 1}`}
                          aria-invalid={dateError}
                          onChange={(event) =>
                            onChangeDrafts(
                              updateScheduleDraftField(
                                drafts,
                                row.id,
                                'dueDate',
                                event.target.value,
                                isIndefinite,
                              ),
                            )
                          }
                          className={cn(inputClass, 'text-left', dateError && 'border-state-danger')}
                        />
                      )}
                    </td>
                    {(['principalPart', 'interestPart', 'amount'] as const).map((field) => {
                      const fieldError =
                        field === 'principalPart'
                          ? principalError
                          : field === 'interestPart'
                            ? interestError
                            : amountError;
                      const label =
                        field === 'principalPart'
                          ? 'Capital'
                          : field === 'interestPart'
                            ? 'Interés'
                            : 'Total';
                      return (
                        <td key={field} className="px-3 py-2.5 text-right">
                          {row.locked ? (
                            <span className="whitespace-nowrap font-semibold text-text-secondary tabular-nums">
                              {money(Number(row[field]))}
                            </span>
                          ) : (
                            <input
                              id={`${idPrefix}-${row.id}-${field}`}
                              type="number"
                              min={field === 'amount' ? '0.01' : '0'}
                              step="0.01"
                              inputMode="decimal"
                              value={row[field]}
                              disabled={disabled}
                              aria-label={`${label} cuota ${index + 1}`}
                              aria-invalid={fieldError}
                              onChange={(event) =>
                                onChangeDrafts(
                                  updateScheduleDraftField(
                                    drafts,
                                    row.id,
                                    field,
                                    event.target.value,
                                    isIndefinite,
                                  ),
                                )
                              }
                              className={cn(inputClass, fieldError && 'border-state-danger')}
                            />
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap text-text-secondary tabular-nums">
                      {money(balanceAfter)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {status ? (
                        <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold', status.className)}>
                          <Lock className="size-3" aria-hidden="true" />
                          {status.label}
                        </span>
                      ) : modified && !disabled ? (
                        <button
                          type="button"
                          onClick={() => onChangeDrafts(resetScheduleDraftRow(drafts, row.id))}
                          aria-label={`Restablecer cuota ${index + 1}`}
                          title="Restablecer cuota"
                          className="inline-flex size-8 items-center justify-center rounded-full text-text-secondary transition hover:bg-primary-soft hover:text-primary"
                        >
                          <RotateCcw className="size-3.5" aria-hidden="true" />
                        </button>
                      ) : (
                        <span
                          className={cn(
                            'inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold',
                            row.status === 'LATE' || row.status === 'EXPIRED'
                              ? 'bg-state-danger-bg text-state-danger'
                              : 'bg-primary-soft text-primary',
                          )}
                        >
                          {row.status === 'LATE' || row.status === 'EXPIRED' ? 'Vencida' : 'Pendiente'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              },
            )}
          </tbody>
          <tfoot className="border-t border-border-soft bg-surface-subtle text-text-primary">
            <tr className="font-bold tabular-nums">
              <th colSpan={2} className="px-3 py-3 text-left">Totales</th>
              <td className="px-3 py-3 text-right">
                <span className="block text-[10px] font-semibold text-text-muted">Capital total</span>
                {money(summary.totalPrincipal)}
              </td>
              <td className="px-3 py-3 text-right">
                <span className="block text-[10px] font-semibold text-text-muted">Interés total</span>
                {money(summary.totalInterest)}
              </td>
              <td className="px-3 py-3 text-right">
                <span className="block text-[10px] font-semibold text-text-muted">Total a pagar</span>
                {money(summary.totalAmount)}
              </td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
