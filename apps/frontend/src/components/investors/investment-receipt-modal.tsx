'use client';

import { useEffect, useRef, useState, type CSSProperties, type Ref } from 'react';
import { CheckCircle2, Download, MessageCircle, Printer, X } from 'lucide-react';
import type { InvestorInvestmentSummary, InvestorItem } from '@inversiones/shared';
import { amountToSpanishWords } from '@/components/loans/loan-disbursement-receipt.helpers';
import { getSettings, type SystemSettings } from '@/lib/api/settings';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import { formatInvestmentCode, formatInvestorCode } from '@/lib/codes';
import { formatDop } from '@/lib/currency';
import { printHtmlDocument } from '@/lib/print-document';
import { useReceiptModalShortcuts } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import {
  buildInvestmentReceiptWhatsAppUrl,
  formatReceiptCedula,
  formatReceiptDate,
  formatReceiptTerm,
} from './investment-receipt.helpers';

type CopyMode = 'two-part' | 'company' | 'investor';
type PaperMode = 'certificate' | 'thermal';

const COPY_OPTIONS = [
  ['two-part', 'Autocopiante'],
  ['company', 'Solo original'],
  ['investor', 'Solo copia'],
] as const;

const PAPER_OPTIONS = [
  ['certificate', 'Certificado'],
  ['thermal', 'Ticket 76mm'],
] as const;

const COPY_LABELS: Record<CopyMode, string> = {
  'two-part': 'ORIGINAL BLANCO · COPIA AMARILLA',
  company: 'ORIGINAL · EMPRESA',
  investor: 'COPIA · INVERSIONISTA',
};

interface ReceiptData {
  companyName: string;
  companyTaxId: string | null;
  companyPhone: string | null;
  companyAddress: string | null;
  investmentCode: string;
  investorName: string;
  investorCode: string;
  cedula: string;
  issuedOn: string;
  startOn: string;
  rate: number;
  capitalFormatted: string;
  capitalWords: string;
  monthlyReturnFormatted: string;
  term: string;
}

function DetailField({ label, value, tabular }: { label: string; value: string; tabular?: boolean }) {
  return (
    <div>
      <p
        style={{
          margin: 0,
          color: '#000000',
          fontSize: '11.5px',
          fontWeight: 400,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
        }}
      >
        {label}
      </p>
      <p
        style={{
          margin: '3px 0 0',
          color: '#000000',
          fontSize: '12.5px',
          fontWeight: label === 'Inversionista' ? 700 : 400,
          lineHeight: 1.45,
          wordBreak: 'break-word',
          fontVariantNumeric: tabular ? 'tabular-nums' : undefined,
        }}
      >
        {value}
      </p>
    </div>
  );
}

function SignatureLine({ label, thermal }: { label: string; thermal?: boolean }) {
  return (
    <div style={{ paddingTop: thermal ? '7mm' : '42px' }}>
      <div style={{ borderTop: '1.5px solid #000000' }} />
      <p
        style={{
          margin: thermal ? '1mm 0 0' : '6px 0 0',
          textAlign: 'center',
          color: '#000000',
          fontSize: '11.5px',
          fontWeight: 400,
          letterSpacing: '0.05em',
          textTransform: 'uppercase',
        }}
      >
        {label}
      </p>
    </div>
  );
}

function CertificateReceipt({
  data,
  copyLabel,
  rootRef,
}: {
  data: ReceiptData;
  copyLabel: string;
  rootRef: Ref<HTMLDivElement>;
}) {
  return (
    <div
      data-receipt-paper="certificate"
      ref={rootRef}
      style={{
        width: '100%',
        maxWidth: '560px',
        margin: '0 auto',
        background: '#ffffff',
        color: '#000000',
        borderTop: '4px solid #000000',
        borderRadius: '16px',
        fontFamily: "'Arial', Helvetica, sans-serif",
        fontSize: '13px',
        fontWeight: 400,
        fontVariantNumeric: 'tabular-nums',
        textRendering: 'geometricPrecision',
        WebkitFontSmoothing: 'none',
        overflowWrap: 'anywhere',
        padding: '24px 26px 22px',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '16px',
          paddingBottom: '16px',
          borderBottom: '1px solid #000000',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              background: '#ffffff',
              color: '#000000',
              fontSize: '12.5px',
              fontWeight: 800,
              letterSpacing: '0.02em',
            }}
          >
            IW
          </div>
          <div style={{ minWidth: 0 }}>
            <p
              style={{
                margin: 0,
                color: '#000000',
                fontSize: '12.5px',
                fontWeight: 800,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}
            >
              {data.companyName}
            </p>
            {data.companyTaxId && (
              <p
                style={{
                  margin: '2px 0 0',
                  color: '#000000',
                  fontSize: '11.5px',
                  fontWeight: 400,
                  lineHeight: 1.4,
                }}
              >
                RNC: {data.companyTaxId}
              </p>
            )}
            {data.companyPhone && (
              <p
                style={{ margin: 0, color: '#000000', fontSize: '11.5px', fontWeight: 400, lineHeight: 1.4 }}
              >
                Tel: {data.companyPhone}
              </p>
            )}
            {data.companyAddress && (
              <p
                style={{ margin: 0, color: '#000000', fontSize: '11.5px', fontWeight: 400, lineHeight: 1.4 }}
              >
                {data.companyAddress}
              </p>
            )}
          </div>
        </div>

        <div style={{ textAlign: 'right', flexShrink: 0, maxWidth: '45%' }}>
          <p
            style={{
              margin: 0,
              color: '#000000',
              fontSize: '11.5px',
              fontWeight: 800,
              letterSpacing: '0.1em',
            }}
          >
            RECIBO DE INVERSIÓN
          </p>
          <p style={{ margin: '2px 0 0', color: '#000000', fontSize: '13px', fontWeight: 400 }}>
            No. {data.investmentCode}
          </p>
          <span
            style={{
              display: 'inline-block',
              marginTop: '6px',
              borderRadius: '999px',
              background: '#ffffff',
              color: '#000000',
              padding: '2px 8px',
              fontSize: '11.5px',
              fontWeight: 400,
              letterSpacing: '0.04em',
            }}
          >
            {copyLabel}
          </span>
        </div>
      </div>

      <div
        style={{
          marginTop: '16px',
          background: '#ffffff',
          border: '1px solid #000000',
          borderRadius: '12px',
          padding: '14px 16px',
        }}
      >
        <p
          style={{
            margin: 0,
            color: '#000000',
            fontSize: '11.5px',
            fontWeight: 400,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
          }}
        >
          Capital recibido
        </p>
        <p
          style={{
            margin: '4px 0 0',
            color: '#000000',
            fontSize: '25px',
            fontWeight: 800,
            letterSpacing: '-0.01em',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {data.capitalFormatted}
        </p>
        <p
          style={{
            margin: '4px 0 0',
            color: '#000000',
            fontSize: '11.5px',
            fontWeight: 400,
            letterSpacing: '0.03em',
            textTransform: 'uppercase',
            lineHeight: 1.4,
          }}
        >
          {data.capitalWords}
        </p>
      </div>

      <div
        style={{
          marginTop: '16px',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '12px 24px',
        }}
      >
        <DetailField label="Fecha de emisión" value={data.issuedOn} tabular />
        <DetailField label="Inversionista" value={data.investorName} />
        <DetailField label="Código cliente" value={`#${data.investorCode}`} tabular />
        <DetailField label="Cédula" value={data.cedula} tabular />
        <DetailField label="Tasa mensual" value={`${data.rate}%`} tabular />
        <DetailField label="Retorno mensual" value={data.monthlyReturnFormatted} tabular />
        <DetailField label="Fecha de inicio" value={data.startOn} tabular />
        <DetailField label="Plazo" value={data.term} />
      </div>

      <p
        style={{
          margin: '18px 0 0',
          paddingTop: '14px',
          borderTop: '1px solid #000000',
          color: '#000000',
          fontSize: '11.5px',
          fontWeight: 400,
          lineHeight: 1.65,
        }}
      >
        Se certifica que {data.companyName} recibió de {data.investorName} la suma indicada como capital
        de inversión, bajo las condiciones descritas en este recibo.
      </p>

      <div
        style={{
          marginTop: '26px',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '32px',
        }}
      >
        <SignatureLine label="Firma del inversionista" />
        <SignatureLine label="Firma del representante" />
      </div>
    </div>
  );
}

function ThermalRow({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        gap: '4mm',
        padding: '0.6mm 0',
      }}
    >
      <span style={{ flexShrink: 0, color: '#000000', fontSize: '13px', fontWeight: 400 }}>
        {label}
      </span>
      <span
        style={{
          color: '#000000',
          fontSize: '13px',
          fontWeight: label === 'Inversionista' ? 700 : 400,
          textAlign: 'right',
          minWidth: 0,
          wordBreak: 'break-word',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value}
      </span>
    </div>
  );
}

function ThermalReceipt({
  data,
  copyLabel,
  rootRef,
}: {
  data: ReceiptData;
  copyLabel: string;
  rootRef: Ref<HTMLDivElement>;
}) {
  const metaStyle: CSSProperties = {
    margin: '0.5mm 0 0',
    color: '#000000',
    fontSize: '11.5px',
    fontWeight: 400,
    lineHeight: 1.35,
  };

  return (
    <div
      data-receipt-paper="thermal"
      ref={rootRef}
      style={{
        width: '72mm',
        maxWidth: '72mm',
        margin: '0 auto',
        background: '#ffffff',
        color: '#000000',
        fontFamily: "'Arial', Helvetica, sans-serif",
        padding: '3mm 2.5mm',
        boxSizing: 'border-box',
        fontSize: '13px',
        fontWeight: 400,
        fontVariantNumeric: 'tabular-nums',
        lineHeight: 1.5,
        textRendering: 'geometricPrecision',
        WebkitFontSmoothing: 'none',
        overflowWrap: 'anywhere',
      }}
    >
      <div style={{ textAlign: 'center', paddingBottom: '3mm', borderBottom: '1.5px dashed #000000' }}>
        <p style={{ margin: 0, fontSize: '14px', fontWeight: 800, letterSpacing: '0.03em' }}>
          {data.companyName.toUpperCase()}
        </p>
        {data.companyTaxId && <p style={metaStyle}>RNC: {data.companyTaxId}</p>}
        {data.companyPhone && <p style={metaStyle}>Tel: {data.companyPhone}</p>}
        {data.companyAddress && <p style={metaStyle}>{data.companyAddress}</p>}
      </div>

      <div style={{ textAlign: 'center', padding: '3mm 0', borderBottom: '1.5px dashed #000000' }}>
        <p style={{ margin: 0, fontSize: '14px', fontWeight: 800, letterSpacing: '0.05em' }}>
          RECIBO DE INVERSIÓN
        </p>
        <p style={{ margin: '1mm 0 0', fontSize: '11.5px', fontWeight: 400 }}>
          No. {data.investmentCode}
        </p>
        <p style={{ margin: '1mm 0 0', fontSize: '11.5px', fontWeight: 400, letterSpacing: '0.03em' }}>
          {copyLabel}
        </p>
      </div>

      <div style={{ padding: '2mm 0', borderBottom: '1.5px dashed #000000' }}>
        <ThermalRow label="Fecha" value={data.issuedOn} />
        <ThermalRow label="Inversionista" value={data.investorName} />
        <ThermalRow label="Código cliente" value={`#${data.investorCode}`} />
        <ThermalRow label="Cédula" value={data.cedula} />
        <ThermalRow label="Tasa mensual" value={`${data.rate}%`} />
        <ThermalRow label="Retorno mensual" value={data.monthlyReturnFormatted} />
        <ThermalRow label="Fecha de inicio" value={data.startOn} />
        <ThermalRow label="Plazo" value={data.term} />
      </div>

      <div
        style={{
          margin: '2.5mm 0',
          border: '1.5px solid #000000',
          padding: '2mm 3mm',
          textAlign: 'center',
        }}
      >
        <p
          style={{
            margin: 0,
            fontSize: '11.5px',
            fontWeight: 400,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
          }}
        >
          Capital recibido
        </p>
        <p
          style={{
            margin: '1mm 0 0',
            fontSize: '20px',
            fontWeight: 800,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {data.capitalFormatted}
        </p>
        <p
          style={{
            margin: '1mm 0 0',
            fontSize: '11.5px',
            fontWeight: 400,
            letterSpacing: '0.02em',
            textTransform: 'uppercase',
            lineHeight: 1.35,
          }}
        >
          {data.capitalWords}
        </p>
      </div>

      <p
        style={{ margin: '2.5mm 0', fontSize: '11.5px', fontWeight: 400, lineHeight: 1.5, textAlign: 'center' }}
      >
        Se certifica la recepción del capital indicado para esta inversión.
      </p>

      <div style={{ display: 'grid', gap: '6mm', marginTop: '4mm' }}>
        <SignatureLine label="Firma del inversionista" thermal />
        <SignatureLine label="Firma del representante" thermal />
      </div>
    </div>
  );
}

export function InvestmentReceiptModal({
  investment,
  investor,
  onClose,
}: {
  investment: InvestorInvestmentSummary;
  investor: InvestorItem;
  onClose: () => void;
}) {
  const receiptRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<CopyMode>('two-part');
  const [paper, setPaper] = useState<PaperMode>('certificate');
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

  const investmentCode = formatInvestmentCode(investment.code);
  const investorCode = formatInvestorCode(investor.code);
  const capitalFormatted = formatDop(investment.capital, { space: true, decimals: 2 });
  const monthlyReturnFormatted = formatDop(investment.monthlyPayment, { space: true, decimals: 2 });
  const startOn = formatReceiptDate(investment.startDate, { dateOnly: true });
  const term = formatReceiptTerm(investment.term);
  const rate = Number(investment.rate);

  const receiptData: ReceiptData = {
    companyName: company?.companyName ?? 'Inversiones Willians Marte',
    companyTaxId: company?.companyTaxId ?? null,
    companyPhone: company?.companyPhone ?? null,
    companyAddress: company?.companyAddress ?? null,
    investmentCode,
    investorName: investor.name,
    investorCode,
    cedula: formatReceiptCedula(investor.cedula),
    issuedOn: formatReceiptDate(investment.createdAt),
    startOn,
    rate,
    capitalFormatted,
    capitalWords: amountToSpanishWords(Number(investment.capital)).toUpperCase(),
    monthlyReturnFormatted,
    term,
  };

  const copyLabel = COPY_LABELS[mode];

  const investmentWhatsAppUrl = buildInvestmentReceiptWhatsAppUrl({
    phone: investor.phone ?? investor.phone2 ?? null,
    investorName: investor.name,
    investmentCode: `#${investmentCode}`,
    capitalFormatted,
    rate,
    monthlyReturnFormatted,
    startDateLabel: startOn,
    termLabel: term,
  });

  const whatsAppUrl = investmentWhatsAppUrl
    ? `${investmentWhatsAppUrl}${encodeURIComponent(`\nInversionista #${investorCode}`)}`
    : null;

  function handlePrint() {
    const content = receiptRef.current;
    if (!content) return;
    setPrintError(null);

    const isThermal = paper === 'thermal';
    const pageRule = isThermal
      ? '@page { size: 76mm auto; margin: 0; }'
      : '@page { size: letter portrait; margin: 14mm; }';
    const bodyRule = isThermal
      ? 'width: 76mm; margin: 0 auto; padding: 0;'
      : 'width: 100%; margin: 0; padding: 0;';
    const title = `Inversión #${investmentCode} · Inversionista #${investorCode}`;
    const html = `
      <html><head><title>Inversión #${investmentCode} · Inversionista #${investorCode}</title>
      <style>
        ${pageRule}
        html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        html, body { margin: 0; padding: 0; color: #000000; text-rendering: geometricPrecision; -webkit-font-smoothing: none; }
        body { ${bodyRule} background: #ffffff; }
        * { box-sizing: border-box; }
        [data-receipt-paper="certificate"] {
          width: 100% !important;
          max-width: none !important;
          border-radius: 0 !important;
          box-shadow: none !important;
        }
      </style></head><body>${content.outerHTML}</body></html>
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
    const isThermal = paper === 'thermal';
    const previousMaxWidth = content.style.maxWidth;
    if (!isThermal) content.style.maxWidth = 'none';

    try {
      await html2pdf()
        .set({
          margin: isThermal ? 0 : [10, 10, 10, 10],
          filename: `Recibo_Inversion_${investmentCode}_${investorCode}.pdf`,
          image: { type: 'png' as const, quality: 1 },
          html2canvas: { scale: 4, useCORS: true, backgroundColor: '#ffffff' },
          jsPDF: {
            unit: 'mm',
            format: isThermal ? ([76, 210] as [number, number]) : 'letter',
            orientation: 'portrait' as const,
          },
        })
        .from(content)
        .save();
    } finally {
      content.style.maxWidth = previousMaxWidth;
    }
  }

  return (
    <div
      aria-labelledby="investment-receipt-title"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 px-4 py-6 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
    >
      <div
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-[740px] flex-col overflow-hidden rounded-[20px] bg-card shadow-modal dark:ring-1 dark:ring-white/10"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center justify-between gap-4 border-b border-border-soft bg-card px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-state-success">
              <CheckCircle2 className="size-5" />
            </span>
            <div>
              <h2
                className="text-lg font-bold tracking-tight text-text-primary"
                id="investment-receipt-title"
              >
                Recibo de inversión
              </h2>
              <p className="mt-0.5 text-xs font-medium text-text-muted">
                Inversión #{investmentCode} · {investor.name}
              </p>
            </div>
          </div>
          <button
            aria-label="Cerrar recibo"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
            onClick={onClose}
            type="button"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft bg-surface-subtle/40 px-6 py-3">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-text-muted">
              Copia
            </span>
            <div className="flex rounded-full bg-surface-subtle p-1">
              {COPY_OPTIONS.map(([value, label]) => (
                <button
                  aria-pressed={mode === value}
                  className={`h-8 rounded-full px-3 text-xs font-semibold transition ${
                    mode === value
                      ? 'bg-card text-text-primary shadow-soft'
                      : 'text-text-muted hover:text-text-primary'
                  }`}
                  key={value}
                  onClick={() => setMode(value)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-text-muted">
              Papel
            </span>
            <div className="flex rounded-full bg-surface-subtle p-1">
              {PAPER_OPTIONS.map(([value, label]) => (
                <button
                  aria-pressed={paper === value}
                  className={`h-8 rounded-full px-3 text-xs font-semibold transition ${
                    paper === value
                      ? 'bg-card text-text-primary shadow-soft'
                      : 'text-text-muted hover:text-text-primary'
                  }`}
                  key={value}
                  onClick={() => setPaper(value)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {mode === 'two-part' && (
            <p className="basis-full text-[11px] font-medium text-text-muted">
              Impresión en una sola pasada sobre papel autocopiante de dos capas.
            </p>
          )}
        </div>

        <div className="flex-1 overflow-auto bg-surface-subtle px-4 py-5">
          <div className="mx-auto flex w-full justify-center">
            {paper === 'certificate' ? (
              <CertificateReceipt data={receiptData} copyLabel={copyLabel} rootRef={receiptRef} />
            ) : (
              <ThermalReceipt data={receiptData} copyLabel={copyLabel} rootRef={receiptRef} />
            )}
          </div>
        </div>

        {printError && (
          <p role="alert" className="border-t border-border-soft bg-state-danger-bg px-6 py-2.5 text-xs font-medium text-state-danger">
            {printError}
          </p>
        )}

        <footer className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border-soft bg-card px-6 py-4">
          <button
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border-soft bg-card px-4 text-sm font-semibold text-text-secondary transition hover:bg-surface-subtle"
            onClick={onClose}
            type="button"
          >
            Cerrar
            <ShortcutBadge keys={['Esc']} tone="subtle" />
          </button>
          {whatsAppUrl && (
            <a
              className="inline-flex h-10 items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
              href={whatsAppUrl}
              rel="noreferrer"
              target="_blank"
            >
              <MessageCircle className="size-4" />
              WhatsApp
            </a>
          )}
          <button
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border-soft bg-card px-4 text-sm font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
            onClick={handleDownload}
            type="button"
          >
            <Download className="size-4" />
            Guardar PDF
            <ShortcutBadge keys={['D']} tone="subtle" />
          </button>
          <button
            className="inline-flex h-10 items-center gap-2 rounded-full bg-action-primary px-5 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover"
            onClick={handlePrint}
            type="button"
          >
            <Printer className="size-4" />
            Imprimir
            <ShortcutBadge keys={['P']} tone="onPrimary" />
          </button>
        </footer>
      </div>
    </div>
  );
}
