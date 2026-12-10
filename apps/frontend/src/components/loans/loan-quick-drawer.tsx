'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowUpRight, HandCoins, MessageCircle, Phone, X } from 'lucide-react';
import { getLoan, type LoanListItem } from '@/lib/api/loans';
import { useClientCache } from '@/lib/use-client-cache';
import { formatDop } from '@/lib/currency';
import { getLoanTypeLabel } from '@/lib/loan-type';
import { getAmountToBringCurrent, getNextScheduledAmount } from './loan-payment.helpers';
import { loanInitials } from './loan-cockpit.helpers';
import { LoanStatusBadge, RepaymentProgress } from './loan-cockpit-ui';

const money = (value: number) => formatDop(value, { space: true, decimals: 2 });

export function LoanQuickDrawer({
  loan,
  onClose,
  returnFocus,
}: {
  loan: LoanListItem;
  onClose: () => void;
  returnFocus: HTMLElement | null;
}) {
  const reducedMotion = useReducedMotion();
  const fetcher = useCallback(() => getLoan(loan.id), [loan.id]);
  const detail = useClientCache(
    `loan:cockpit-preview:${loan.id}`,
    fetcher,
    undefined,
    'No se pudo cargar el monto a cobrar.',
  );
  const name = `${loan.client.firstName} ${loan.client.lastName}`;
  const phone = loan.client.phone;
  const digits = phone?.replace(/\D/g, '') ?? '';
  const whatsapp = digits.length === 10 ? `1${digits}` : digits;
  const collectible =
    loan.status !== 'PAID' && loan.status !== 'CANCELLED' && Number(loan.balance) > 0;
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santo_Domingo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const amount =
    detail.data && collectible
      ? getAmountToBringCurrent(detail.data.schedule, today, detail.data.lateFees ?? []) ||
        getNextScheduledAmount(detail.data.schedule)
      : 0;
  const nextDate = loan.nextPaymentDate
    ? new Date(loan.nextPaymentDate).toLocaleDateString('es-DO', { timeZone: 'UTC' })
    : 'Sin cuotas pendientes';

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/35" />
        <Dialog.Content
          asChild
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocus?.focus();
          }}
        >
          <motion.div
            initial={{ x: reducedMotion ? 0 : '100%' }}
            animate={{ x: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.22 }}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-border-soft bg-card font-sans text-text-primary shadow-modal outline-none"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border-soft p-5">
              <div>
                <Dialog.Title className="text-base font-semibold">Vista rápida</Dialog.Title>
                <Dialog.Description className="mt-1 text-xs text-text-secondary tabular-nums">
                  Préstamo #{loan.loanNumber}
                </Dialog.Description>
              </div>
              <Dialog.Close
                aria-label="Cerrar vista rápida"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-soft hover:bg-surface-subtle"
              >
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>
            <div className="flex-1 space-y-6 overflow-y-auto p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">
                  {loanInitials(name)}
                </span>
                <div className="min-w-0">
                  <h2 className="break-words text-lg font-bold">{name}</h2>
                  <div className="mt-1">
                    <LoanStatusBadge loan={loan} />
                  </div>
                </div>
              </div>
              {phone ? (
                <div className="flex flex-wrap gap-2 text-sm">
                  <a
                    className="inline-flex items-center gap-2 rounded-xl border border-border-soft px-3 py-2 tabular-nums"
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
                      className="inline-flex items-center gap-2 rounded-xl bg-primary-soft px-3 py-2 font-semibold text-primary"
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
              <section>
                <h3 className="mb-4 text-sm font-semibold">Condiciones del préstamo</h3>
                <dl className="grid grid-cols-2 gap-4 text-sm tabular-nums">
                  {[
                    ['Capital', money(loan.principal)],
                    ['Tasa', `${loan.interestRate}%`],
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
                    className="mt-2 h-8 w-36 animate-pulse rounded-xl bg-surface-muted-ui"
                  />
                ) : detail.error ? (
                  <div role="alert" className="mt-2 text-sm text-state-danger">
                    {detail.error}
                    <button
                      type="button"
                      onClick={detail.retry}
                      className="mt-2 block rounded-xl border border-current px-3 py-2"
                    >
                      Reintentar
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="mt-1 text-2xl font-bold tabular-nums">{money(amount)}</p>
                    <p className="mt-1 text-xs text-text-secondary">
                      {!collectible
                        ? 'Sin saldo por cobrar'
                        : amount > 0
                          ? 'Cuotas exigibles y mora, o próxima cuota'
                          : 'Sin cuotas pendientes; revisa el detalle del saldo.'}
                    </p>
                  </>
                )}
              </section>
            </div>
            <div className="space-y-2 border-t border-border-soft p-5">
              {collectible && (
                <Link
                  href={`/prestamos/cobrar?loanId=${encodeURIComponent(loan.id)}`}
                  className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover"
                >
                  <HandCoins className="h-4 w-4" />
                  Registrar cobro
                </Link>
              )}
              <Link
                href={`/prestamos/${encodeURIComponent(loan.id)}`}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-soft text-sm font-semibold hover:bg-surface-subtle"
              >
                Abrir detalle completo
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
