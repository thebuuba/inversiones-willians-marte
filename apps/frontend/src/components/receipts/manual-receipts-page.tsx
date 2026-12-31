'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Building2,
  ChevronDown,
  FileText,
  PanelTop,
  Printer,
  ReceiptText,
  RotateCcw,
  UserRound,
} from 'lucide-react';
import { amountToSpanishWords } from '@/components/loans/loan-disbursement-receipt.helpers';
import { getSettings, type SystemSettings } from '@/lib/api/settings';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import { printHtmlDocument } from '@/lib/print-document';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { cn } from '@/lib/utils';
import {
  buildReceiptPrintDocument,
  formatReceiptAmount,
  formatReceiptDate,
  parseReceiptAmount,
  type ManualReceiptData,
  type ReceiptTemplate,
} from './manual-receipt.helpers';

const DRAFT_KEY = 'iwm:manual-receipt-draft';

function officeDate() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
}

function createEmptyReceipt(): ManualReceiptData {
  const date = officeDate();
  return {
    receiptNumber: `MAN-${date.replaceAll('-', '')}-001`,
    issueDate: date,
    recipientName: '',
    recipientId: '',
    amount: '',
    concept: '',
    paymentMethod: 'Efectivo',
    reference: '',
    notes: '',
    issuedBy: '',
    companyName: 'Inversiones Willians Marte',
    companyTaxId: '',
    companyPhone: '',
    companyAddress: '',
  };
}

const templates: Array<{
  value: ReceiptTemplate;
  label: string;
  dimension: string;
  icon: typeof ReceiptText;
}> = [
  { value: 'pos', label: 'POS 80 mm', dimension: '80 mm · Térmico', icon: ReceiptText },
  { value: 'vertical', label: 'Vertical', dimension: '8.5 × 11 · Vertical', icon: FileText },
  { value: 'horizontal', label: 'Horizontal', dimension: '11 × 8.5 · Horizontal', icon: PanelTop },
];

const fieldClass = cn(polymetInputClass, 'mt-1.5 tabular-nums');
const labelClass = 'block min-w-0 text-[13px] font-semibold text-text-secondary';
const studioCardClass = 'rounded-panel bg-card p-5 shadow-card border border-border-soft/70 dark:ring-1 dark:ring-white/5';

function ReceiptPreview({
  data,
  template,
  amountWords,
}: {
  data: ManualReceiptData;
  template: ReceiptTemplate;
  amountWords: string;
}) {
  const isPos = template === 'pos';
  const isHorizontal = template === 'horizontal';

  return (
    <article
      aria-label="Apariencia del recibo impreso"
      className={cn(
        'mx-auto min-w-0 bg-card text-text-primary shadow-xl ring-1 ring-border-soft/60 tabular-nums [overflow-wrap:anywhere]',
        isPos
          ? 'min-h-[560px] w-full max-w-[302px] p-5 font-mono text-[11px]'
          : isHorizontal
            ? 'aspect-[11/8.5] w-full max-w-[820px] p-[5%] text-xs sm:text-sm'
            : 'aspect-[8.5/11] w-full max-w-[620px] p-[6%] text-xs sm:text-sm',
      )}
    >
      <header
        className={cn(
          'mb-5 border-primary pb-4',
          isPos
            ? 'border-b border-dashed text-center'
            : 'flex flex-wrap items-start justify-between gap-4 border-b-[3px]',
        )}
      >
        <div className="min-w-0 flex-1">
          <h3 className={cn('font-bold', isPos ? 'text-sm' : 'text-lg sm:text-xl')}>
            {data.companyName || 'Inversiones Willians Marte'}
          </h3>
          {data.companyTaxId && <p className="mt-1">RNC: {data.companyTaxId}</p>}
          {data.companyPhone && <p className="mt-1">Tel: {data.companyPhone}</p>}
          {data.companyAddress && <p className="mt-1">{data.companyAddress}</p>}
        </div>
        <div className={cn('min-w-0', isPos ? 'mt-3' : 'text-right')}>
          <p className={cn('font-bold text-primary', isPos ? 'text-sm' : 'text-lg')}>RECIBO</p>
          <p className="mt-1">No. {data.receiptNumber || '-'}</p>
          <p className="mt-1">{formatReceiptDate(data.issueDate)}</p>
        </div>
      </header>

      <section className="my-5 rounded-xl border border-primary/20 bg-primary-soft/60 p-4 text-center">
        <strong className={cn('block', isPos ? 'text-lg' : 'text-2xl')}>
          {formatReceiptAmount(data.amount)}
        </strong>
        <small className="mt-1.5 block uppercase leading-relaxed">{amountWords}</small>
      </section>

      <section className={cn(isHorizontal && 'grid gap-x-6 sm:grid-cols-2')}>
        {[
          ['Recibido de', data.recipientName],
          ['Cédula / RNC', data.recipientId],
          ['Método de pago', data.paymentMethod],
          ['Referencia', data.reference],
        ].map(([label, value]) =>
          value || label === 'Recibido de' || label === 'Método de pago' ? (
            <div className="flex min-w-0 justify-between gap-3 border-b border-border-soft py-2" key={label}>
              <span className="shrink-0 text-text-muted">{label}</span>
              <strong className="min-w-0 break-words text-right">{value || '—'}</strong>
            </div>
          ) : null,
        )}
      </section>

      <section className="mt-5 rounded-xl border border-border-soft p-3.5">
        <strong className="block text-primary">Concepto</strong>
        <p className="mt-1.5 whitespace-pre-wrap">{data.concept || '—'}</p>
        {data.notes && <small className="mt-2 block whitespace-pre-wrap text-text-muted">{data.notes}</small>}
      </section>

      <section className={cn('grid text-center', isPos ? 'mt-14 grid-cols-1 gap-12' : 'mt-20 grid-cols-2 gap-8')}>
        <div className="border-t border-text-secondary pt-2">Entregado por</div>
        <div className="border-t border-text-secondary pt-2">
          Recibido por
          {data.issuedBy && <small className="mt-1 block">{data.issuedBy}</small>}
        </div>
      </section>
    </article>
  );
}

export function ManualReceiptsPage() {
  const [receipt, setReceipt] = useState<ManualReceiptData>(createEmptyReceipt);
  const [template, setTemplate] = useState<ReceiptTemplate>('vertical');
  const [draftReady, setDraftReady] = useState(false);
  const [companyExpanded, setCompanyExpanded] = useState(false);
  const [settingsStatus, setSettingsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [settingsAttempt, setSettingsAttempt] = useState(0);
  const [printError, setPrintError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const saved = window.localStorage.getItem(DRAFT_KEY);
    let savedReceipt: Partial<ManualReceiptData> | null = null;
    if (saved) {
      try {
        savedReceipt = JSON.parse(saved) as Partial<ManualReceiptData>;
      } catch {
        window.localStorage.removeItem(DRAFT_KEY);
      }
    }

    queueMicrotask(() => {
      if (cancelled) return;
      if (savedReceipt) setReceipt((current) => ({ ...current, ...savedReceipt }));
      setDraftReady(true);
    });

    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const applySettings = (settings: SystemSettings) => {
      setReceipt((current) => ({
        ...current,
        companyName:
          !current.companyName || current.companyName === 'Inversiones Willians Marte'
            ? settings.companyName
            : current.companyName,
        companyTaxId: current.companyTaxId || settings.companyTaxId || '',
        companyPhone: current.companyPhone || settings.companyPhone || '',
        companyAddress: current.companyAddress || settings.companyAddress || '',
      }));
      setSettingsStatus('ready');
    };
    const cached = settingsAttempt === 0 ? readClientCache<SystemSettings>('settings') : null;
    if (cached) {
      queueMicrotask(() => {
        if (!cancelled) applySettings(cached.data);
      });
      if (!cached.stale) {
        return () => {
          cancelled = true;
        };
      }
    }
    fetchClientCache('settings', () => getSettings(), 300_000)
      .then((settings) => {
        if (!cancelled) applySettings(settings);
      })
      .catch(() => {
        if (!cancelled && !cached) setSettingsStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [settingsAttempt]);

  useEffect(() => {
    if (draftReady) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(receipt));
  }, [draftReady, receipt]);

  const amountWords = useMemo(() => {
    const amount = parseReceiptAmount(receipt.amount);
    return amount ? amountToSpanishWords(amount) : 'cero pesos con 00/100';
  }, [receipt.amount]);

  const activeTemplate = templates.find((option) => option.value === template)!;
  const emptyReceipt = !receipt.amount && !receipt.recipientName && !receipt.concept;

  function update<K extends keyof ManualReceiptData>(key: K, value: ManualReceiptData[K]) {
    setReceipt((current) => ({ ...current, [key]: value }));
  }

  function resetReceipt() {
    setPrintError(null);
    setReceipt((current) => ({
      ...createEmptyReceipt(),
      companyName: current.companyName,
      companyTaxId: current.companyTaxId,
      companyPhone: current.companyPhone,
      companyAddress: current.companyAddress,
    }));
  }

  function printReceipt() {
    const title = `Recibo ${receipt.receiptNumber.trim() || '-'}`;
    const printed = printHtmlDocument(buildReceiptPrintDocument(receipt, template, amountWords), { title });
    if (!printed) {
      setPrintError('No se pudo abrir el diálogo de impresión en este dispositivo.');
      return;
    }
    setPrintError(null);
  }

  useShortcutAction('print', printReceipt);

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <section aria-label="Estudio de Recibos" className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-20 size-64 rounded-full border border-white/10 bg-white/5" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-40 size-48 rounded-full border border-white/10" />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="min-w-0 space-y-3">
            <h1 className="text-2xl font-bold tracking-tight">Recibos</h1>
            <div className="flex flex-wrap items-center gap-2">
              <span className="max-w-full break-words rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold tabular-nums backdrop-blur-md">
                No. {receipt.receiptNumber || '—'}
              </span>
              <span className="rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-sm font-bold tabular-nums backdrop-blur-md">
                {formatReceiptAmount(receipt.amount)}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Formato del recibo" className="flex flex-wrap gap-1 rounded-full border border-white/20 bg-white/10 p-1 backdrop-blur-md">
              {templates.map((option) => {
                const Icon = option.icon;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={template === option.value}
                    onClick={() => setTemplate(option.value)}
                    className={cn(
                      'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-3.5 text-xs tabular-nums transition',
                      template === option.value
                        ? 'bg-white text-primary font-bold shadow-sm'
                        : 'font-semibold text-white/90 hover:bg-white/15',
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    {option.label}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={resetReceipt} className="inline-flex h-11 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/20">
              <RotateCcw className="size-4" aria-hidden="true" />
              Reiniciar
            </button>
            <button type="button" onClick={printReceipt} className="inline-flex h-11 items-center gap-2 rounded-full bg-white text-primary font-bold shadow-sm px-5 text-sm transition hover:bg-white/90">
              <Printer className="size-4" aria-hidden="true" />
              Imprimir recibo
              <ShortcutBadge keys={['Mod', 'P']} tone="soft" />
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,470px)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <section aria-labelledby="receipt-payment-title" className={studioCardClass}>
            <div className="mb-5 flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-state-success-bg text-state-success">
                <Banknote className="size-5" aria-hidden="true" />
              </span>
              <h2 id="receipt-payment-title" className="text-[15px] font-bold tracking-tight">Monto y método</h2>
            </div>
            <label htmlFor="receipt-amount" className={labelClass}>Monto recibido</label>
            <div className="relative mt-1.5">
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-sm font-bold text-primary tabular-nums">RD$</span>
              <input id="receipt-amount" aria-label="Monto recibido en pesos dominicanos" aria-describedby="receipt-amount-words" className={cn(polymetInputClass, 'h-16 pl-16 text-2xl font-extrabold tabular-nums')} inputMode="decimal" placeholder="0.00" value={receipt.amount} onChange={(e) => update('amount', e.target.value)} />
            </div>
            <p id="receipt-amount-words" className="mt-2 rounded-xl bg-primary-soft/60 px-3.5 py-2 text-xs font-semibold text-primary" aria-live="polite">{amountWords}</p>
            <fieldset className="mt-5 min-w-0">
              <legend className={labelClass}>Método de pago</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {['Efectivo', 'Transferencia', 'Cheque', 'Tarjeta', 'Otro'].map((method) => (
                  <button
                    key={method}
                    type="button"
                    aria-pressed={receipt.paymentMethod === method}
                    onClick={() => update('paymentMethod', method)}
                    className={cn(
                      'min-h-11 rounded-full px-3.5 text-xs font-semibold transition',
                      receipt.paymentMethod === method
                        ? 'bg-action-primary text-action-foreground shadow-action'
                        : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary',
                    )}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className={cn(labelClass, 'mt-4')}>Referencia
              <input className={fieldClass} placeholder="Número de transacción o comprobante" value={receipt.reference} onChange={(e) => update('reference', e.target.value)} />
            </label>
          </section>

          <section aria-labelledby="receipt-details-title" className={studioCardClass}>
            <div className="mb-5 flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <UserRound className="size-5" aria-hidden="true" />
              </span>
              <h2 id="receipt-details-title" className="text-[15px] font-bold tracking-tight">Datos del recibo</h2>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className={labelClass}>Recibo No.
                <input className={fieldClass} value={receipt.receiptNumber} onChange={(e) => update('receiptNumber', e.target.value)} />
              </label>
              <label className={labelClass}>Fecha
                <input className={fieldClass} type="date" value={receipt.issueDate} onChange={(e) => update('issueDate', e.target.value)} />
              </label>
              <label className={labelClass}>Recibido de
                <input className={fieldClass} placeholder="Nombre o razón social" value={receipt.recipientName} onChange={(e) => update('recipientName', e.target.value)} />
              </label>
              <label className={labelClass}>Cédula / RNC
                <input className={fieldClass} value={receipt.recipientId} onChange={(e) => update('recipientId', e.target.value)} />
              </label>
              <label className={cn(labelClass, 'sm:col-span-2')}>Concepto
                <textarea className={cn(fieldClass, 'h-24 resize-y py-3')} placeholder="Describe el motivo del cobro" value={receipt.concept} onChange={(e) => update('concept', e.target.value)} />
              </label>
              <label className={cn(labelClass, 'sm:col-span-2')}>Notas adicionales
                <textarea className={cn(fieldClass, 'h-20 resize-y py-3')} placeholder="Información complementaria (opcional)" value={receipt.notes} onChange={(e) => update('notes', e.target.value)} />
              </label>
              <label className={cn(labelClass, 'sm:col-span-2')}>Recibido por (cajero)
                <input className={fieldClass} placeholder="Nombre de quien recibe el pago" value={receipt.issuedBy} onChange={(e) => update('issuedBy', e.target.value)} />
              </label>
            </div>
          </section>

          <section aria-labelledby="receipt-company-title" className={studioCardClass}>
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-600 dark:text-violet-300">
                <Building2 className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="receipt-company-title" className="text-[15px] font-bold tracking-tight">Membrete de empresa</h2>
                <p className="mt-0.5 truncate text-xs text-text-muted" title={receipt.companyName}>{receipt.companyName || 'Sin nombre de empresa'}</p>
              </div>
              <button type="button" aria-label={companyExpanded ? 'Contraer datos de la empresa' : 'Expandir datos de la empresa'} aria-expanded={companyExpanded} aria-controls="receipt-company-fields" onClick={() => setCompanyExpanded((current) => !current)} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-primary-soft hover:text-primary">
                <ChevronDown className={cn('size-5 transition-transform duration-200 motion-reduce:transition-none', companyExpanded && 'rotate-180')} aria-hidden="true" />
              </button>
            </div>
            {settingsStatus === 'loading' && (
              <div role="status" className="mt-3 space-y-2">
                <span className="sr-only">Cargando membrete de empresa…</span>
                <SkeletonBone className="h-3 w-2/3" />
                <SkeletonBone className="h-3 w-1/2" />
              </div>
            )}
            {settingsStatus === 'error' && (
              <div role="alert" className="mt-4 rounded-xl bg-state-warning-bg p-3 text-xs text-state-warning">
                <p>No se pudo cargar el membrete. Puedes completarlo manualmente.</p>
                <button type="button" onClick={() => { setSettingsStatus('loading'); setSettingsAttempt((current) => current + 1); }} className="mt-2 min-h-11 rounded-full border border-current px-3 font-bold">Reintentar</button>
              </div>
            )}
            <div id="receipt-company-fields" hidden={!companyExpanded} className="mt-5 grid gap-4 border-t border-border-soft pt-5 sm:grid-cols-2">
              <label className={cn(labelClass, 'sm:col-span-2')}>Empresa
                <input className={fieldClass} value={receipt.companyName} onChange={(e) => update('companyName', e.target.value)} />
              </label>
              <label className={labelClass}>RNC
                <input className={fieldClass} value={receipt.companyTaxId} onChange={(e) => update('companyTaxId', e.target.value)} />
              </label>
              <label className={labelClass}>Teléfono
                <input className={fieldClass} type="tel" value={receipt.companyPhone} onChange={(e) => update('companyPhone', e.target.value)} />
              </label>
              <label className={cn(labelClass, 'sm:col-span-2')}>Dirección
                <input className={fieldClass} value={receipt.companyAddress} onChange={(e) => update('companyAddress', e.target.value)} />
              </label>
            </div>
          </section>
        </div>

        <section aria-labelledby="receipt-preview-title" className="min-w-0 xl:sticky xl:top-[84px]">
          <div className="rounded-panel border border-border-soft/70 bg-surface-subtle/85 p-5 shadow-card dark:ring-1 dark:ring-white/5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft pb-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 id="receipt-preview-title" className="text-[15px] font-bold tracking-tight">Vista previa en vivo</h2>
                <span className="rounded-full border border-border-soft bg-card px-3 py-1.5 text-xs font-semibold text-text-secondary tabular-nums">{activeTemplate.dimension}</span>
              </div>
              <button type="button" onClick={printReceipt} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-soft px-4 text-xs font-bold text-primary transition hover:bg-primary/15">
                <Printer className="size-4" aria-hidden="true" />
                Imprimir
                <ShortcutBadge keys={['Mod', 'P']} tone="soft" />
              </button>
            </div>
            {printError && <p role="alert" className="mt-4 rounded-xl bg-state-danger-bg p-3 text-xs font-semibold text-state-danger">{printError}</p>}
            {emptyReceipt && <p className="mt-4 text-xs text-text-muted">Completa el monto, el destinatario y el concepto para preparar tu recibo.</p>}
            <div className="px-0 py-8 sm:px-3 sm:py-10">
              <ReceiptPreview amountWords={amountWords} data={receipt} template={template} />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
