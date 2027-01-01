'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import {
  DESKTOP_PRINTER_CONFIG_CHANGED_EVENT,
  DESKTOP_PRINTER_CONFIG_KEY,
  ensureDesktopBridgeId,
  getDesktopPrinterConfig,
  hasTauriPrinterBridge,
  type DesktopPrinterConfig,
} from '@/lib/desktop-printer';
import { printHtmlSilentlyForRemoteJob } from '@/lib/print-document';
import {
  completeRemotePrintJob,
  failRemotePrintJob,
  pollRemotePrintJobs,
  type PrintJobSourceDevice,
} from '@/lib/print-jobs-api';
import { toast } from '@/lib/toast';

const POLL_INTERVAL_MS = 2_500;
const ERROR_BACKOFF_MS = 8_000;

function formatSourceDeviceLabel(sourceDevice: PrintJobSourceDevice | string): string {
  if (sourceDevice === 'IOS') return 'iPhone';
  if (sourceDevice === 'ANDROID') return 'Android';
  if (sourceDevice === 'WEB') return 'Web';
  return sourceDevice;
}

export function DesktopPrintBridge() {
  const { user, token, loading } = useAuth();
  const authenticated = Boolean(user && token && !loading);
  const [config, setConfig] = useState<DesktopPrinterConfig>(() => getDesktopPrinterConfig());

  useEffect(() => {
    const syncConfig = () => {
      setConfig(getDesktopPrinterConfig());
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === DESKTOP_PRINTER_CONFIG_KEY) {
        syncConfig();
      }
    };
    syncConfig();
    window.addEventListener(DESKTOP_PRINTER_CONFIG_CHANGED_EVENT, syncConfig);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(DESKTOP_PRINTER_CONFIG_CHANGED_EVENT, syncConfig);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useEffect(() => {
    if (!authenticated || !hasTauriPrinterBridge() || !config.remotePrintServer) {
      return;
    }

    const bridgeId = ensureDesktopBridgeId();
    const bridgeName = config.bridgeName.trim() || 'PC Oficina';
    const receiptPrinter = config.receiptPrinter.trim() || null;
    const documentPrinter = config.documentPrinter.trim() || null;

    let active = true;
    let inFlight = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

    const clearTimer = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    };

    const schedule = (delayMs: number) => {
      if (!active) return;
      clearTimer();
      timer = setTimeout(() => {
        void pollOnce();
      }, delayMs);
    };

    const pollOnce = async () => {
      if (!active || inFlight) return;
      if (!isOnline()) {
        schedule(POLL_INTERVAL_MS);
        return;
      }

      inFlight = true;
      let nextDelay = POLL_INTERVAL_MS;
      try {
        const result = await pollRemotePrintJobs({
          bridgeId,
          name: bridgeName,
          receiptPrinter,
          documentPrinter,
          maxJobs: 5,
        });

        const jobs = Array.isArray(result?.jobs) ? result.jobs : [];
        for (const job of jobs) {
          if (!active) break;
          const deviceLabel = formatSourceDeviceLabel(job.sourceDevice);
          try {
            const printed = await printHtmlSilentlyForRemoteJob(job.html, {
              title: job.title,
              kind: job.kind,
            });
            await completeRemotePrintJob(job.id, {
              printerName: printed.printer,
              bridgeId,
            });
            toast.success(`Impreso desde ${deviceLabel}: ${job.title}`, {
              icon: 'printer',
            });
          } catch (error) {
            const errorMessage =
              error instanceof Error && error.message.trim()
                ? error.message.trim()
                : 'No se pudo imprimir el trabajo remoto.';
            await failRemotePrintJob(job.id, {
              errorMessage,
              bridgeId,
            }).catch(() => undefined);
            toast.error(`Error imprimiendo ${job.title}`, {
              icon: 'printer',
            });
          }
        }
      } catch {
        nextDelay = ERROR_BACKOFF_MS;
      } finally {
        inFlight = false;
        schedule(nextDelay);
      }
    };

    const handleOnline = () => {
      clearTimer();
      void pollOnce();
    };

    void pollOnce();
    window.addEventListener('online', handleOnline);

    return () => {
      active = false;
      clearTimer();
      window.removeEventListener('online', handleOnline);
    };
  }, [
    authenticated,
    config.bridgeName,
    config.documentPrinter,
    config.receiptPrinter,
    config.remotePrintServer,
  ]);

  return null;
}
