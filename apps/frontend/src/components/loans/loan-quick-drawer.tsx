'use client';

import Link from 'next/link';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { useCallback } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowUpRight, HandCoins, MessageCircle, Phone, X } from 'lucide-react';
import { formatLoanCode } from '@/lib/codes';
import { getLoan, type LoanListItem } from '@/lib/api/loans';
import { useClientCache } from '@/lib/use-client-cache';
import { usePermissions } from '@/lib/use-permissions';
import { formatDop } from '@/lib/currency';
import { formatShortDate } from '@/lib/date-format';
import { formatMonthlyInterestRate, getLoanTypeLabel } from '@/lib/loan-type';
import { DEFAULT_PENDING_GRACE_DAYS, getLoanDueBreakdown } from './loan-payment.helpers';
import { loanInitials } from './loan-cockpit.helpers';
import { LoanStatusBadge, RepaymentProgress } from './loan-cockpit-ui';

const money = (value: number) => formatDop(value, { space: true, decimals: 2 });

export function LoanQuickDrawer({
  loan,
  onClose,
  returnFocus,
  onQuickCollect,
}: {
  loan: LoanListItem;
  onClose: () => void;
  returnFocus: HTMLElement | null;
  onQuickCollect?: (loanId: string) => void;
}) {
  const { can } = usePermissions();
  const canCollect = can('payments.create');
  const reducedMotion = useReducedMotion();
  const fetcher = useCallback(() => getLoan(loan.id), [loan.id]);
  const detail = useClientCache(
    `loan:${loan.id}`,
    fetcher,
    30_000,
    'No se pudo cargar el monto a cobrar.',
  );
  const name = `${loan.client.firstName} ${loan.client.lastName}`.trim();
  const phone = loan.client.phone;
  const digits = phone?.replace(/\D/g, '') ?? '';
  const whatsapp = digits.length === 10 ? `1${digits}` : digits;
  const collectible =
    loan.status !== 'PAID' && loan.status !== 'CANCELLED' && Number(loan.balance) > 0;
  const progressTone = !collectible
    ? 'default'
    : loan.collectionStatus === 'EXPIRED'
      ? 'danger'
      : loan.collectionStatus === 'LATE'
        ? 'warning'
        : 'default';
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santo_Domingo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const dueBreakdown =
    detail.data && collectible
      ? getLoanDueBreakdown(
          detail.data.schedule,
          today,
          detail.data.lateFees ?? [],
          detail.data.graceDays ?? DEFAULT_PENDING_GRACE_DAYS,
        )
      : null;
  const amount = dueBreakdown?.totalDueNow ?? 0;
  const nextDate = loan.nextPaymentDate
    ? formatShortDate(loan.nextPaymentDate)
    : 'Sin cuotas pendientes';

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs" />
        <Dialog.Content
          asChild
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocus?.focus();
          }}
        >
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: reducedMotion ? 0 : 0.22 }}
            className="fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] border border-border-soft bg-card font-sans text-text-primary shadow-modal outline-none"
          >
            <div className="iwm-client-hero-gradient flex shrink-0 items-start justify-between gap-3 p-5 text-white">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-bold"
                >
                  {loanInitials(name)}
                </span>
                <div className="min-w-0">
                  <Dialog.Title className="break-words text-lg font-bold">{name}</Dialog.Title>
                  <Dialog.Description className="mt-1 text-xs text-white/80 tabular-nums">
                    Préstamo #{formatLoanCode(loan.loanNumber)}
                    {loan.portfolio?.name ? ` · ${loan.portfolio.name}` : ''}
                  </Dialog.Description>
                  <div className="mt-2">
                    <LoanStatusBadge loan={loan} />
                  </div>
                </div>
              </div>
              <Dialog.Close
                aria-label="Cerrar vista rápida"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
              {phone ? (
                <div className="flex flex-wrap gap-2 text-sm">
                  <a
                    className="inline-flex items-center gap-2 rounded-full border border-border-soft px-3 py-2 tabular-nums transition hover:bg-surface-subtle"
                    href={`tel:${phone}`}
                  >
                    <Phone className="h-4 w-4" />
                    {phone}
                  </a>
                  {whatsapp && (
                    <a
                      href={`https://wa.me/${whatsapp}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-2 font-semibold text-primary transition hover:bg-primary-border/70"
                    >
                      <MessageCircle className="h-4 w-4" />
                      WhatsApp
                    </a>
                  )}
                </div>
              ) : (
                <p className="text-sm text-text-secondary">Sin teléfono registrado</p>
              )}
              <section className="space-y-4 rounded-2xl border border-border-soft bg-surface-subtle p-4">
                <h3 className="text-sm font-semibold">Estado de recuperación</h3>
                <RepaymentProgress
                  total={Number(loan.totalAmount)}
                  balance={Number(loan.balance)}
                  tone={progressTone}
                />
                <dl className="space-y-3 text-sm tabular-nums">
                  {[
                    [
                      'Pagado del contrato',
                      money(
                        Math.max(
                          0,
                          Math.min(
                            Number(loan.totalAmount),
                            Number(loan.totalAmount) - Number(loan.balance),
                          ),
                        ),
                      ),
                    ],
                    ['Balance pendiente', money(loan.balance)],
                    ['Total contrato', money(loan.totalAmount)],
                  ].map(([label, value]) => (
                    <div key={label} className="flex flex-wrap justify-between gap-2">
                      <dt className="text-text-secondary">{label}</dt>
                      <dd className="font-semibold">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              <section className="rounded-2xl bg-surface-subtle p-4">
                <h3 className="mb-4 text-sm font-semibold">Condiciones del préstamo</h3>
                <dl className="grid grid-cols-2 gap-4 text-sm tabular-nums">
                  {[
                    ['Capital', money(loan.principal)],
                    ['Tasa mensual', formatMonthlyInterestRate(loan.interestRate, loan.paymentFreq)],
                    ['Tipo de interés', getLoanTypeLabel(loan.interestType, loan.interestRate)],
                    ['Próximo pago', nextDate],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-text-secondary">{label}</dt>
                      <dd className="mt-1 font-semibold">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              <section className="rounded-2xl border border-primary-border bg-primary-soft p-4">
                <h3 className="text-xs font-semibold text-primary">Monto a cobrar</h3>
                {detail.loading ? (
                  <div
                    role="status"
                    aria-label="Cargando monto a cobrar"
                    aria-busy="true"
                    className="mt-2 space-y-2"
                  >
                    <SkeletonBone className="h-8 w-36" />
                    <SkeletonBone className="h-3 w-48 max-w-full" />
                  </div>
                ) : detail.error ? (
                  <div role="alert" className="mt-2 text-sm text-state-danger">
                    {detail.error}
                    <button
                      type="button"
                      onClick={detail.retry}
                      className="mt-2 block rounded-full border border-current px-3 py-2"
                    >
                      Reintentar
                    </button>
                  </div>
                ) : !collectible ? (
                  <p className="mt-1 text-xs text-text-secondary">Sin saldo por cobrar</p>
                ) : amount > 0 && dueBreakdown ? (
                  <>
                    <p className="mt-1 text-2xl font-bold tabular-nums">{money(amount)}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {dueBreakdown.overdueAmount > 0 && (
                        <span className="inline-flex items-center rounded-full bg-amber-300 px-2.5 py-0.5 text-[11px] font-semibold text-amber-950 ring-1 ring-inset ring-amber-400/80 dark:bg-amber-400 dark:text-amber-950 tabular-nums">
                          Atrasado: {money(dueBreakdown.overdueAmount)}
                        </span>
                      )}
                      {dueBreakdown.pendingAmount > 0 && (
                        <span className="inline-flex items-center rounded-full bg-state-info-bg px-2.5 py-0.5 text-[11px] font-semibold text-state-info ring-1 ring-inset ring-blue-600/20 tabular-nums">
                          Pendiente: {money(dueBreakdown.pendingAmount)}
                        </span>
                      )}
                      {dueBreakdown.upcomingAmount > 0 && (
                        <span className="inline-flex items-center rounded-full bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-600/25 dark:bg-sky-400/15 dark:text-sky-300 dark:ring-sky-400/30 tabular-nums">
                          Próximo
                          {dueBreakdown.upcomingDueDate
                            ? ` (${formatShortDate(dueBreakdown.upcomingDueDate)})`
                            : ''}
                          : {money(dueBreakdown.upcomingAmount)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-text-secondary">
                      Solo cuotas pendientes, atrasadas y mora vencida
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-1 text-lg font-bold text-state-success">Al día</p>
                    {dueBreakdown && dueBreakdown.upcomingAmount > 0 ? (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-full bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-600/25 dark:bg-sky-400/15 dark:text-sky-300 dark:ring-sky-400/30 tabular-nums">
                          Próximo
                          {dueBreakdown.upcomingDueDate
                            ? ` (${formatShortDate(dueBreakdown.upcomingDueDate)})`
                            : ''}
                          : {money(dueBreakdown.upcomingAmount)}
                        </span>
                      </div>
                    ) : null}
                    <p className="mt-1 text-xs text-text-secondary">
                      Sin cuotas pendientes ni atrasadas · Próxima: {nextDate}
                    </p>
                  </>
                )}
              </section>
            </div>
            <div className="shrink-0 space-y-2 border-t border-border-soft p-5">
              {canCollect && collectible && (
                onQuickCollect ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onQuickCollect(loan.id);
                    }}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-action-primary px-4 text-sm font-semibold text-action-foreground shadow-action transition hover:bg-action-primary-hover"
                  >
                    <HandCoins className="h-4 w-4" />
                    Registrar cobro
                  </button>
                ) : (
                  <Link
                    href={`/prestamos/cobrar?loanId=${encodeURIComponent(loan.id)}`}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-action-primary px-4 text-sm font-semibold text-action-foreground transition hover:bg-action-primary-hover"
                  >
                    <HandCoins className="h-4 w-4" />
                    Registrar cobro
                  </Link>
                )
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/prestamos/${encodeURIComponent(loan.id)}`}
                  className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-border-soft px-4 text-sm font-semibold transition hover:bg-surface-subtle"
                >
                  Abrir detalle completo
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
                {canCollect && collectible && onQuickCollect && (
                  <Link
                    href={`/prestamos/cobrar?loanId=${encodeURIComponent(loan.id)}`}
                    className="inline-flex min-h-11 items-center justify-center rounded-full px-3.5 text-xs font-semibold text-text-secondary underline-offset-4 transition hover:bg-surface-subtle hover:text-primary hover:underline"
                  >
                    Cobro avanzado
                  </Link>
                )}
              </div>
            </div>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
