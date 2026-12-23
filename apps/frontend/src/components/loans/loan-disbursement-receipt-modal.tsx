'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Printer, ReceiptText, X } from 'lucide-react';
import type { LoanReceipt } from '@inversiones/shared';
import { buildReceiptPdfFilename, formatLoanCode, formatLoanDisbursementReceiptCode } from '@/lib/codes';
import { formatDop } from '@/lib/currency';
import {
  amountToSpanishWords,
  receiptCopyLabel,
  type ReceiptCopy,
} from './loan-disbursement-receipt.helpers';

export type DisbursementOutputMode = 'two-part' | ReceiptCopy;

export interface LoanDisbursementReceiptModalProps {
  receipt: LoanReceipt;
  onClose: () => void;
  installmentAmount?: number | null;
  interestType?: string | null;
}

type LoanSnapshotWithExtras = LoanReceipt['snapshot']['loan'] & {
  installmentAmount?: number | null;
  interestType?: string | null;
};

const FREQUENCY: Record<string, string> = {
  DAILY: 'Diaria',
  WEEKLY: 'Semanal',
  BIWEEKLY: 'Quincenal',
  MONTHLY: 'Mensual',
  QUARTERLY: 'Trimestral',
};

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('es-DO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatReceiptAmount(value: number) {
  const rounded = Math.round(value * 100) / 100;
  const hasCents = Math.abs(rounded - Math.trunc(rounded)) > 0.001;
  return formatDop(rounded, { space: true, decimals: hasCents ? 2 : 0 });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!);
}

export function ReceiptContent({
  receipt,
  mode,
  installmentAmount: fallbackInstallmentAmount,
  interestType: fallbackInterestType,
}: {
  receipt: LoanReceipt;
  mode: DisbursementOutputMode;
  installmentAmount?: number | null;
  interestType?: string | null;
}) {
  const { company, client, loan, issuance } = receipt.snapshot;
  const loanExtras = loan as LoanSnapshotWithExtras;
  const resolvedInstallmentAmount = loanExtras.installmentAmount ?? fallbackInstallmentAmount ?? null;
  const isIndefinite = (loanExtras.interestType ?? fallbackInterestType) === 'INDEFINITE';
  const hasInstallment =
    resolvedInstallmentAmount != null &&
    Number.isFinite(resolvedInstallmentAmount) &&
    resolvedInstallmentAmount > 0;
  const receiptCode = formatLoanDisbursementReceiptCode(issuance.receiptNumber);
  const loanCode = formatLoanCode(loan.number);
  const termLabel = isIndefinite
    ? 'Indefinido'
    : `${loan.term} ${loan.term === 1 ? 'cuota' : 'cuotas'}`;
  const frequencyLabel = FREQUENCY[loan.paymentFrequency] ?? loan.paymentFrequency;

  return (
    <div
      data-receipt-copy={mode}
      style={{
        background: '#ffffff',
        boxSizing: 'border-box',
        color: '#000000',
        fontFamily: "'Arial', Helvetica, sans-serif",
        fontSize: '13px',
        fontWeight: 400,
        fontVariantNumeric: 'tabular-nums',
        lineHeight: 1.4,
        textRendering: 'geometricPrecision',
        WebkitFontSmoothing: 'none',
        WebkitPrintColorAdjust: 'exact',
        printColorAdjust: 'exact',
        margin: '0 auto',
        padding: '3mm 2.5mm',
        textAlign: 'center',
        width: '72mm',
        overflowWrap: 'anywhere',
      }}
    >
      <div style={{ borderBottom: '1.5px dashed #000000', paddingBottom: '6px' }}>
        <strong
          style={{
            display: 'block',
            fontSize: '15px',
            fontWeight: 800,
            letterSpacing: '0.03em',
            lineHeight: 1.25,
          }}
        >
          {company.name.toUpperCase()}
        </strong>
        {(company.taxId || company.phone || company.address) && (
          <div style={{ fontSize: '11.5px', fontWeight: 400, lineHeight: 1.35, marginTop: '2px' }}>
            {company.taxId && <div>RNC: {company.taxId}</div>}
            {company.phone && <div>Tel: {company.phone}</div>}
            {company.address && <div>{company.address}</div>}
          </div>
        )}
      </div>

      <div style={{ margin: '7px 0' }}>
        <strong
          style={{
            display: 'block',
            fontSize: '14px',
            fontWeight: 800,
            letterSpacing: '0.04em',
          }}
        >
          RECIBO DE DESEMBOLSO
        </strong>
        <div style={{ fontSize: '13px', fontWeight: 700, marginTop: '1px' }}>
          No. {receiptCode}
        </div>
        {mode !== 'two-part' && (
          <div
            style={{
              fontSize: '11.5px',
              fontWeight: 700,
              letterSpacing: '0.04em',
              marginTop: '2px',
            }}
          >
            {receiptCopyLabel(mode)}
          </div>
        )}
      </div>

      <div
        style={{
          borderBottom: '1.5px dashed #000000',
          borderTop: '1.5px dashed #000000',
          padding: '6px 0',
          textAlign: 'left',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: '8px',
            marginBottom: '5px',
          }}
        >
          <div>
            <div style={{ fontSize: '11.5px', fontWeight: 400, lineHeight: 1.15 }}>Fecha</div>
            <div style={{ fontSize: '13px', fontWeight: 700, lineHeight: 1.3 }}>
              {formatDate(issuance.issuedAt)}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '11.5px', fontWeight: 400, lineHeight: 1.15 }}>Préstamo</div>
            <div style={{ fontSize: '13px', fontWeight: 800, lineHeight: 1.3 }}>#{loanCode}</div>
          </div>
        </div>

        <div style={{ display: 'grid', gap: '2px' }}>
          <div>
            <span style={{ fontWeight: 400 }}>Cliente:</span>{' '}
            <strong style={{ fontWeight: 700 }}>{client.name}</strong>
          </div>
          <div>
            <span style={{ fontWeight: 400 }}>Cédula:</span> {client.identification ?? '—'}
          </div>
          <div>
            <span style={{ fontWeight: 400 }}>Producto:</span> {loan.product}
          </div>
        </div>
      </div>

      <div
        style={{
          borderBottom: '1.5px dashed #000000',
          padding: '8px 0',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            fontSize: '11.5px',
            fontWeight: 700,
            letterSpacing: '0.05em',
            marginBottom: '2px',
          }}
        >
          MONTO DEL PRÉSTAMO
        </div>
        <div style={{ fontSize: '18px', fontWeight: 800, lineHeight: 1.2 }}>
          {formatReceiptAmount(loan.principal)}
        </div>
        <div style={{ fontSize: '11.5px', fontWeight: 400, lineHeight: 1.3, marginTop: '3px' }}>
          {amountToSpanishWords(loan.principal).toUpperCase()}
        </div>
        {loan.disbursedAmount !== loan.principal && (
          <div style={{ fontSize: '12px', fontWeight: 400, marginTop: '5px' }}>
            Monto entregado:{' '}
            <strong style={{ fontWeight: 800 }}>
              {formatReceiptAmount(loan.disbursedAmount)}
            </strong>
          </div>
        )}
      </div>

      <div
        style={{
          borderBottom: '1.5px dashed #000000',
          padding: '7px 0',
          textAlign: 'left',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px 8px',
          }}
        >
          {hasInstallment ? (
            <>
              <div>
                <div style={{ fontSize: '11.5px', fontWeight: 400, lineHeight: 1.15 }}>
                  {isIndefinite ? 'Cuota (interés)' : 'Cuota'}
                </div>
                <div style={{ fontSize: '14px', fontWeight: 800, lineHeight: 1.25 }}>
                  {formatReceiptAmount(resolvedInstallmentAmount)}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 400, lineHeight: 1.15 }}>Plazo</div>
                <div style={{ fontSize: '13px', fontWeight: 700, lineHeight: 1.25 }}>
                  {termLabel}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11.5px', fontWeight: 400, lineHeight: 1.15 }}>
                  Frecuencia
                </div>
                <div style={{ fontSize: '13px', fontWeight: 700, lineHeight: 1.25 }}>
                  {frequencyLabel}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 400, lineHeight: 1.15 }}>
                  Primera cuota
                </div>
                <div style={{ fontSize: '13px', fontWeight: 700, lineHeight: 1.25 }}>
                  {formatDate(loan.firstPaymentDate)}
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div style={{ fontSize: '11.5px', fontWeight: 400, lineHeight: 1.15 }}>
                  Frecuencia
                </div>
                <div style={{ fontSize: '13px', fontWeight: 700, lineHeight: 1.25 }}>
                  {frequencyLabel}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 400, lineHeight: 1.15 }}>Plazo</div>
                <div style={{ fontSize: '13px', fontWeight: 700, lineHeight: 1.25 }}>
                  {termLabel}
                </div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 400, lineHeight: 1.15 }}>
                  Primera cuota
                </div>
                <div style={{ fontSize: '13px', fontWeight: 700, lineHeight: 1.25 }}>
                  {formatDate(loan.firstPaymentDate)}
                </div>
              </div>
            </>
          )}
        </div>

        <div style={{ display: 'grid', gap: '2px', marginTop: '6px' }}>
          {loan.purpose && (
            <div>
              <span style={{ fontWeight: 400 }}>Propósito:</span> {loan.purpose}
            </div>
          )}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              gap: '8px',
            }}
          >
            <span style={{ fontWeight: 400 }}>Registrado por</span>
            <strong style={{ fontWeight: 700, textAlign: 'right' }}>
              {issuance.generatedBy}
            </strong>
          </div>
        </div>
      </div>

      <p style={{ fontSize: '11.5px', fontWeight: 400, margin: '8px 0 9px', lineHeight: 1.35 }}>
        Declaro haber recibido el monto entregado indicado en este recibo.
      </p>

      <div style={{ display: 'grid', gap: '8px', fontWeight: 400 }}>
        <div style={{ border: '1.5px solid #000000', padding: '28px 8px 6px' }}>
          <div
            style={{
              borderTop: '1.5px dashed #000000',
              fontSize: '11.5px',
              fontWeight: 400,
              paddingTop: '4px',
            }}
          >
            Firma del cliente
          </div>
        </div>
        <div style={{ border: '1.5px solid #000000', padding: '28px 8px 6px' }}>
          <div
            style={{
              borderTop: '1.5px dashed #000000',
              fontSize: '11.5px',
              fontWeight: 400,
              paddingTop: '4px',
            }}
          >
            Firma del representante
          </div>
        </div>
      </div>
    </div>
  );
}

export function LoanDisbursementReceiptModal({
  receipt,
  onClose,
  installmentAmount,
  interestType,
}: LoanDisbursementReceiptModalProps) {
  const receiptCode = formatLoanDisbursementReceiptCode(receipt.snapshot.issuance.receiptNumber);
  const loanCode = formatLoanCode(receipt.snapshot.loan.number);
  const loanExtras = receipt.snapshot.loan as LoanSnapshotWithExtras;
  const resolvedInstallmentAmount = loanExtras.installmentAmount ?? installmentAmount ?? null;
  const isIndefinite = (loanExtras.interestType ?? interestType) === 'INDEFINITE';
  const hasInstallment =
    resolvedInstallmentAmount != null &&
    Number.isFinite(resolvedInstallmentAmount) &&
    resolvedInstallmentAmount > 0;

  const receiptRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<DisbursementOutputMode>('two-part');
  const [savingPdf, setSavingPdf] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  async function handlePrint() {
    setActionError(null);
    const content = receiptRef.current;
    if (!content) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      setActionError('Permite las ventanas emergentes en tu navegador para imprimir el recibo.');
      return;
    }
    printWindow.document.write(`
      <html><head><title>Recibo #${receiptCode} · ${escapeHtml(receipt.snapshot.client.name)} · Préstamo #${loanCode}</title>
      <style>
        @page { margin: 0; size: 76mm auto; }
        html, body { margin: 0; padding: 0; width: 76mm; background: #ffffff; color: #000000; -webkit-print-color-adjust: exact; print-color-adjust: exact; text-rendering: geometricPrecision; -webkit-font-smoothing: none; }
        * { box-sizing: border-box; }
      </style></head><body>${content.innerHTML}</body></html>
    `);
    printWindow.document.close();
    await new Promise((resolve) => setTimeout(resolve, 250));
    printWindow.print();
    printWindow.close();
  }

  async function handleDownload() {
    const content = receiptRef.current;
    if (!content || savingPdf) return;
    setActionError(null);
    setSavingPdf(true);
    try {
      const html2pdf = (await import('html2pdf.js')).default;
      await html2pdf()
        .set({
          margin: 0,
          filename: buildReceiptPdfFilename('Recibo_Desembolso', receipt.snapshot.client.name, receiptCode),
          image: { type: 'png' as const, quality: 1 },
          html2canvas: { scale: 4, useCORS: true, backgroundColor: '#ffffff' },
          jsPDF: { unit: 'mm', format: [76, 210] as [number, number], orientation: 'portrait' as const },
        })
        .from(content)
        .save();
    } catch {
      setActionError('No se pudo generar el PDF del recibo. Inténtalo de nuevo.');
    } finally {
      setSavingPdf(false);
    }
  }

  return (
    <div
      aria-labelledby="loan-receipt-title"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/50 px-4 py-5 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-[540px] flex-col overflow-hidden rounded-[20px] border border-border-soft bg-card text-text-primary shadow-modal dark:ring-1 dark:ring-white/10"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-soft bg-card px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
              <ReceiptText className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                className="text-[17px] font-extrabold tracking-tight text-text-primary"
                id="loan-receipt-title"
              >
                Recibo de desembolso
              </h2>
              <p className="mt-0.5 truncate text-xs font-medium text-text-muted tabular-nums">
                Recibo #{receiptCode} · Préstamo #{loanCode} · {receipt.snapshot.client.name}
              </p>
            </div>
          </div>
          <button
            aria-label="Cerrar recibo"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
            onClick={onClose}
            type="button"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border-soft bg-card px-5 py-3">
          <span className="text-xs font-bold text-text-secondary">Salida</span>
          <div
            aria-label="Formato de salida"
            className="inline-flex rounded-full bg-surface-subtle p-1"
            role="group"
          >
            {([
              ['two-part', 'Autocopiante'],
              ['company', 'Solo original'],
              ['client', 'Solo copia'],
            ] as const).map(([value, label]) => (
              <button
                aria-pressed={mode === value}
                className={
                  mode === value
                    ? 'rounded-full bg-primary px-3.5 py-1.5 text-xs font-bold text-text-inverse shadow-xs transition'
                    : 'rounded-full px-3.5 py-1.5 text-xs font-medium text-text-secondary transition hover:text-text-primary'
                }
                key={value}
                onClick={() => setMode(value)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="modal-scroll min-h-0 flex-1 overflow-y-auto bg-surface-subtle/80 px-5 py-6 dark:bg-page/70">
          <div className="mx-auto w-fit rounded-2xl bg-white p-2.5 shadow-card ring-1 ring-border-soft/80">
            <div className="bg-white" ref={receiptRef}>
              <ReceiptContent
                installmentAmount={installmentAmount}
                interestType={interestType}
                mode={mode}
                receipt={receipt}
              />
            </div>
          </div>
        </div>

        {actionError && (
          <div
            className="shrink-0 border-t border-border-soft bg-state-danger-bg px-5 py-2.5 text-xs font-medium text-state-danger"
            role="alert"
          >
            {actionError}
          </div>
        )}

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border-soft bg-card px-5 py-3.5">
          <div className="hidden min-w-0 items-center gap-1.5 text-xs font-medium text-text-muted tabular-nums sm:flex">
            <strong className="font-bold text-text-primary">
              {formatReceiptAmount(receipt.snapshot.loan.principal)}
            </strong>
            {hasInstallment && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {isIndefinite ? 'Cuota (interés)' : 'Cuota'}{' '}
                  <strong className="font-bold text-text-primary">
                    {formatReceiptAmount(resolvedInstallmentAmount)}
                  </strong>
                </span>
              </>
            )}
          </div>
          <div className="ml-auto flex items-center gap-2.5">
            <button
              className="inline-flex h-10 items-center gap-2 rounded-full bg-primary-soft px-4 text-xs font-bold text-primary transition hover:bg-primary/15 disabled:opacity-50"
              disabled={savingPdf}
              onClick={handleDownload}
              type="button"
            >
              <Download className="size-4" aria-hidden="true" />
              {savingPdf ? 'Guardando…' : 'Guardar PDF'}
            </button>
            <button
              className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
              onClick={handlePrint}
              type="button"
            >
              <Printer className="size-4" aria-hidden="true" />
              Imprimir
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
