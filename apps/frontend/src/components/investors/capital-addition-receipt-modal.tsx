'use client';

import { useEffect, useRef, useState } from 'react';
import { X, Printer, Download } from 'lucide-react';
import { getSettings, type SystemSettings } from '@/lib/api/settings';
import { fetchClientCache } from '@/lib/client-cache';
import { formatInvestmentCode, formatInvestorCode } from '@/lib/codes';
import { formatDop } from '@/lib/currency';
import { printHtmlDocument } from '@/lib/print-document';
import { useReceiptModalShortcuts } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import type {
  InvestorInvestmentDetail,
  InvestorItem,
  InvestorInvestmentMovementItem,
} from '@inversiones/shared';

const fmt = (n: number | string) => formatDop(n);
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

interface CapitalAdditionReceiptModalProps {
  movement: InvestorInvestmentMovementItem;
  investor: InvestorItem;
  investment: InvestorInvestmentDetail;
  previousCapital: number;
  previousMonthlyPayment: number;
  resultingCapital?: number;
  resultingMonthlyPayment?: number;
  onClose: () => void;
}

export function CapitalAdditionReceiptModal({
  movement,
  investor,
  investment,
  previousCapital,
  previousMonthlyPayment,
  resultingCapital,
  resultingMonthlyPayment,
  onClose,
}: CapitalAdditionReceiptModalProps) {
  const [company, setCompany] = useState<SystemSettings | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetchClientCache('settings', getSettings, 300_000).then((settings) => { if (active) setCompany(settings); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const investmentCode = formatInvestmentCode(investment.code);
  const investorCode = formatInvestorCode(investor.code);
  const receiptRef = useRef<HTMLDivElement>(null);

  const isWithdrawal = movement.type === 'CAPITAL_WITHDRAWAL';
  const movementAmount = Number(movement.amount);
  const newCapital = resultingCapital ?? Number(investment.capital);
  const newMonthlyPayment = resultingMonthlyPayment ?? Number(investment.monthlyPayment);
  const monthlyDiff = newMonthlyPayment - previousMonthlyPayment;
  const closedByWithdrawal = isWithdrawal && newCapital <= 0;

  const receiptTitle = isWithdrawal
    ? 'Comprobante de devolución de capital'
    : 'Comprobante de adición';
  const printTitle = isWithdrawal
    ? 'Comprobante de Devolución de Capital'
    : 'Comprobante de Adición de Capital';
  const receiptFilename = [
    isWithdrawal ? 'Devolucion_Capital' : 'Adicion_Capital',
    safeFilename(investor.name),
    investmentCode,
    investorCode,
    fmtDate(movement.movementDate),
  ]
    .filter(Boolean)
    .join('_');

  function handlePrint() {
    const content = receiptRef.current;
    if (!content) return;
    setPrintError(null);
    const title = `${printTitle} · Inversión #${investmentCode}`;
    const html = `
      <html>
      <head>
        <title>${printTitle} · Inversión #${investmentCode}</title>
        <style>
          @page { margin: 0; size: 80mm auto; }
          * { box-sizing: border-box; }
          html, body {
            margin: 0;
            padding: 0;
            width: 80mm;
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
        format: [80, 200] as [number, number],
        orientation: 'portrait' as const,
      },
    };

    const worker = html2pdf().set(opt).from(content);
    await worker.save();
  }

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 px-4 py-6 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
    >
      <div
        className="flex w-full max-w-[560px] flex-col overflow-hidden rounded-[1.5rem] border border-border-soft bg-card shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 bg-surface-muted px-6 py-5">
          <div>
            <h2 className="text-xl font-bold text-text-primary">{receiptTitle}</h2>
            <p className="mt-1 text-sm font-medium text-text-muted">
              {investor.name} — Inversión #{investmentCode}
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

        <div className="overflow-auto px-6 py-5">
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
              borderRadius: '10px',
            }}
          >
            <div
              style={{
                borderBottom: '1.5px dashed #000000',
                paddingBottom: '8px',
                marginBottom: '8px',
              }}
            >
              <strong style={{ fontSize: '14px', fontWeight: 800 }}>{company?.companyName || 'Inversiones Willians Marte'}</strong>
              {company?.companyTaxId && <><br />RNC: {company.companyTaxId}</>}
              {company?.companyPhone && <><br />Tel: {company.companyPhone}</>}
              {company?.companyAddress && <><br />{company.companyAddress}</>}
            </div>

            <div style={{ fontSize: '14px', marginBottom: '8px' }}>
              <strong style={{ fontWeight: 700 }}>
                {isWithdrawal ? 'COMPROBANTE DE DEVOLUCIÓN' : 'COMPROBANTE DE ADICIÓN'}
              </strong>
              <br />
              <span style={{ fontSize: '11.5px', fontWeight: 400 }}>
                {isWithdrawal ? 'Devolución de capital' : 'Aporte de capital'}
              </span>
            </div>

            <div
              style={{
                borderBottom: '1.5px dashed #000000',
                paddingBottom: '8px',
                marginBottom: '8px',
                textAlign: 'left',
              }}
            >
              <span>Inversionista:</span> <strong style={{ fontWeight: 700 }}>{investor.name}</strong>
              <br />
              <span>Código:</span> #{investorCode}
              <br />
              {investment.code && (
                <>
                  <span>Inversión:</span> #{investmentCode}
                  <br />
                </>
              )}
              <span>Fecha:</span> {fmtDate(movement.movementDate)}
              <br />
              {movement.notes && (
                <>
                  <span>Notas:</span> {movement.notes}
                  <br />
                </>
              )}
            </div>

            <div
              style={{
                borderBottom: '1.5px dashed #000000',
                paddingBottom: '8px',
                marginBottom: '8px',
                textAlign: 'left',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <tbody>
                  <tr>
                    <td className="label" style={{ fontWeight: 400 }}>
                      Capital anterior:
                    </td>
                    <td className="value" style={{ textAlign: 'right' }}>
                      {fmt(previousCapital)}
                    </td>
                  </tr>
                  <tr>
                    <td className="label" style={{ fontWeight: 400 }}>
                      {isWithdrawal ? 'Capital retirado:' : 'Capital añadido:'}
                    </td>
                    <td
                      className="value"
                      style={{
                        color: '#000000',
                        textAlign: 'right',
                        fontWeight: 400,
                      }}
                    >
                      {isWithdrawal ? `−${fmt(movementAmount)}` : `+${fmt(movementAmount)}`}
                    </td>
                  </tr>
                  <tr>
                    <td className="label" style={{ fontWeight: 400 }}>
                      Nuevo capital:
                    </td>
                    <td className="value" style={{ textAlign: 'right', fontWeight: 700 }}>
                      {fmt(newCapital)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div
              style={{
                borderBottom: '1.5px dashed #000000',
                paddingBottom: '8px',
                marginBottom: '8px',
                textAlign: 'left',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <tbody>
                  <tr>
                    <td className="label" style={{ fontWeight: 400 }}>
                      Retorno mensual anterior:
                    </td>
                    <td className="value" style={{ textAlign: 'right' }}>
                      {fmt(previousMonthlyPayment)}
                    </td>
                  </tr>
                  <tr>
                    <td className="label" style={{ fontWeight: 400 }}>
                      Nuevo retorno mensual:
                    </td>
                    <td
                      className="value"
                      style={{
                        color: '#000000',
                        textAlign: 'right',
                        fontWeight: 700,
                      }}
                    >
                      {fmt(newMonthlyPayment)}
                    </td>
                  </tr>
                  <tr>
                    <td className="label" style={{ fontWeight: 400 }}>
                      {isWithdrawal ? 'Ajuste mensual:' : 'Incremento mensual:'}
                    </td>
                    <td
                      className="value"
                      style={{
                        color: '#000000',
                        textAlign: 'right',
                        fontWeight: 400,
                      }}
                    >
                      {monthlyDiff < 0 ? `−${fmt(Math.abs(monthlyDiff))}` : fmt(monthlyDiff)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div
              style={{
                borderBottom: '1.5px dashed #000000',
                paddingBottom: '8px',
                marginBottom: '8px',
              }}
            >
              <span>Firma del inversionista</span>
              <br />
              <div
                style={{
                  border: '1.5px dashed #000000',
                  borderRadius: '4px',
                  height: '60px',
                  margin: '8px auto',
                  maxWidth: '200px',
                }}
              />
            </div>

            <div style={{ fontSize: '11.5px', fontWeight: 400, color: '#000000' }}>
              Generado el {fmtDate(movement.createdAt)}
              <br />
              Gracias por su confianza
            </div>
          </div>
        </div>

        <div className="space-y-3 border-t border-border-soft px-6 py-4">
          <div
            className={`rounded-control-comfortable border p-4 ${
              isWithdrawal
                ? 'border-state-warning/25 bg-state-warning-bg/70'
                : 'border-border-soft bg-primary-soft'
            }`}
          >
            <p
              className={`text-sm font-semibold ${
                isWithdrawal ? 'text-state-warning' : 'text-primary-accent'
              }`}
            >
              {closedByWithdrawal
                ? 'Inversión cerrada por retiro total del capital.'
                : `Nuevo retorno mensual calculado: ${fmt(newMonthlyPayment)}`}
            </p>
            <p className="mt-1 text-xs text-text-secondary">
              {closedByWithdrawal
                ? 'El saldo de capital quedó en RD$ 0.00 y el movimiento quedó registrado en Caja como devolución de capital.'
                : `Basado en el nuevo capital de ${fmt(newCapital)} a una tasa de ${Number(investment.rate)}% mensual.`}
              {!closedByWithdrawal && investment.nextDueDate && (
                <> Próximo vencimiento: {fmtDate(investment.nextDueDate)}.</>
              )}
            </p>
          </div>
          {printError && (
            <p role="alert" className="rounded-xl bg-state-danger-bg px-4 py-2.5 text-xs font-medium text-state-danger">
              {printError}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <button
              className="inline-flex h-11 items-center gap-2 rounded-full border border-primary-border bg-card px-6 text-sm font-bold text-text-primary"
              onClick={handlePrint}
              type="button"
            >
              <Printer className="h-4 w-4" />
              Imprimir
              <ShortcutBadge keys={['P']} tone="subtle" />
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
          </div>
        </div>
      </div>
    </div>
  );
}
