'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertTriangle,
  Check,
  FileText,
  Loader2,
  Printer,
  Receipt,
  RefreshCw,
  X,
} from 'lucide-react';
import type { ClientDetail } from '@inversiones/shared';
import { getPaymentsByLoan, type Payment } from '@/lib/api/payments';
import { getSettings, type SystemSettings } from '@/lib/api/settings';
import { fetchClientCache } from '@/lib/client-cache';
import { printHtmlDocument } from '@/lib/print-document';
import { isSettledClientLoan } from './client-detail.helpers';
import {
  buildClientStatementLetterHtml,
  buildClientStatementReceiptHtml,
  summarizeClientStatement,
  type ClientStatementCompany,
  type ClientStatementData,
} from './client-statement.helpers';

export interface ClientAccountStatementModalProps {
  isOpen: boolean;
  client: ClientDetail;
  onClose: () => void;
}

type StatementFormat = 'letter' | 'receipt';

const DEFAULT_COMPANY_NAME = 'Inversiones Willians Marte';

function toCompany(settings: SystemSettings | null): ClientStatementCompany {
  return {
    name: settings?.companyName?.trim() || DEFAULT_COMPANY_NAME,
    taxId: settings?.companyTaxId ?? null,
    phone: settings?.companyPhone ?? null,
    address: settings?.companyAddress ?? null,
  };
}

export function ClientAccountStatementModal({
  isOpen,
  client,
  onClose,
}: ClientAccountStatementModalProps) {
  if (!isOpen) return null;
  return <ClientAccountStatementDialog key={client.id} client={client} onClose={onClose} />;
}

function ClientAccountStatementDialog({
  client,
  onClose,
}: {
  client: ClientDetail;
  onClose: () => void;
}) {
  const hasActiveLoans = client.loans.some((loan) => !isSettledClientLoan(loan));
  const hasSettledLoans = client.loans.some((loan) => isSettledClientLoan(loan));

  const [format, setFormat] = useState<StatementFormat>('letter');
  const [includeSettled, setIncludeSettled] = useState(!hasActiveLoans && hasSettledLoans);
  const [includePayments, setIncludePayments] = useState(true);
  const [companySettings, setCompanySettings] = useState<SystemSettings | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(client.loans.length > 0);
  const [paymentsErrorCount, setPaymentsErrorCount] = useState(0);
  const [printError, setPrintError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const fullName = `${client.firstName} ${client.lastName}`.trim() || 'Cliente';

  useEffect(() => {
    let active = true;
    fetchClientCache('settings', getSettings, 300_000)
      .then((settings) => {
        if (active) setCompanySettings(settings);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (client.loans.length === 0) {
      queueMicrotask(() => {
        if (!active) return;
        setPayments([]);
        setPaymentsErrorCount(0);
        setLoadingPayments(false);
      });
      return () => {
        active = false;
      };
    }

    queueMicrotask(() => {
      if (!active) return;
      setLoadingPayments(true);
      setPaymentsErrorCount(0);
    });

    Promise.allSettled(client.loans.map((loan) => getPaymentsByLoan(loan.id))).then((results) => {
      if (!active) return;
      const byId = new Map<string, Payment>();
      let failed = 0;

      for (const result of results) {
        if (result.status === 'fulfilled') {
          for (const payment of result.value) {
            if (payment?.id) {
              byId.set(payment.id, payment);
            }
          }
        } else {
          failed += 1;
        }
      }

      setPayments([...byId.values()]);
      setPaymentsErrorCount(failed);
      setLoadingPayments(false);
    });

    return () => {
      active = false;
    };
  }, [client.loans, attempt]);

  const summary = useMemo(
    () =>
      summarizeClientStatement({
        client,
        payments,
        company: toCompany(companySettings),
        options: {
          includeSettled,
          includePayments,
        },
      }),
    [client, payments, companySettings, includeSettled, includePayments],
  );

  const handleRetryPayments = useCallback(() => {
    setPrintError(null);
    setAttempt((value) => value + 1);
  }, []);

  const handlePrint = useCallback(() => {
    setPrintError(null);

    const data: ClientStatementData = {
      client,
      payments,
      company: toCompany(companySettings),
      options: {
        includeSettled,
        includePayments,
        issuedAt: new Date(),
      },
    };

    const html =
      format === 'letter'
        ? buildClientStatementLetterHtml(data)
        : buildClientStatementReceiptHtml(data);

    const title = `Estado de cuenta - ${fullName}`;
    if (!printHtmlDocument(html, { title })) {
      setPrintError('No se pudo abrir la impresión en este dispositivo.');
    }
  }, [client, payments, companySettings, includeSettled, includePayments, format, fullName]);

  const isPrintingBlocked = loadingPayments && includePayments;

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-[24px] border border-border-soft bg-card p-5 font-sans text-text-primary shadow-modal outline-none sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary"
              >
                <FileText className="size-5" />
              </span>
              <div className="min-w-0">
                <Dialog.Title className="text-base font-bold tracking-tight text-text-primary">
                  Estado de cuenta
                </Dialog.Title>
                <Dialog.Description className="truncate text-xs text-text-muted">
                  {fullName}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Cerrar"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
              >
                <X className="size-4" />
              </button>
            </Dialog.Close>
          </div>

          <div
            role="group"
            aria-label="Formato de impresión"
            className="mt-5 grid grid-cols-2 gap-3"
          >
            <button
              type="button"
              aria-pressed={format === 'letter'}
              onClick={() => {
                setFormat('letter');
                setPrintError(null);
              }}
              className={`relative flex flex-col items-center gap-2.5 rounded-2xl border px-4 py-5 text-center transition ${
                format === 'letter'
                  ? 'border-primary bg-primary-soft/55 ring-2 ring-primary/20'
                  : 'border-border-soft bg-surface-subtle/75 hover:bg-surface-muted-ui/70'
              }`}
            >
              {format === 'letter' ? (
                <span className="absolute right-2.5 top-2.5 grid size-5 place-items-center rounded-full bg-action-primary text-action-foreground">
                  <Check className="size-3" aria-hidden="true" />
                </span>
              ) : null}
              <span
                aria-hidden="true"
                className={`grid size-11 place-items-center rounded-2xl transition ${
                  format === 'letter'
                    ? 'bg-action-primary text-action-foreground shadow-action'
                    : 'bg-card text-text-secondary shadow-soft'
                }`}
              >
                <FileText className="size-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-text-primary">Hoja Carta</p>
                <p className="mt-0.5 text-[11px] font-medium text-text-muted">Tamaño carta</p>
              </div>
            </button>

            <button
              type="button"
              aria-pressed={format === 'receipt'}
              onClick={() => {
                setFormat('receipt');
                setPrintError(null);
              }}
              className={`relative flex flex-col items-center gap-2.5 rounded-2xl border px-4 py-5 text-center transition ${
                format === 'receipt'
                  ? 'border-primary bg-primary-soft/55 ring-2 ring-primary/20'
                  : 'border-border-soft bg-surface-subtle/75 hover:bg-surface-muted-ui/70'
              }`}
            >
              {format === 'receipt' ? (
                <span className="absolute right-2.5 top-2.5 grid size-5 place-items-center rounded-full bg-action-primary text-action-foreground">
                  <Check className="size-3" aria-hidden="true" />
                </span>
              ) : null}
              <span
                aria-hidden="true"
                className={`grid size-11 place-items-center rounded-2xl transition ${
                  format === 'receipt'
                    ? 'bg-action-primary text-action-foreground shadow-action'
                    : 'bg-card text-text-secondary shadow-soft'
                }`}
              >
                <Receipt className="size-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-text-primary">Recibo 80mm</p>
                <p className="mt-0.5 text-[11px] font-medium text-text-muted">Papel térmico</p>
              </div>
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer select-none items-center gap-2 rounded-full bg-surface-subtle px-3 py-1.5 text-xs font-semibold text-text-primary transition hover:bg-surface-muted-ui">
              <input
                type="checkbox"
                checked={includePayments}
                onChange={(event) => setIncludePayments(event.target.checked)}
                className="size-3.5 rounded border-border-strong accent-action-primary"
              />
              <span>Historial de pagos</span>
              {!loadingPayments && summary.includedPaymentsCount > 0 ? (
                <span className="rounded-full bg-card px-1.5 py-0.5 text-[10px] font-bold text-text-secondary tabular-nums">
                  {summary.includedPaymentsCount}
                </span>
              ) : null}
            </label>

            {hasSettledLoans ? (
              <label className="inline-flex cursor-pointer select-none items-center gap-2 rounded-full bg-surface-subtle px-3 py-1.5 text-xs font-semibold text-text-primary transition hover:bg-surface-muted-ui">
                <input
                  type="checkbox"
                  checked={includeSettled}
                  onChange={(event) => setIncludeSettled(event.target.checked)}
                  className="size-3.5 rounded border-border-strong accent-action-primary"
                />
                <span>Saldados</span>
              </label>
            ) : null}
          </div>

          {paymentsErrorCount > 0 ? (
            <div
              role="status"
              className="mt-3.5 flex items-center justify-between gap-2 rounded-2xl bg-state-warning-bg px-3 py-2 text-xs text-state-warning"
            >
              <span className="flex min-w-0 items-center gap-1.5 font-medium">
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Pagos no disponibles</span>
              </span>
              <button
                type="button"
                onClick={handleRetryPayments}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-card px-2.5 py-1 text-[11px] font-semibold text-state-warning transition hover:bg-surface-subtle"
              >
                <RefreshCw className="size-3" />
                Reintentar
              </button>
            </div>
          ) : null}

          {printError ? (
            <div
              role="alert"
              className="mt-3.5 flex items-center gap-2 rounded-2xl bg-state-danger-bg px-3 py-2 text-xs font-semibold text-state-danger"
            >
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{printError}</span>
            </div>
          ) : null}

          <div className="mt-5 flex items-center justify-end gap-2 border-t border-border-soft pt-4">
            <Dialog.Close asChild>
              <button
                type="button"
                className="inline-flex h-10 items-center justify-center rounded-full bg-surface-subtle px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
              >
                Cancelar
              </button>
            </Dialog.Close>
            <button
              type="button"
              disabled={isPrintingBlocked}
              onClick={handlePrint}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-60"
            >
              {isPrintingBlocked ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Printer className="size-3.5" aria-hidden="true" />
              )}
              Imprimir
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
