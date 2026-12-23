'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DoorOpen,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import {
  getDesktopPrinterConfig,
  hasTauriPrinterBridge,
  listDesktopPrinters,
  openDesktopCashDrawer,
  saveDesktopPrinterConfig,
  type DesktopPrinter,
  type DesktopPrinterConfig,
} from '@/lib/desktop-printer';
import { printHtmlDocument } from '@/lib/print-document';

const selectClass =
  'h-10 w-full rounded-xl border border-transparent bg-surface-subtle px-3.5 text-sm font-medium text-text-primary outline-none transition focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15 disabled:opacity-50';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildTestTicketHtml(printerLabel: string): string {
  const now = new Date();
  const dateText = now.toLocaleString('es-DO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const safePrinter = escapeHtml(printerLabel);
  const safeDate = escapeHtml(dateText);

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Prueba de impresión</title>
    <style>
      @page { size: 76mm auto; margin: 0; }
      * { box-sizing: border-box; }
      body {
        width: 76mm;
        margin: 0;
        padding: 4mm 3.5mm 6mm;
        background: white;
        color: black;
        font-family: Arial, Helvetica, sans-serif;
        font-size: 11px;
        line-height: 1.4;
      }
      .center { text-align: center; }
      .brand { font-size: 13px; font-weight: 700; letter-spacing: 0.02em; }
      .divider { border-top: 1px dashed black; margin: 8px 0; }
      .row { display: flex; justify-content: space-between; gap: 8px; margin: 4px 0; }
      .label { font-weight: 700; }
      .value { text-align: right; word-break: break-word; }
      .ok { margin-top: 10px; text-align: center; font-size: 12px; font-weight: 700; }
    </style>
  </head>
  <body>
    <div class="center brand">INVERSIONES WILLIANS MARTE</div>
    <div class="center">Prueba de impresión directa</div>
    <div class="divider"></div>
    <div class="row">
      <span class="label">Formato:</span>
      <span class="value">Térmica 76 mm</span>
    </div>
    <div class="row">
      <span class="label">Impresora:</span>
      <span class="value">${safePrinter}</span>
    </div>
    <div class="row">
      <span class="label">Fecha:</span>
      <span class="value">${safeDate}</span>
    </div>
    <div class="divider"></div>
    <div class="ok">Impresión configurada correctamente</div>
  </body>
</html>`;
}

function subscribeNoop(): () => void {
  return () => undefined;
}

function ToggleRow({
  id,
  label,
  description,
  checked,
  onToggle,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl bg-surface-subtle px-4 py-3.5">
      <div className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer text-sm font-semibold text-text-primary">
          {label}
        </label>
        <p className="mt-0.5 text-xs font-medium text-text-secondary">{description}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
          checked ? 'bg-primary' : 'bg-border-strong-ui'
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-block size-5 rounded-full bg-card shadow-soft transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

function DesktopPrinterCardContent() {
  const [config, setConfig] = useState<DesktopPrinterConfig>(() => getDesktopPrinterConfig());
  const [printers, setPrinters] = useState<DesktopPrinter[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [drawerBusy, setDrawerBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(
    null,
  );

  const fetchPrinters = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const detected = await listDesktopPrinters();
      setPrinters(detected);
    } catch {
      setLoadError('No pudimos consultar las impresoras instaladas en este equipo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    listDesktopPrinters()
      .then((detected) => {
        if (!active) return;
        setPrinters(detected);
        setLoadError('');
      })
      .catch(() => {
        if (!active) return;
        setLoadError('No pudimos consultar las impresoras instaladas en este equipo.');
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function updateConfig(patch: Partial<DesktopPrinterConfig>) {
    const next = saveDesktopPrinterConfig(patch);
    setConfig(next);
    setFeedback(null);
  }

  function handleTestPrint() {
    setFeedback(null);
    const printerLabel = config.receiptPrinter || 'Predeterminada del sistema';
    const html = buildTestTicketHtml(printerLabel);
    printHtmlDocument(html, { title: 'Prueba de impresión IWM' });
  }

  async function handleTestDrawer() {
    if (drawerBusy) return;
    setDrawerBusy(true);
    setFeedback(null);
    try {
      const target = await openDesktopCashDrawer(config.receiptPrinter || null);
      setFeedback({
        tone: 'success',
        message: target
          ? `Señal de apertura enviada a ${target}.`
          : 'Señal de apertura enviada al cajón de caja.',
      });
    } catch {
      setFeedback({
        tone: 'error',
        message:
          'No se pudo abrir el cajón de caja. Verifica que la impresora térmica esté conectada y admita pulso RJ11.',
      });
    } finally {
      setDrawerBusy(false);
    }
  }

  function renderPrinterOptionLabel(printer: DesktopPrinter): string {
    return printer.isDefault ? `${printer.name} (predeterminada)` : printer.name;
  }

  const receiptMissing =
    Boolean(config.receiptPrinter) &&
    !loading &&
    !loadError &&
    !printers.some((item) => item.name === config.receiptPrinter);
  const documentMissing =
    Boolean(config.documentPrinter) &&
    !loading &&
    !loadError &&
    !printers.some((item) => item.name === config.documentPrinter);

  return (
    <Card className="rounded-panel border border-border-soft/70 bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <Printer className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[15px] font-bold text-text-primary">Impresión directa y caja</h2>
            <p className="mt-1 text-xs font-medium text-text-secondary">
              Configura la impresión sin diálogo y el cajón RJ11 en este equipo.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchPrinters()}
          disabled={loading}
          className="inline-flex h-9 items-center gap-2 rounded-full bg-surface-subtle px-4 text-xs font-semibold text-text-primary transition hover:bg-surface-muted-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
        >
          <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Actualizar
        </button>
      </div>

      <div className="space-y-4">
        <ToggleRow
          id="desktop-direct-print"
          label="Imprimir directamente sin diálogo"
          description="Envía recibos y reportes directo a la impresora al pulsar Imprimir o usar el atajo."
          checked={config.directPrint}
          onToggle={() => updateConfig({ directPrint: !config.directPrint })}
        />

        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" aria-busy="true">
            <div className="space-y-2">
              <SkeletonBone className="h-3.5 w-44 rounded-md" />
              <SkeletonBone className="h-10 w-full rounded-xl" />
            </div>
            <div className="space-y-2">
              <SkeletonBone className="h-3.5 w-48 rounded-md" />
              <SkeletonBone className="h-10 w-full rounded-xl" />
            </div>
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-state-danger-bg px-4 py-3.5 text-sm font-medium text-state-danger"
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchPrinters()}
              className="inline-flex h-8 items-center rounded-full bg-card px-3.5 text-xs font-semibold text-state-danger shadow-soft transition hover:opacity-90"
            >
              Reintentar
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {printers.length === 0 && (
              <div className="rounded-2xl bg-surface-subtle px-4 py-3.5 text-xs font-medium text-text-secondary">
                No detectamos impresoras instaladas en este equipo.
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="space-y-1.5">
                <span className="block text-xs font-semibold text-text-secondary">
                  Impresora de recibos (térmica 76/80 mm)
                </span>
                <select
                  className={selectClass}
                  value={config.receiptPrinter}
                  onChange={(event) => updateConfig({ receiptPrinter: event.target.value })}
                >
                  <option value="">Predeterminada del sistema</option>
                  {receiptMissing && (
                    <option value={config.receiptPrinter}>
                      {config.receiptPrinter} (no detectada)
                    </option>
                  )}
                  {printers.map((printer) => (
                    <option key={printer.name} value={printer.name}>
                      {renderPrinterOptionLabel(printer)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="block text-xs font-semibold text-text-secondary">
                  Impresora de documentos (Carta / cierres)
                </span>
                <select
                  className={selectClass}
                  value={config.documentPrinter}
                  onChange={(event) => updateConfig({ documentPrinter: event.target.value })}
                >
                  <option value="">Predeterminada del sistema</option>
                  {documentMissing && (
                    <option value={config.documentPrinter}>
                      {config.documentPrinter} (no detectada)
                    </option>
                  )}
                  {printers.map((printer) => (
                    <option key={printer.name} value={printer.name}>
                      {renderPrinterOptionLabel(printer)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}

        <ToggleRow
          id="desktop-open-cash-drawer"
          label="Abrir cajón de caja al imprimir recibo"
          description="Envía el pulso de apertura RJ11 tras imprimir un recibo térmico."
          checked={config.openCashDrawerOnReceipt}
          onToggle={() =>
            updateConfig({ openCashDrawerOnReceipt: !config.openCashDrawerOnReceipt })
          }
        />

        {feedback && (
          <div
            role={feedback.tone === 'error' ? 'alert' : 'status'}
            className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-semibold ${
              feedback.tone === 'success'
                ? 'bg-state-success-bg text-state-success'
                : 'bg-state-danger-bg text-state-danger'
            }`}
          >
            {feedback.tone === 'success' ? (
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border-soft pt-4">
          <button
            type="button"
            onClick={() => void handleTestDrawer()}
            disabled={drawerBusy}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-surface-subtle px-5 text-xs font-semibold text-text-primary transition hover:bg-surface-muted-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
          >
            <DoorOpen className="size-4" aria-hidden="true" />
            {drawerBusy ? 'Abriendo…' : 'Probar cajón'}
          </button>
          <button
            type="button"
            onClick={handleTestPrint}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <Printer className="size-4" aria-hidden="true" />
            Imprimir prueba
          </button>
        </div>
      </div>
    </Card>
  );
}

export function DesktopPrinterCard() {
  const hasBridge = useSyncExternalStore(subscribeNoop, hasTauriPrinterBridge, () => false);
  if (!hasBridge) return null;
  return <DesktopPrinterCardContent />;
}
