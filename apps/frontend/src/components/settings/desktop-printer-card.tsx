'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  DoorOpen,
  Monitor,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { actionMotionClass } from '@/components/ui/visual-system';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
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
import {
  enqueueRemotePrintJob,
  getPrintBridgeStatus,
  getRemotePrintJob,
  type PrintBridgeStatus,
  type PrintJobSummary,
} from '@/lib/print-jobs-api';

const inputClass =
  'h-10 w-full rounded-xl border border-transparent bg-surface-subtle px-3.5 text-sm font-medium text-text-primary outline-none transition focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15 disabled:opacity-50';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildTestTicketHtml(printerLabel: string, heading = 'Prueba de impresión directa'): string {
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
  const safeHeading = escapeHtml(heading);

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
    <div class="center">${safeHeading}</div>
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

function formatDeviceLabel(sourceDevice: string): string {
  if (sourceDevice === 'IOS') return 'iPhone';
  if (sourceDevice === 'ANDROID') return 'Android';
  if (sourceDevice === 'WEB') return 'Web';
  return sourceDevice;
}

function formatJobTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('es-DO', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getJobStatusMeta(status: string): { label: string; className: string } {
  switch (status) {
    case 'PRINTED':
      return {
        label: 'Impreso',
        className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
      };
    case 'PRINTING':
      return {
        label: 'Imprimiendo',
        className: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
      };
    case 'FAILED':
      return {
        label: 'Error',
        className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
      };
    default:
      return {
        label: 'En cola',
        className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
      };
  }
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
          checked ? 'bg-action-primary' : 'bg-border-strong-ui'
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

function RecentJobsStrip({ jobs }: { jobs: PrintJobSummary[] }) {
  if (jobs.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-text-secondary">Trabajos recientes</p>
      <ul className="space-y-1.5">
        {jobs.slice(0, 5).map((job) => {
          const statusMeta = getJobStatusMeta(job.status);
          return (
            <li
              key={job.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-subtle px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={cn(
                    'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
                    statusMeta.className,
                  )}
                >
                  {statusMeta.label}
                </span>
                <span className="truncate font-semibold text-text-primary">{job.title}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-text-secondary tabular-nums">
                <span>{formatDeviceLabel(job.sourceDevice)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatJobTime(job.printedAt ?? job.createdAt)}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function DesktopPrinterCardContent() {
  const [config, setConfig] = useState<DesktopPrinterConfig>(() => getDesktopPrinterConfig());
  const [printers, setPrinters] = useState<DesktopPrinter[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [drawerBusy, setDrawerBusy] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<PrintBridgeStatus | null>(null);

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

  const fetchBridgeStatus = useCallback(async () => {
    try {
      const status = await getPrintBridgeStatus();
      setBridgeStatus(status);
    } catch {
      // Non-blocking: local printer configuration remains usable offline.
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

    getPrintBridgeStatus()
      .then((status) => {
        if (!active) return;
        setBridgeStatus(status);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  function updateConfig(patch: Partial<DesktopPrinterConfig>) {
    const next = saveDesktopPrinterConfig(patch);
    setConfig(next);
  }

  function handleTestPrint() {
    const printerLabel = config.receiptPrinter || 'Predeterminada del sistema';
    const html = buildTestTicketHtml(printerLabel);
    printHtmlDocument(html, { title: 'Prueba de impresión IWM' });
  }

  async function handleTestDrawer() {
    if (drawerBusy) return;
    setDrawerBusy(true);
    try {
      const target = await openDesktopCashDrawer(config.receiptPrinter || null);
      toast.success(
        target
          ? `Señal de apertura enviada a ${target}.`
          : 'Señal de apertura enviada al cajón de caja.',
        { icon: 'printer' },
      );
    } catch {
      toast.error(
        'No se pudo abrir el cajón de caja. Verifica que la impresora térmica esté conectada y admita pulso RJ11.',
      );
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
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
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
          onClick={() => {
            void fetchPrinters();
            void fetchBridgeStatus();
          }}
          disabled={loading}
          className={cn(
            'inline-flex h-9 items-center gap-2 rounded-full bg-surface-subtle px-4 text-xs font-semibold text-text-primary hover:bg-primary-soft disabled:opacity-50',
            actionMotionClass,
          )}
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
              className={cn(
                'inline-flex h-8 items-center rounded-full bg-card px-3.5 text-xs font-semibold text-state-danger shadow-soft hover:opacity-90',
                actionMotionClass,
              )}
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
                  className={inputClass}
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
                  className={inputClass}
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

        <div className="space-y-3 border-t border-border-soft pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-text-primary">Servidor de impresión remoto</h3>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
                config.remotePrintServer
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'bg-surface-subtle text-text-secondary',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'size-1.5 rounded-full',
                  config.remotePrintServer ? 'bg-emerald-500' : 'bg-slate-400',
                )}
              />
              {config.remotePrintServer ? 'Activo · Escuchando iPhone y Android' : 'En pausa'}
            </span>
          </div>

          <ToggleRow
            id="desktop-remote-print-server"
            label="Recibir impresiones desde teléfonos"
            description="Imprime automáticamente los tickets enviados desde la app móvil."
            checked={config.remotePrintServer}
            onToggle={() => updateConfig({ remotePrintServer: !config.remotePrintServer })}
          />

          <label className="block space-y-1.5">
            <span className="block text-xs font-semibold text-text-secondary">
              Nombre de esta computadora
            </span>
            <input
              type="text"
              className={inputClass}
              value={config.bridgeName}
              placeholder="PC Oficina"
              onChange={(event) => updateConfig({ bridgeName: event.target.value })}
            />
          </label>

          {bridgeStatus && bridgeStatus.recentJobs.length > 0 && (
            <RecentJobsStrip jobs={bridgeStatus.recentJobs} />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border-soft pt-4">
          <button
            type="button"
            onClick={() => void handleTestDrawer()}
            disabled={drawerBusy}
            className={cn(
              'inline-flex h-10 items-center gap-2 rounded-full bg-surface-subtle px-5 text-xs font-semibold text-text-primary hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50',
              actionMotionClass,
            )}
          >
            <DoorOpen className="size-4" aria-hidden="true" />
            {drawerBusy ? 'Abriendo…' : 'Probar cajón'}
          </button>
          <button
            type="button"
            onClick={handleTestPrint}
            className={cn(
              'inline-flex h-10 items-center gap-2 rounded-full bg-action-primary px-5 text-xs font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
              actionMotionClass,
            )}
          >
            <Printer className="size-4" aria-hidden="true" />
            Imprimir prueba
          </button>
        </div>
      </div>
    </Card>
  );
}

function WebRemotePrintCardContent() {
  const [config, setConfig] = useState<DesktopPrinterConfig>(() => getDesktopPrinterConfig());
  const [status, setStatus] = useState<PrintBridgeStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [testBusy, setTestBusy] = useState(false);

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    try {
      const next = await getPrintBridgeStatus();
      setStatus(next);
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getPrintBridgeStatus()
      .then((next) => {
        if (!active) return;
        setStatus(next);
      })
      .catch(() => {
        if (!active) return;
        setStatus(null);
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
  }

  async function handleRemoteTestPrint() {
    if (testBusy) return;
    setTestBusy(true);
    try {
      const printerLabel = status?.activeBridge?.receiptPrinter || 'Impresora de oficina';
      const html = buildTestTicketHtml(printerLabel, 'Prueba remota desde web');
      const created = await enqueueRemotePrintJob({
        title: 'Prueba remota web',
        kind: 'RECEIPT_THERMAL',
        html,
        sourceDevice: 'WEB',
      });

      if (!created.bridgeOnline) {
        toast.info('En cola · PC de oficina desconectada', { icon: 'printer' });
        void fetchStatus();
        return;
      }

      toast.info('Enviado a PC de oficina…', { icon: 'printer' });
      for (let attempt = 0; attempt < 6; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        const job = await getRemotePrintJob(created.id);
        if (job.status === 'PRINTED') {
          toast.success(
            job.printerName ? `Prueba impresa en ${job.printerName}.` : 'Prueba impresa en PC de oficina.',
            { icon: 'printer' },
          );
          void fetchStatus();
          return;
        }
        if (job.status === 'FAILED') {
          toast.error(job.errorMessage || 'No se pudo imprimir la prueba en la PC de oficina.', {
            icon: 'printer',
          });
          void fetchStatus();
          return;
        }
      }
      toast.info('Trabajo en espera en la PC de oficina.', { icon: 'printer' });
      void fetchStatus();
    } catch {
      toast.error('No se pudo enviar la prueba a la PC de oficina.');
    } finally {
      setTestBusy(false);
    }
  }

  const onlineBridge = status?.online ? status.activeBridge : null;
  const activePrinter = onlineBridge?.receiptPrinter || onlineBridge?.documentPrinter || 'Predeterminada';

  return (
    <Card className="rounded-panel border border-border-soft/70 bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
            <Monitor className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[15px] font-bold text-text-primary">
              Impresión remota (PC de oficina)
            </h2>
            <p className="mt-1 text-xs font-medium text-text-secondary">
              Envía recibos y documentos hacia la computadora con impresora conectada.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchStatus()}
          disabled={loading}
          className={cn(
            'inline-flex h-9 items-center gap-2 rounded-full bg-surface-subtle px-4 text-xs font-semibold text-text-primary hover:bg-primary-soft disabled:opacity-50',
            actionMotionClass,
          )}
        >
          <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Actualizar
        </button>
      </div>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {loading ? (
            <SkeletonBone className="h-7 w-56 rounded-full" />
          ) : onlineBridge ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-500" />
              {`PC en línea · ${onlineBridge.name} · ${activePrinter}`}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-amber-500" />
              PC de oficina desconectada
            </span>
          )}
        </div>

        <ToggleRow
          id="web-send-to-office-pc"
          label="Enviar impresiones de esta web a la PC de oficina"
          description="Los teléfonos envían directo; aquí es opcional."
          checked={config.webSendToOfficePc}
          onToggle={() => updateConfig({ webSendToOfficePc: !config.webSendToOfficePc })}
        />

        {status && status.recentJobs.length > 0 && (
          <RecentJobsStrip jobs={status.recentJobs} />
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border-soft pt-4">
          <button
            type="button"
            onClick={() => void handleRemoteTestPrint()}
            disabled={testBusy}
            className={cn(
              'inline-flex h-10 items-center gap-2 rounded-full bg-action-primary px-5 text-xs font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50',
              actionMotionClass,
            )}
          >
            <Printer className="size-4" aria-hidden="true" />
            {testBusy ? 'Enviando…' : 'Imprimir prueba en PC'}
          </button>
        </div>
      </div>
    </Card>
  );
}

export function DesktopPrinterCard() {
  const hasBridge = useSyncExternalStore(subscribeNoop, hasTauriPrinterBridge, () => false);
  if (!hasBridge) return <WebRemotePrintCardContent />;
  return <DesktopPrinterCardContent />;
}
