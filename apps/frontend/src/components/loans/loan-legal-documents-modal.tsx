'use client';

import { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { FileCheck2, FileSignature, FileSpreadsheet, FileText, MessageCircle, Printer, X } from 'lucide-react';
import type { LoanDetail } from '@/lib/api/loans';
import { getSettings, type SystemSettings } from '@/lib/api/settings';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import { formatLoanCode, formatLoanPaymentReceiptCode, getLoanPaymentSequence } from '@/lib/codes';
import {
  buildAccountStatementHtml,
  buildLoanContractHtml,
  buildPayoffLetterHtml,
  buildPromissoryNoteHtml,
  type LegalCompanyInfo,
} from '@/lib/legal-documents';
import { printHtmlDocument } from '@/lib/print-document';
import { buildAccountStatementWhatsApp, openWhatsAppLink } from '@/lib/whatsapp-smart';

export type LegalDocumentTab = 'contract' | 'promissory' | 'statement' | 'payoff';

export interface LoanLegalDocumentsModalProps {
  open: boolean;
  onClose: () => void;
  loan: LoanDetail;
  initialTab?: LegalDocumentTab;
}

const paymentMethodLabels: Record<string, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  BANK_TRANSFER: 'Transferencia',
  DEPOSIT: 'Depósito bancario',
  BANK_DEPOSIT: 'Depósito bancario',
  CARD: 'Tarjeta de crédito',
  CREDIT_CARD: 'Tarjeta de crédito',
  Tarjeta: 'Tarjeta de crédito',
  CHECK: 'Cheque',
  CHEQUE: 'Cheque',
  OTHER: 'Otro',
};

function formatMethod(method?: string | null): string | null {
  const trimmed = method?.trim();
  if (!trimmed) return null;
  return paymentMethodLabels[trimmed] ?? paymentMethodLabels[trimmed.toUpperCase()] ?? trimmed;
}

function getRegularInstallment(loan: LoanDetail): number {
  if (
    loan.schedule.length >= 2 &&
    loan.interestType !== 'INDEFINITE' &&
    Number(loan.schedule[0].principalPart) === 0 &&
    Number(loan.schedule[1].principalPart) > 0
  ) {
    return Number(loan.schedule[1].amount) || 0;
  }
  if (loan.schedule[0]) {
    return Number(loan.schedule[0].amount) || 0;
  }
  return loan.term > 0 ? Number(loan.totalAmount) / loan.term : Number(loan.totalAmount) || 0;
}

const actionClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50';

export function LoanLegalDocumentsModal(props: LoanLegalDocumentsModalProps) {
  if (!props.open) return null;
  return <LegalDocumentsDialog key={props.loan.id} {...props} />;
}

function LegalDocumentsDialog({
  onClose,
  loan,
  initialTab = 'contract',
}: LoanLegalDocumentsModalProps) {
  const isPaid = loan.status === 'PAID';
  const [activeTab, setActiveTab] = useState<LegalDocumentTab>(() =>
    initialTab === 'payoff' && !isPaid ? 'contract' : initialTab,
  );
  const [settings, setSettings] = useState<SystemSettings | null>(
    () => readClientCache<SystemSettings>('settings')?.data ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);

  useEffect(() => {
    let active = true;
    fetchClientCache('settings', getSettings, 300_000)
      .then((loaded) => {
        if (active) setSettings(loaded);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const clientName = `${loan.client.firstName} ${loan.client.lastName}`.trim();
  const loanCode = formatLoanCode(loan.loanNumber);
  const regularInstallment = useMemo(() => getRegularInstallment(loan), [loan]);

  const companyInfo: LegalCompanyInfo = useMemo(
    () => ({
      name: settings?.companyName ?? null,
      taxId: settings?.companyTaxId ?? null,
      address: settings?.companyAddress ?? null,
      phone: settings?.companyPhone ?? null,
      email: settings?.companyEmail ?? null,
    }),
    [settings],
  );

  const guarantor = useMemo(
    () =>
      loan.guarantorName?.trim()
        ? {
            name: loan.guarantorName.trim(),
            identification: loan.guarantorIdentification ?? null,
            phone: loan.guarantorPhone ?? null,
            relation: loan.guarantorRelation ?? null,
          }
        : null,
    [
      loan.guarantorIdentification,
      loan.guarantorName,
      loan.guarantorPhone,
      loan.guarantorRelation,
    ],
  );

  const openInstallments = useMemo(
    () =>
      [...loan.schedule]
        .filter((row) => row.status !== 'PAID' && row.status !== 'CANCELLED')
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [loan.schedule],
  );
  const nextInstallment = openInstallments[0] ?? null;
  const overdueAmount = useMemo(
    () =>
      loan.schedule
        .filter((row) => row.status === 'OVERDUE')
        .reduce(
          (sum, row) => sum + Math.max(0, Number(row.amount) - Number(row.paidAmount ?? 0)),
          0,
        ),
    [loan.schedule],
  );
  const totalPaid = useMemo(
    () => loan.payments.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [loan.payments],
  );
  const latestPayment = useMemo(
    () =>
      [...loan.payments].sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))[0] ?? null,
    [loan.payments],
  );

  const { documentHtml, documentTitle } = useMemo(() => {
    const borrower = {
      name: clientName,
      identification: loan.client.identification,
      phone: loan.client.phone ?? null,
    };

    if (activeTab === 'promissory') {
      const lastDueDate =
        loan.endDate ?? loan.schedule[loan.schedule.length - 1]?.dueDate ?? null;
      return {
        documentTitle: `Pagaré #${loanCode} · ${clientName}`,
        documentHtml: buildPromissoryNoteHtml({
          company: companyInfo,
          loanNumber: loanCode,
          date: loan.startDate,
          amount:
            Number(loan.totalAmount) > 0 ? Number(loan.totalAmount) : Number(loan.principal),
          borrower,
          guarantor,
          firstDueDate: loan.schedule[0]?.dueDate ?? loan.nextPaymentDate,
          maturityDate: loan.interestType === 'INDEFINITE' ? null : lastDueDate,
          installments: loan.term,
          installmentAmount: regularInstallment,
          interestRate: Number(loan.interestRate),
          paymentFrequency: loan.paymentFreq,
          notes: loan.notes,
        }),
      };
    }

    if (activeTab === 'statement') {
      return {
        documentTitle: `Estado de cuenta #${loanCode} · ${clientName}`,
        documentHtml: buildAccountStatementHtml({
          company: companyInfo,
          loanNumber: loanCode,
          clientName,
          clientIdentification: loan.client.identification,
          loan: {
            principal: Number(loan.principal),
            balance: Number(loan.balance),
            interestRate: Number(loan.interestRate),
            interestType: loan.interestType,
            paymentFrequency: loan.paymentFreq,
            term: loan.term,
            totalAmount: Number(loan.totalAmount),
            startDate: loan.startDate,
            endDate: loan.endDate,
            status: loan.status,
            paidAmount: totalPaid,
            overdueAmount,
            nextDueDate: nextInstallment?.dueDate ?? loan.nextPaymentDate,
          },
          schedule: loan.schedule.map((item) => ({
            dueDate: item.dueDate,
            amount: Number(item.amount),
            principalPart: Number(item.principalPart),
            interestPart: Number(item.interestPart),
            paidAmount: item.paidAmount != null ? Number(item.paidAmount) : null,
            status: item.status,
            paidDate: item.paidDate,
          })),
          payments: loan.payments.map((payment) => ({
            receiptNumber: formatLoanPaymentReceiptCode(
              loan.loanNumber,
              getLoanPaymentSequence(loan.payments, payment.id),
              payment.id,
            ),
            id: payment.id,
            paymentDate: payment.paymentDate,
            amount: Number(payment.amount),
            paymentMethod: formatMethod(payment.paymentMethod),
            reference: payment.reference,
            notes: payment.notes,
            receivedBy: payment.receivedBy ?? null,
          })),
        }),
      };
    }

    if (activeTab === 'payoff' && isPaid) {
      return {
        documentTitle: `Carta de saldo #${loanCode} · ${clientName}`,
        documentHtml: buildPayoffLetterHtml({
          company: companyInfo,
          loanNumber: loanCode,
          clientName,
          clientIdentification: loan.client.identification,
          originalPrincipal: Number(loan.principal),
          totalPaid: totalPaid > 0 ? totalPaid : Number(loan.totalAmount) || Number(loan.principal),
          lastPaymentDate: latestPayment?.paymentDate ?? loan.endDate,
          settlementDate: latestPayment?.paymentDate ?? new Date(),
        }),
      };
    }

    return {
      documentTitle: `Contrato de préstamo #${loanCode} · ${clientName}`,
      documentHtml: buildLoanContractHtml({
        company: companyInfo,
        loanNumber: loanCode,
        date: loan.startDate,
        borrower,
        guarantor,
        collaterals: (loan.collaterals ?? []).map((item) => ({
          type: item.type,
          description: item.description,
          serialOrPlate: item.serialOrPlate ?? null,
          estimatedValue: item.estimatedValue ?? null,
          notes: item.notes ?? null,
        })),
        principal: Number(loan.principal),
        closingFeeAmount: loan.closingFeeAmount ?? null,
        interestRate: Number(loan.interestRate),
        interestType: loan.interestType,
        paymentFrequency: loan.paymentFreq,
        term: loan.term,
        installmentAmount: regularInstallment,
        firstDueDate: loan.schedule[0]?.dueDate ?? loan.nextPaymentDate ?? loan.startDate,
        totalAmount: Number(loan.totalAmount),
        notes: loan.notes,
      }),
    };
  }, [
    activeTab,
    clientName,
    companyInfo,
    guarantor,
    isPaid,
    latestPayment?.paymentDate,
    loan,
    loanCode,
    nextInstallment?.dueDate,
    overdueAmount,
    regularInstallment,
    totalPaid,
  ]);

  function handlePrint() {
    setError(null);
    if (!printHtmlDocument(documentHtml, { title: documentTitle })) {
      setError('No se pudo abrir el diálogo de impresión en este dispositivo.');
    }
  }

  async function handleSendWhatsApp() {
    if (!loan.client.phone || sendingWhatsApp) return;
    setSendingWhatsApp(true);
    setError(null);
    try {
      const nextDueRemaining = nextInstallment
        ? Math.max(0, Number(nextInstallment.amount) - Number(nextInstallment.paidAmount ?? 0))
        : Number(loan.balance);
      const result = await buildAccountStatementWhatsApp({
        phone: loan.client.phone,
        clientName,
        loanNumber: loanCode,
        balance: Number(loan.balance),
        installmentAmount: nextInstallment ? Number(nextInstallment.amount) : regularInstallment,
        nextDueDate: nextInstallment?.dueDate ?? loan.nextPaymentDate,
        overdueAmount,
        amountDue: overdueAmount > 0 ? overdueAmount : nextDueRemaining,
        settings: settings
          ? {
              companyName: settings.companyName,
              whatsappTemplates: settings.whatsappTemplates,
            }
          : undefined,
      });
      if (!result.url || !openWhatsAppLink(result.url)) {
        setError('El teléfono del cliente no es válido para enviar por WhatsApp.');
      }
    } catch {
      setError('No se pudo preparar el mensaje de WhatsApp.');
    } finally {
      setSendingWhatsApp(false);
    }
  }

  const tabs: Array<{
    id: LegalDocumentTab;
    label: string;
    icon: typeof FileText;
    disabled?: boolean;
    badge?: string;
  }> = [
    { id: 'contract', label: 'Contrato', icon: FileSignature },
    { id: 'promissory', label: 'Pagaré', icon: FileText },
    { id: 'statement', label: 'Estado de cuenta', icon: FileSpreadsheet },
    {
      id: 'payoff',
      label: 'Carta de saldo',
      icon: FileCheck2,
      disabled: !isPaid,
      badge: !isPaid ? 'Al saldar' : undefined,
    },
  ];

  const hasValidPhone = Boolean(loan.client.phone && loan.client.phone.replace(/\D/g, '').length >= 7);

  return (
    <Dialog.Root
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/45 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex h-[min(92dvh,860px)] w-[min(95vw,920px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] border border-border-soft bg-card text-text-primary shadow-modal outline-none">
          <header className="iwm-liquidity-gradient flex shrink-0 items-start justify-between gap-3 p-5 text-white">
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-extrabold tracking-tight">
                Documentos legales
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-white/80 tabular-nums">
                Préstamo #{loanCode} · {clientName}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Cerrar documentos legales"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
            >
              <X className="size-4" aria-hidden="true" />
            </Dialog.Close>
          </header>

          <div className="shrink-0 border-b border-border-soft bg-card px-5 py-3">
            <div
              role="tablist"
              aria-label="Tipo de documento legal"
              className="flex flex-wrap gap-1.5"
            >
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    disabled={tab.disabled}
                    onClick={() => {
                      if (!tab.disabled) {
                        setError(null);
                        setActiveTab(tab.id);
                      }
                    }}
                    className={`inline-flex min-h-9 items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? 'bg-action-primary text-action-foreground shadow-action'
                        : tab.disabled
                          ? 'cursor-not-allowed bg-surface-subtle/60 text-text-muted opacity-65'
                          : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary'
                    }`}
                  >
                    <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                    {tab.badge && (
                      <span className="rounded-full bg-card/85 px-2 py-0.5 text-[10px] font-bold text-text-muted">
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col bg-surface-subtle p-4">
            <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-border-soft bg-white shadow-soft">
              <iframe
                key={activeTab}
                title={documentTitle}
                sandbox=""
                srcDoc={documentHtml}
                className="h-full w-full border-0 bg-white"
              />
            </div>
            {error && (
              <p
                role="alert"
                className="mt-3 shrink-0 rounded-2xl bg-state-danger-bg px-4 py-2.5 text-xs font-medium text-state-danger"
              >
                {error}
              </p>
            )}
          </div>

          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border-soft bg-card p-4">
            {activeTab === 'statement' && hasValidPhone && (
              <button
                type="button"
                disabled={sendingWhatsApp}
                onClick={() => void handleSendWhatsApp()}
                className={`${actionClass} bg-primary-soft text-primary hover:bg-primary-border`}
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                {sendingWhatsApp ? 'Preparando…' : 'Enviar por WhatsApp'}
              </button>
            )}
            <button
              type="button"
              onClick={handlePrint}
              className={`${actionClass} bg-action-primary text-action-foreground shadow-action hover:bg-action-primary-hover`}
            >
              <Printer className="size-4" aria-hidden="true" />
              Imprimir
            </button>
            <Dialog.Close
              className={`${actionClass} border border-border-soft bg-card text-text-secondary hover:bg-surface-subtle`}
            >
              Cerrar
            </Dialog.Close>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
