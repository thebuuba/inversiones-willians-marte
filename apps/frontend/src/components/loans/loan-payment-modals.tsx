'use client';

import { useMemo, useState, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CalendarDays, Pencil, ReceiptText, X } from 'lucide-react';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import type { LoanDetail, LoanDetailPayment } from '@/lib/api/loans';
import {
  formatLoanCode,
  formatLoanPaymentReceiptCode,
  getLoanPaymentSequence,
} from '@/lib/codes';
import { getScheduleDisplayStatus } from './loan-detail.helpers';
import { fmtDate, outlineClass, pillClass } from './loan-payment-picker';

type ScheduleFilter = 'all' | 'paid' | 'pending';

export function CollectionModal({
  open,
  title,
  description,
  icon,
  iconToneClass,
  onOpenChange,
  onRestoreFocus,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  icon?: ReactNode;
  iconToneClass?: string;
  onOpenChange: (open: boolean) => void;
  onRestoreFocus: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45" />
        <Dialog.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onRestoreFocus();
          }}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] bg-card font-sans text-text-primary shadow-modal tabular-nums focus:outline-none"
        >
          <div className="flex items-center justify-between gap-4 border-b border-border-soft bg-card px-5 py-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3.5">
              {icon ? (
                <span
                  aria-hidden="true"
                  className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
                    iconToneClass ?? 'bg-surface-subtle text-text-secondary'
                  }`}
                >
                  {icon}
                </span>
              ) : null}
              <div className="min-w-0">
                <Dialog.Title className="truncate text-lg font-bold text-text-primary">
                  {title}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 truncate text-xs text-text-muted">
                  {description}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close
              aria-label="Cerrar"
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <X className="size-4" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 overflow-y-auto">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const SCHEDULE_FILTER_OPTIONS: ReadonlyArray<{ id: ScheduleFilter; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'paid', label: 'Pagadas' },
  { id: 'pending', label: 'Pendientes' },
];

export function LoanPaymentInspectModal({
  modal,
  loan,
  clientName,
  saving,
  refreshRequired,
  onClose,
  onRestoreFocus,
  onViewReceipt,
  onEditPayment,
}: {
  modal: 'schedule' | 'receipts' | null;
  loan: LoanDetail;
  clientName: string;
  saving: boolean;
  refreshRequired: boolean;
  onClose: () => void;
  onRestoreFocus: () => void;
  onViewReceipt: (payment: LoanDetailPayment) => void;
  onEditPayment: (payment: LoanDetailPayment) => void;
}) {
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>('all');

  const scheduleMeta = useMemo(() => {
    const now = new Date();
    const graceDays = loan.graceDays ?? 7;

    const baseRows = loan.schedule.map((row, index) => {
      const amount = Number(row.amount);
      const paid = Number(row.paidAmount ?? 0);
      const remaining = Math.max(0, amount - paid);
      const stateLabel = getScheduleDisplayStatus(row.status, row.dueDate, now, graceDays);
      const isPaid = row.status === 'PAID' || stateLabel === 'Pagado';
      const isCancelled = row.status === 'CANCELLED' || stateLabel === 'Cancelado';
      const isOverdueOrLate = stateLabel === 'Vencido' || stateLabel === 'Atrasado';
      const isPartial = stateLabel === 'Parcial';

      return {
        row,
        number: index + 1,
        amount,
        paid,
        remaining,
        stateLabel,
        isPaid,
        isCancelled,
        isOverdueOrLate,
        isPartial,
      };
    });

    const nextUnpaidIndex = baseRows.findIndex((item) => !item.isPaid && !item.isCancelled);
    const rows = baseRows.map((item, index) => ({
      ...item,
      isNextDue: index === nextUnpaidIndex,
    }));

    const paidCount = rows.filter((item) => item.isPaid).length;
    const pendingCount = rows.filter((item) => !item.isPaid && !item.isCancelled).length;
    const overdueCount = rows.filter(
      (item) => !item.isPaid && !item.isCancelled && item.isOverdueOrLate,
    ).length;

    return { rows, paidCount, pendingCount, overdueCount };
  }, [loan.graceDays, loan.schedule]);

  const filteredScheduleRows = useMemo(() => {
    if (scheduleFilter === 'paid') {
      return scheduleMeta.rows.filter((item) => item.isPaid);
    }
    if (scheduleFilter === 'pending') {
      return scheduleMeta.rows.filter((item) => !item.isPaid && !item.isCancelled);
    }
    return scheduleMeta.rows;
  }, [scheduleFilter, scheduleMeta.rows]);

  const sortedPayments = useMemo(
    () => [...loan.payments].sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)),
    [loan.payments],
  );

  const isSchedule = modal === 'schedule';

  return (
    <CollectionModal
      open={modal !== null}
      title={isSchedule ? 'Ver cuotas' : 'Ver recibos'}
      description={`Préstamo #${formatLoanCode(loan.loanNumber)} · ${clientName}`}
      icon={
        isSchedule ? <CalendarDays className="size-5" /> : <ReceiptText className="size-5" />
      }
      iconToneClass={
        isSchedule
          ? 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
          : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
      }
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onRestoreFocus={onRestoreFocus}
    >
      {isSchedule ? (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft/70 bg-surface-subtle/40 px-5 py-3 sm:px-6">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                {scheduleMeta.paidCount} pagadas
              </span>
              <span className="rounded-full bg-sky-50 px-2.5 py-1 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                {scheduleMeta.pendingCount} pendientes
              </span>
              {scheduleMeta.overdueCount > 0 ? (
                <span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                  {scheduleMeta.overdueCount} en mora
                </span>
              ) : null}
            </div>

            <div
              role="group"
              aria-label="Filtrar cuotas"
              className="inline-flex rounded-full border border-border-soft/60 bg-card p-1 shadow-soft"
            >
              {SCHEDULE_FILTER_OPTIONS.map((option) => {
                const active = scheduleFilter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setScheduleFilter(option.id)}
                    className={`h-7 rounded-full px-3 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                      active
                        ? 'bg-action-primary text-action-foreground'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-border-soft bg-card/95 text-[11px] font-bold uppercase tracking-wider text-text-muted">
                <tr>
                  {['#', 'Vencimiento', 'Monto', 'Pagado', 'Pendiente', 'Estado'].map(
                    (label, index) => (
                      <th
                        key={label}
                        scope="col"
                        className={`px-4 py-3 ${index === 0 ? 'pl-5 sm:pl-6' : ''} ${
                          index === 5 ? 'pr-5 sm:pr-6' : ''
                        } ${index >= 2 && index <= 4 ? 'text-right' : ''}`}
                      >
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-soft/70">
                {filteredScheduleRows.map((item) => {
                  const rowBgClass = item.isNextDue
                    ? 'bg-primary-soft/45'
                    : item.isOverdueOrLate
                      ? 'bg-rose-500/[0.04]'
                      : 'hover:bg-surface-subtle/60';

                  const numberToneClass = item.isPaid
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : item.isOverdueOrLate
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                      : item.isNextDue
                        ? 'bg-action-primary text-action-foreground'
                        : 'bg-surface-subtle text-text-secondary';

                  const statusContent = (() => {
                    if (item.isPaid) {
                      return {
                        dotClass: 'bg-action-primary',
                        textClass: 'text-emerald-700 dark:text-emerald-300',
                        label: 'Pagada',
                      };
                    }
                    if (item.isPartial) {
                      return {
                        dotClass: 'bg-amber-500',
                        textClass: 'text-amber-700 dark:text-amber-300',
                        label: 'Parcial',
                      };
                    }
                    if (item.isOverdueOrLate) {
                      return {
                        dotClass: 'bg-rose-500',
                        textClass: 'text-rose-700 dark:text-rose-300',
                        label: item.stateLabel,
                      };
                    }
                    if (item.isNextDue) {
                      return {
                        dotClass: 'bg-action-primary animate-pulse',
                        textClass: 'text-primary',
                        label: 'Próxima',
                      };
                    }
                    return {
                      dotClass: 'bg-border-strong-ui',
                      textClass: 'text-text-muted',
                      label: item.stateLabel,
                    };
                  })();

                  return (
                    <tr key={item.row.id} className={`transition-colors ${rowBgClass}`}>
                      <td className="py-3 pl-5 pr-4 sm:pl-6">
                        <span
                          className={`inline-flex size-7 items-center justify-center rounded-full text-xs font-bold tabular-nums ${numberToneClass}`}
                        >
                          {item.number}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-text-primary">
                        {fmtDate(item.row.dueDate).replace(/ de /g, ' ')}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-text-primary">
                        <ScaledMoney value={item.amount} decimals={2} />
                      </td>
                      <td
                        className={`px-4 py-3 text-right tabular-nums ${
                          item.paid === 0 ? 'text-text-muted' : 'text-text-primary'
                        }`}
                      >
                        <ScaledMoney value={item.paid} decimals={2} />
                      </td>
                      <td
                        className={`px-4 py-3 text-right tabular-nums ${
                          item.remaining === 0 ? 'text-text-muted' : 'font-semibold text-text-primary'
                        }`}
                      >
                        <ScaledMoney value={item.remaining} decimals={2} />
                      </td>
                      <td className="py-3 pl-4 pr-5 sm:pr-6">
                        <span
                          className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold ${statusContent.textClass}`}
                        >
                          <span
                            aria-hidden="true"
                            className={`size-2 shrink-0 rounded-full ${statusContent.dotClass}`}
                          />
                          {statusContent.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {loan.schedule.length === 0 ? (
              <p className="p-8 text-center text-sm text-text-muted">
                Este préstamo no tiene cuotas registradas.
              </p>
            ) : filteredScheduleRows.length === 0 ? (
              <p className="p-8 text-center text-sm text-text-muted">
                No hay cuotas en este filtro.
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 p-5 sm:p-6">
          {sortedPayments.map((payment) => (
            <div
              key={payment.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-soft/70 bg-surface-subtle/40 p-4 transition hover:bg-surface-subtle"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                >
                  <ReceiptText className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-text-primary tabular-nums">
                    <ScaledMoney value={Number(payment.amount)} decimals={2} />
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-muted">
                    <span className="inline-flex items-center rounded-full bg-card px-2 py-0.5 font-medium text-text-secondary shadow-soft">
                      {fmtDate(payment.paymentDate).replace(/ de /g, ' ')} ·{' '}
                      {payment.paymentMethod ?? 'Sin método'}
                    </span>
                    <span className="break-all font-medium">
                      Recibo #
                      {formatLoanPaymentReceiptCode(
                        loan.loanNumber,
                        getLoanPaymentSequence(loan.payments, payment.id),
                        payment.id,
                      )}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`${pillClass} bg-primary-soft text-primary hover:bg-action-primary hover:text-action-foreground`}
                  onClick={() => {
                    onClose();
                    onViewReceipt(payment);
                  }}
                >
                  Ver recibo / Imprimir
                </button>
                <button
                  type="button"
                  disabled={saving || refreshRequired}
                  className={outlineClass}
                  onClick={() => {
                    onClose();
                    onEditPayment(payment);
                  }}
                >
                  <Pencil className="size-3.5" />
                  Editar
                </button>
              </div>
            </div>
          ))}
          {loan.payments.length === 0 && (
            <p className="p-8 text-center text-sm text-text-muted">
              Todavía no hay recibos en este préstamo.
            </p>
          )}
        </div>
      )}
    </CollectionModal>
  );
}
