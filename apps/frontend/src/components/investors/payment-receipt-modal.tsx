'use client';

import { useEffect, useRef, useState } from 'react';
import { X, Printer, Download, MessageCircle, CheckCircle2 } from 'lucide-react';
import { formatInvestorReceiptCode, formatInvestmentCode, formatInvestorCode } from '@/lib/codes';
import { formatDop } from '@/lib/currency';
import { formatPaymentPeriods } from './payment-period-label';
import { resolveInvestorReceiptCapital, resolveReceiptPendingSummary } from './payment-receipt.helpers';
import { getSettings, type SystemSettings } from '@/lib/api/settings';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import { printHtmlDocument } from '@/lib/print-document';
import { useReceiptModalShortcuts } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import type {
  InvestorInvestmentDetail,
  InvestorInvestmentSummary,
  InvestorItem,
  InvestorPaymentItem,
} from '@inversiones/shared';

const fmt = (n: number | string) => formatDop(n, { decimals: 2 });
const fmtDate = (s: string | Date) =>
  new Date(s).toLocaleDateString('es-DO', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

const safeFilename = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'inversionista';

interface PaymentReceiptModalProps {
  payment: InvestorPaymentItem;
  investor: InvestorItem;
  investment?: (InvestorInvestmentSummary & Partial<Pick<InvestorInvestmentDetail, 'payments'>>) | null;
  onClose: () => void;
  newlyCreated?: boolean;
}

function ReceiptDetail({
  emphasized = false,
  label,
  value,
}: {
  emphasized?: boolean;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-control-comfortable border border-border-soft bg-surface-subtle px-4 py-3">
      <p className="text-xs font-medium text-text-muted">{label}</p>
      <p
        className={`mt-1 break-words font-bold ${emphasized ? 'text-lg text-primary-accent' : 'text-sm text-text-primary'}`}
      >
        {value}
      </p>
    </div>
  );
}

export function PaymentReceiptModal({
  payment,
  investor,
  investment,
  onClose,
  newlyCreated = false,
}: PaymentReceiptModalProps) {
  const receiptRef = useRef<HTMLDivElement>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [company, setCompany] = useState<SystemSettings | null>(
    () => readClientCache<SystemSettings>('settings')?.data ?? null,
  );

  useEffect(() => {
    let active = true;
    const cached = readClientCache<SystemSettings>('settings');
    if (cached && !cached.stale) return;
    fetchClientCache('settings', getSettings, 300_000)
      .then((settings) => { if (active) setCompany(settings); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const receiptCode = formatInvestorReceiptCode(payment.receiptNumber);
  const investmentCode = formatInvestmentCode(investment?.code);
  const investorCode = formatInvestorCode(investor.code);
  const monthLabel = formatPaymentPeriods(payment);
  const capital = resolveInvestorReceiptCapital(investment, investor);
  const pendingSummary = resolveReceiptPendingSummary(investment, payment, newlyCreated);
  const receiptFilename = [
    'Recibo',
    receiptCode,
    investorCode,
    safeFilename(investor.name),
    investment?.code ? investmentCode : null,
    safeFilename(monthLabel),
    payment.periodYear,
  ]
    .filter(Boolean)
    .join('_');

  function handlePrint() {
    const content = receiptRef.current;
    if (!content) return;
    setPrintError(null);
    const title = `Recibo #${receiptCode} · Inversionista #${investorCode}${investment?.code ? ` · Inversión #${investmentCode}` : ''}`;
    const html = `
      <html>
      <head>
        <title>Recibo #${receiptCode} · Inversionista #${investorCode}${investment?.code ? ` · Inversión #${investmentCode}` : ''}</title>
        <style>
          @page { margin: 0; size: 76mm auto; }
          * { box-sizing: border-box; }
          html, body {
            margin: 0;
            padding: 0;
            width: 76mm;
            background: #ffffff;
            color: #000000;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
            text-rendering: geometricPrecision;
            -webkit-font-smoothing: none;
          }
          table { width: 100%; border-collapse: collapse; }
          td { padding: 2px 0; }
          .label { text-align: left; font-weight: 400; }
          .value { text-align: right; }
          hr { border: none; border-top: 1.5px dashed #000000; margin: 8px 0; }
          .signature-area { border: 1.5px dashed #000000; height: 60px; margin: 8px auto; max-width: 200px; }
        </style>
      </head>
      <body>${content.outerHTML}</body>
      </html>
    `;
    if (!printHtmlDocument(html, { title })) {
      setPrintError('No se pudo abrir el diálogo de impresión en este dispositivo.');
    }
  }

  useReceiptModalShortcuts({
    enabled: true,
    onPrint: handlePrint,
    onDownload: () => { void handleDownload(); },
    onClose,
  });

  async function handleDownload() {
    const content = receiptRef.current;
    if (!content) return;

    const html2pdf = (await import('html2pdf.js')).default;
    const opt = {
      margin: 0,
      filename: `${receiptFilename}.pdf`,
      image: { type: 'png' as const, quality: 1 },
      html2canvas: { scale: 4, useCORS: true, backgroundColor: '#ffffff' },
      jsPDF: {
        unit: 'mm',
        format: [76, 210] as [number, number],
        orientation: 'portrait' as const,
      },
    };

    const worker = html2pdf().set(opt).from(content);
    await worker.save();
  }

  function handleWhatsApp() {
    const lines = [
      `Recibo de pago #${receiptCode}`,
      `Inversionista: ${investor.name}`,
      investment?.code ? `Inversión #${investmentCode}` : `Inversionista #${investorCode}`,
      `Período: ${monthLabel}`,
      `Monto pagado: ${fmt(Number(payment.amount))}`,
      capital !== null ? `Capital invertido: ${fmt(capital)}` : null,
      ...(pendingSummary && pendingSummary.totalPendingAmount > 0
        ? [
            pendingSummary.periods.length > 0
              ? `Meses pendientes (${pendingSummary.pendingCount}): ${pendingSummary.periods.map((p) => `${p.label} (${fmt(p.balance)})`).join(', ')}`
              : null,
            `Total pendiente por cobrar: ${fmt(pendingSummary.totalPendingAmount)}`,
          ]
        : pendingSummary
          ? ['Estado: Al día (sin meses pendientes)']
          : []),
      `Fecha: ${fmtDate(payment.paymentDate)}`,
      `Método: ${payment.paymentMethod ?? 'No especificado'}`,
      payment.reference ? `Referencia: ${payment.reference}` : null,
      '',
      'Inversiones Willians Marte',
    ].filter(Boolean);

    window.open(
      `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`,
      '_blank',
      'noopener,noreferrer',
    );
  }

  return (
    <div
      aria-labelledby="investor-payment-receipt-title"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-foreground/60 px-3 py-4 backdrop-blur-[2px] sm:items-center sm:px-4 sm:py-6"
      onClick={onClose}
      role="dialog"
    >
      <div
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-[640px] flex-col overflow-y-auto rounded-[1.5rem] border border-border-soft bg-card shadow-modal sm:max-h-[calc(100dvh-3rem)]"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 bg-surface-muted px-6 py-5">
          <div>
            <h2 className="text-xl font-bold text-text-primary" id="investor-payment-receipt-title">
              Información del recibo
            </h2>
            <p className="mt-1 text-sm font-medium text-text-muted">
              Recibo #{receiptCode}{investment?.code ? ` · Inversión #${investmentCode}` : ''} — {investor.name}
            </p>
          </div>
          <button
            aria-label="Cerrar"
            className="rounded-full p-1.5 text-text-primary hover:bg-card"
            onClick={onClose}
            type="button"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <section
          className="border-b border-border-soft px-4 py-5 sm:px-6"
          aria-label="Datos del pago registrado"
        >
          {newlyCreated && (
            <div className="mb-4 flex items-center gap-2 text-primary-accent">
              <CheckCircle2 className="h-5 w-5" />
              <p className="font-bold">Pago registrado correctamente</p>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <ReceiptDetail label="Número de recibo" value={`#${receiptCode}`} />
            <ReceiptDetail label="Número de inversionista" value={`#${investorCode}`} />
            <ReceiptDetail label="Inversionista" value={investor.name} />
            <ReceiptDetail label="Inversión" value={`#${investment?.code ? investmentCode : investorCode}`} />
            <ReceiptDetail label="Período" value={monthLabel} />
            <ReceiptDetail label="Monto pagado" value={fmt(Number(payment.amount))} emphasized />
            {capital !== null && <ReceiptDetail label="Capital invertido" value={fmt(capital)} />}
            {pendingSummary !== null && pendingSummary.totalPendingAmount === 0 && (
              <ReceiptDetail label="Pendiente por cobrar" value="Al día" />
            )}
            <ReceiptDetail label="Fecha del pago" value={fmtDate(payment.paymentDate)} />
            <ReceiptDetail label="Método" value={payment.paymentMethod ?? 'No especificado'} />
          </div>
          {pendingSummary !== null && pendingSummary.totalPendingAmount > 0 && (
            <div className="mt-4 rounded-2xl border border-state-warning/25 bg-state-warning-bg/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-text-primary">Meses pendientes por cobrar</p>
                <span className="rounded-full bg-state-warning-bg px-3 py-1 text-sm font-bold tabular-nums text-state-warning">
                  {pendingSummary.pendingCount} {pendingSummary.pendingCount === 1 ? 'mes' : 'meses'} ·{' '}
                  {fmt(pendingSummary.totalPendingAmount)}
                </span>
              </div>
              {pendingSummary.periods.length > 0 && (
                <ul className="mt-3 space-y-2 text-sm text-text-primary">
                  {pendingSummary.periods.map((period) => (
                    <li key={period.key} className="flex items-start justify-between gap-3">
                      <span>{period.label}{period.isPartial ? ' (saldo)' : ''}</span>
                      <span className="shrink-0 font-semibold tabular-nums">{fmt(period.balance)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* The printable receipt stays off-screen and is only rendered in print/PDF output. */}
        <div aria-hidden="true" style={{ position: 'fixed', left: '-10000px', top: 0 }}>
          <div
            ref={receiptRef}
            style={{
              fontFamily: "'Arial', Helvetica, sans-serif",
              fontSize: '13px',
              fontWeight: 400,
              fontVariantNumeric: 'tabular-nums',
              lineHeight: '1.5',
              boxSizing: 'border-box',
              width: '72mm',
              margin: '0 auto',
              padding: '3mm 2.5mm',
              textAlign: 'center',
              color: '#000000',
              background: '#ffffff',
              textRendering: 'geometricPrecision',
              WebkitFontSmoothing: 'none',
              overflowWrap: 'anywhere',
            }}
          >
            <div
              style={{ borderBottom: '1.5px dashed #000000', paddingBottom: '8px', marginBottom: '8px' }}
            >
              <strong style={{ fontSize: '14px', fontWeight: 800 }}>
                {(company?.companyName ?? 'Inversiones Willians Marte').toUpperCase()}
              </strong>
              {company?.companyTaxId && (
                <>
                  <br />
                  RNC: {company.companyTaxId}
                </>
              )}
              {company?.companyPhone && (
                <>
                  <br />
                  Tel: {company.companyPhone}
                </>
              )}
              {company?.companyAddress && (
                <>
                  <br />
                  {company.companyAddress}
                </>
              )}
            </div>

            <div style={{ fontSize: '14px', margin: '8px 0' }}>
              <strong>RECIBO DE PAGO</strong>
              <br />
              <span style={{ fontSize: '11.5px', fontWeight: 400 }}>No. {receiptCode}</span>
            </div>

            <div
              style={{
                borderBottom: '1.5px dashed #000000',
                borderTop: '1.5px dashed #000000',
                padding: '8px 0',
                textAlign: 'left',
              }}
            >
              <strong>Fecha:</strong> {fmtDate(payment.paymentDate)}
              <br />
              <strong>Inversionista:</strong> <strong style={{ fontWeight: 700 }}>{investor.name}</strong>
              <br />
              {investment?.code && (
                <>
                  <strong>Inversión:</strong> #{investmentCode}
                  <br />
                </>
              )}
              <strong>Período:</strong> {monthLabel}
              <br />
              {capital !== null && (
                <>
                  <strong>Capital:</strong> {fmt(capital)}
                  <br />
                </>
              )}
              <strong>Método:</strong> {payment.paymentMethod ?? '—'}
            </div>

            <div style={{ borderBottom: '1.5px dashed #000000', padding: '10px 0' }}>
              <span style={{ fontSize: '11.5px', fontWeight: 400 }}>MONTO PAGADO</span>
              <br />
              <strong style={{ fontSize: '20px', fontWeight: 800 }}>{fmt(Number(payment.amount))}</strong>
            </div>

            {!!payment.allocations?.length && (
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  marginTop: '8px',
                  fontSize: '11.5px',
                  fontWeight: 400,
                }}
              >
                <tbody>
                  {payment.allocations.map((allocation) => (
                    <tr key={`${allocation.periodYear}-${allocation.periodMonth}`}>
                      <td style={{ textAlign: 'left', padding: '3px 0' }}>
                        {formatPaymentPeriods(allocation)}
                      </td>
                      <td style={{ textAlign: 'right', padding: '3px 0' }}>
                        {fmt(allocation.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {pendingSummary !== null && (
              pendingSummary.totalPendingAmount > 0 ? (
                <div style={{ borderTop: '1.5px dashed #000000', marginTop: '8px', paddingTop: '8px', textAlign: 'left' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 700, textAlign: 'center', marginBottom: '4px' }}>
                    MESES PENDIENTES POR COBRAR
                  </div>
                  {pendingSummary.periods.length > 0 && (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px', fontWeight: 400 }}>
                      <tbody>
                        {pendingSummary.periods.map((period) => (
                          <tr key={period.key}>
                            <td style={{ textAlign: 'left', padding: '2px 0' }}>
                              {period.label}{period.isPartial ? ' (saldo)' : ''}
                            </td>
                            <td style={{ textAlign: 'right', padding: '2px 0' }}>
                              {fmt(period.balance)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '4px', borderTop: '1.5px dashed #000000', fontSize: '12px' }}>
                    <tbody>
                      <tr>
                        <td style={{ textAlign: 'left', paddingTop: '4px', fontWeight: 400 }}>
                          Total pendiente ({pendingSummary.pendingCount} {pendingSummary.pendingCount === 1 ? 'mes' : 'meses'})
                        </td>
                        <td style={{ textAlign: 'right', paddingTop: '4px', fontWeight: 700 }}>
                          {fmt(pendingSummary.totalPendingAmount)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ borderTop: '1.5px dashed #000000', marginTop: '8px', paddingTop: '6px', fontSize: '11.5px', fontWeight: 400 }}>
                  <strong>Estado:</strong> Al día (sin meses pendientes)
                </div>
              )
            )}
            <p style={{ fontSize: '11.5px', fontWeight: 400, margin: '10px 0 24px' }}>
              Recibí conforme el pago indicado en este recibo.
            </p>

            <div
              style={{
                borderTop: '1.5px solid #000000',
                margin: '0 auto',
                paddingTop: '4px',
                width: '70%',
              }}
            >
              Firma del inversionista
            </div>
          </div>
        </div>

        {printError && (
          <p role="alert" className="border-t border-border-soft bg-state-danger-bg px-6 py-2.5 text-xs font-medium text-state-danger">
            {printError}
          </p>
        )}

        <footer className="flex flex-col-reverse gap-3 border-t border-border-soft px-4 py-4 sm:flex-row sm:flex-wrap sm:justify-end sm:px-6">
          <button
            className="inline-flex h-11 items-center gap-2 rounded-full border border-primary-border bg-card px-6 text-sm font-bold text-text-primary"
            onClick={handlePrint}
            type="button"
          >
            <Printer className="h-4 w-4" />
            <ShortcutBadge keys={['P']} tone="subtle" className="order-last" />
            Imprimir recibo
          </button>
          <button
            className="inline-flex h-11 items-center gap-2 rounded-full border border-primary-border bg-card px-6 text-sm font-bold text-state-success hover:bg-primary-soft"
            onClick={handleWhatsApp}
            type="button"
          >
            <MessageCircle className="h-4 w-4" />
            WhatsApp
          </button>
          <button
            className="inline-flex h-11 items-center gap-2 rounded-full bg-action-primary px-6 text-sm font-bold text-action-foreground hover:bg-action-primary-hover"
            onClick={handleDownload}
            type="button"
          >
            <Download className="h-4 w-4" />
            Guardar PDF
            <ShortcutBadge keys={['D']} tone="onPrimary" />
          </button>
          <button
            className="inline-flex h-11 items-center gap-2 rounded-full border border-primary-border bg-card px-6 text-sm font-bold text-text-primary"
            onClick={onClose}
            type="button"
          >
            Cerrar
            <ShortcutBadge keys={['Esc']} tone="subtle" />
          </button>
        </footer>
      </div>
    </div>
  );
}
