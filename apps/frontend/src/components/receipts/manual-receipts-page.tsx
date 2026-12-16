'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  PanelTop,
  Printer,
  ReceiptText,
  RotateCcw,
} from 'lucide-react';
import { amountToSpanishWords } from '@/components/loans/loan-disbursement-receipt.helpers';
import { getSettings } from '@/lib/api/settings';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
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
  detail: string;
  icon: typeof ReceiptText;
}> = [
  { value: 'pos', label: 'POS', detail: '80 mm', icon: ReceiptText },
  { value: 'vertical', label: 'Vertical', detail: 'Carta', icon: FileText },
  { value: 'horizontal', label: 'Horizontal', detail: 'Carta', icon: PanelTop },
];

const fieldClass = cn(polymetInputClass, 'mt-1.5 tabular-nums');
const labelClass = 'text-xs font-bold text-text-secondary';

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
      className={cn(
        'mx-auto bg-white text-slate-900 shadow-xl tabular-nums',
        isPos
          ? 'min-h-[560px] w-full max-w-[302px] p-5 font-mono text-[11px]'
          : isHorizontal
            ? 'aspect-[11/8.5] w-full max-w-[820px] p-[5%] text-sm'
            : 'aspect-[8.5/11] w-full max-w-[620px] p-[6%] text-sm',
      )}
    >
      <header
        className={cn(
          'mb-5 border-emerald-800 pb-4',
          isPos
            ? 'border-b border-dashed text-center'
            : 'flex items-start justify-between gap-5 border-b-[3px]',
        )}
      >
        <div>
          <h2 className={cn('font-bold', isPos ? 'text-sm' : 'text-xl')}>
            {data.companyName || 'Inversiones Willians Marte'}
          </h2>
          {data.companyTaxId && <p className="mt-1">RNC: {data.companyTaxId}</p>}
          {data.companyPhone && <p className="mt-1">Tel: {data.companyPhone}</p>}
          {data.companyAddress && <p className="mt-1">{data.companyAddress}</p>}
        </div>
        <div className={cn(isPos ? 'mt-3' : 'shrink-0 text-right')}>
          <p className={cn('font-bold text-emerald-800', isPos ? 'text-sm' : 'text-lg')}>RECIBO</p>
          <p className="mt-1">No. {data.receiptNumber || '-'}</p>
          <p className="mt-1">{formatReceiptDate(data.issueDate)}</p>
        </div>
      </header>

      <section className="my-5 border border-emerald-300 bg-emerald-50 p-4 text-center">
        <strong className={cn('block', isPos ? 'text-lg' : 'text-2xl')}>
          {formatReceiptAmount(data.amount)}
        </strong>
        <small className="mt-1.5 block uppercase leading-relaxed">{amountWords}</small>
      </section>

      <section className={cn(isHorizontal && 'grid grid-cols-2 gap-x-8')}>
        {[
          ['Recibido de', data.recipientName],
          ['Cédula / RNC', data.recipientId],
          ['Método de pago', data.paymentMethod],
          ['Referencia', data.reference],
        ].map(([label, value]) =>
          value || label === 'Recibido de' || label === 'Método de pago' ? (
            <div className="flex justify-between gap-4 border-b border-slate-200 py-2" key={label}>
              <span className="text-slate-500">{label}</span>
              <strong className="break-words text-right">{value || '-'}</strong>
            </div>
          ) : null,
        )}
      </section>

      <section className="mt-5 border border-slate-200 p-3.5">
        <strong className="block text-emerald-800">Concepto</strong>
        <p className="mt-1.5 break-words">{data.concept || '-'}</p>
        {data.notes && <small className="mt-2 block break-words text-slate-500">{data.notes}</small>}
      </section>

      <section className={cn('grid text-center', isPos ? 'mt-14 grid-cols-1 gap-12' : 'mt-20 grid-cols-2 gap-8')}>
        <div className="border-t border-slate-900 pt-2">Entregado por</div>
        <div className="border-t border-slate-900 pt-2">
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

    getSettings()
      .then((settings) => {
        if (cancelled) return;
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
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (draftReady) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(receipt));
  }, [draftReady, receipt]);

  const amountWords = useMemo(() => {
    const amount = parseReceiptAmount(receipt.amount);
    return amount ? amountToSpanishWords(amount) : 'cero pesos con 00/100';
  }, [receipt.amount]);

  function update<K extends keyof ManualReceiptData>(key: K, value: ManualReceiptData[K]) {
    setReceipt((current) => ({ ...current, [key]: value }));
  }

  function resetReceipt() {
    setReceipt((current) => ({
      ...createEmptyReceipt(),
      companyName: current.companyName,
      companyTaxId: current.companyTaxId,
      companyPhone: current.companyPhone,
      companyAddress: current.companyAddress,
    }));
  }

  function printReceipt() {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.opener = null;
    printWindow.document.write(buildReceiptPrintDocument(receipt, template, amountWords));
    printWindow.document.close();
    printWindow.focus();
    window.setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 250);
  }

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <section className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-20 size-64 rounded-full border border-white/10 bg-white/5" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-40 size-48 rounded-full border border-white/10" />
        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <h1 className="text-2xl font-bold tracking-tight">Recibos</h1>
          <div className="flex flex-wrap items-center gap-3">
            <button
              className="inline-flex h-11 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
              onClick={resetReceipt}
              type="button"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reiniciar
            </button>
            <button
              className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-bold text-primary shadow-sm transition hover:bg-white/90"
              onClick={printReceipt}
              type="button"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Imprimir recibo
            </button>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 2xl:grid-cols-[minmax(420px,0.72fr)_minmax(620px,1.28fr)]">
        <section className="min-w-0 rounded-panel border border-border-soft/70 bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
          <div className="mb-6">
            <h2 className="mb-3 text-[15px] font-bold text-text-primary">Formato</h2>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Formato del recibo">
              {templates.map((option) => {
                const Icon = option.icon;
                return (
                  <button
                    aria-pressed={template === option.value}
                    className={cn(
                      'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-3 py-2 text-left transition',
                      template === option.value
                        ? 'bg-primary text-text-inverse shadow-action'
                        : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary',
                    )}
                    key={option.value}
                    onClick={() => setTemplate(option.value)}
                    type="button"
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <strong className="block truncate text-xs">{option.label}</strong>
                      <small className="block text-[10px] font-medium tabular-nums">{option.detail}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>Número de recibo
              <input className={fieldClass} value={receipt.receiptNumber} onChange={(e) => update('receiptNumber', e.target.value)} />
            </label>
            <label className={labelClass}>Fecha
              <input className={fieldClass} type="date" value={receipt.issueDate} onChange={(e) => update('issueDate', e.target.value)} />
            </label>
            <label className={cn(labelClass, 'sm:col-span-2')}>Recibido de
              <input className={fieldClass} placeholder="Nombre o razón social" value={receipt.recipientName} onChange={(e) => update('recipientName', e.target.value)} />
            </label>
            <label className={labelClass}>Cédula / RNC
              <input className={fieldClass} value={receipt.recipientId} onChange={(e) => update('recipientId', e.target.value)} />
            </label>
            <label className={labelClass}>Monto
              <input className={fieldClass} inputMode="decimal" placeholder="0.00" value={receipt.amount} onChange={(e) => update('amount', e.target.value)} />
            </label>
            <fieldset className="min-w-0 sm:col-span-2">
              <legend className={labelClass}>Método de pago</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {['Efectivo', 'Transferencia', 'Cheque', 'Tarjeta', 'Otro'].map((method) => (
                  <button
                    key={method}
                    type="button"
                    aria-pressed={receipt.paymentMethod === method}
                    onClick={() => update('paymentMethod', method)}
                    className={cn(
                      'min-h-11 rounded-full px-4 text-xs font-semibold transition',
                      receipt.paymentMethod === method
                        ? 'bg-primary text-text-inverse shadow-action'
                        : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary',
                    )}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className={labelClass}>Referencia
              <input className={fieldClass} value={receipt.reference} onChange={(e) => update('reference', e.target.value)} />
            </label>
            <label className={cn(labelClass, 'sm:col-span-2')}>Concepto
              <textarea className={cn(fieldClass, 'h-24 resize-y py-3')} value={receipt.concept} onChange={(e) => update('concept', e.target.value)} />
            </label>
            <label className={cn(labelClass, 'sm:col-span-2')}>Notas
              <textarea className={cn(fieldClass, 'h-20 resize-y py-3')} value={receipt.notes} onChange={(e) => update('notes', e.target.value)} />
            </label>
            <label className={cn(labelClass, 'sm:col-span-2')}>Emitido por
              <input className={fieldClass} value={receipt.issuedBy} onChange={(e) => update('issuedBy', e.target.value)} />
            </label>
          </div>

          <details className="mt-6 border-t border-border-soft pt-5">
            <summary className="cursor-pointer text-sm font-bold text-text-primary">Datos de la empresa</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className={cn(labelClass, 'sm:col-span-2')}>Empresa
                <input className={fieldClass} value={receipt.companyName} onChange={(e) => update('companyName', e.target.value)} />
              </label>
              <label className={labelClass}>RNC
                <input className={fieldClass} value={receipt.companyTaxId} onChange={(e) => update('companyTaxId', e.target.value)} />
              </label>
              <label className={labelClass}>Teléfono
                <input className={fieldClass} value={receipt.companyPhone} onChange={(e) => update('companyPhone', e.target.value)} />
              </label>
              <label className={cn(labelClass, 'sm:col-span-2')}>Dirección
                <input className={fieldClass} value={receipt.companyAddress} onChange={(e) => update('companyAddress', e.target.value)} />
              </label>
            </div>
          </details>
        </section>

        <section className="min-w-0 overflow-auto rounded-panel border border-border-soft/70 bg-surface-subtle p-4 shadow-card sm:p-6 dark:ring-1 dark:ring-white/5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-xs font-bold uppercase tracking-[0.09em] text-text-secondary">Vista previa</p>
            <span className="text-xs font-semibold text-text-muted">{templates.find((item) => item.value === template)?.label}</span>
          </div>
          <ReceiptPreview amountWords={amountWords} data={receipt} template={template} />
        </section>
      </div>
    </div>
  );
}
