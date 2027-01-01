import { dismissToast, showToast } from './toast';

export interface DesktopPrinter {
  name: string;
  isDefault: boolean;
}

export interface DesktopPrinterConfig {
  directPrint: boolean;
  receiptPrinter: string;
  documentPrinter: string;
  openCashDrawerOnReceipt: boolean;
  remotePrintServer: boolean;
  bridgeName: string;
  bridgeId: string;
  webSendToOfficePc: boolean;
}

export interface SilentPrintRequest {
  format: 'pdf' | 'png';
  dataBase64: string;
  printerName?: string | null;
  jobTitle?: string;
  paperWidthMm?: number;
  paperHeightMm?: number;
  landscape?: boolean;
}

export interface SilentPrintResult {
  printer: string;
  jobId: string | null;
}

export interface PrintToast {
  id: number;
  tone: 'info' | 'success' | 'error';
  message: string;
}

export const DESKTOP_PRINTER_CONFIG_KEY = 'iwm:desktop-printer-config';
export const DESKTOP_PRINTER_CONFIG_CHANGED_EVENT = 'iwm:desktop-printer-config-changed';

export const DEFAULT_DESKTOP_PRINTER_CONFIG: DesktopPrinterConfig = {
  directPrint: true,
  receiptPrinter: '',
  documentPrinter: '',
  openCashDrawerOnReceipt: false,
  remotePrintServer: true,
  bridgeName: 'PC Oficina',
  bridgeId: '',
  webSendToOfficePc: false,
};

const TOAST_CLEAR_MS: Record<PrintToast['tone'], number> = {
  info: 8000,
  success: 3200,
  error: 3200,
};

interface TauriCoreBridge {
  core?: {
    invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
}

function getTauriBridge(): TauriCoreBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { __TAURI__?: TauriCoreBridge }).__TAURI__;
  return candidate && typeof candidate === 'object' ? candidate : null;
}

export function hasTauriPrinterBridge(): boolean {
  return typeof getTauriBridge()?.core?.invoke === 'function';
}

function generateBridgeId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const randomPart = () => Math.random().toString(16).slice(2, 10);
  return `bridge-${Date.now().toString(16)}-${randomPart()}-${randomPart()}`;
}

function normalizeConfig(raw: unknown): DesktopPrinterConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_DESKTOP_PRINTER_CONFIG };
  }
  const data = raw as Record<string, unknown>;
  const trimmedBridgeName = typeof data.bridgeName === 'string' ? data.bridgeName.trim() : '';
  return {
    directPrint:
      typeof data.directPrint === 'boolean'
        ? data.directPrint
        : DEFAULT_DESKTOP_PRINTER_CONFIG.directPrint,
    receiptPrinter: typeof data.receiptPrinter === 'string' ? data.receiptPrinter.trim() : '',
    documentPrinter: typeof data.documentPrinter === 'string' ? data.documentPrinter.trim() : '',
    openCashDrawerOnReceipt:
      typeof data.openCashDrawerOnReceipt === 'boolean'
        ? data.openCashDrawerOnReceipt
        : DEFAULT_DESKTOP_PRINTER_CONFIG.openCashDrawerOnReceipt,
    remotePrintServer:
      typeof data.remotePrintServer === 'boolean'
        ? data.remotePrintServer
        : DEFAULT_DESKTOP_PRINTER_CONFIG.remotePrintServer,
    bridgeName: trimmedBridgeName || DEFAULT_DESKTOP_PRINTER_CONFIG.bridgeName,
    bridgeId: typeof data.bridgeId === 'string' ? data.bridgeId.trim() : '',
    webSendToOfficePc:
      typeof data.webSendToOfficePc === 'boolean'
        ? data.webSendToOfficePc
        : DEFAULT_DESKTOP_PRINTER_CONFIG.webSendToOfficePc,
  };
}

export function getDesktopPrinterConfig(): DesktopPrinterConfig {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return { ...DEFAULT_DESKTOP_PRINTER_CONFIG };
  }
  try {
    const stored = window.localStorage.getItem(DESKTOP_PRINTER_CONFIG_KEY);
    if (!stored) return { ...DEFAULT_DESKTOP_PRINTER_CONFIG };
    return normalizeConfig(JSON.parse(stored));
  } catch {
    return { ...DEFAULT_DESKTOP_PRINTER_CONFIG };
  }
}

export function saveDesktopPrinterConfig(
  patch: Partial<DesktopPrinterConfig>,
): DesktopPrinterConfig {
  const next = normalizeConfig({
    ...getDesktopPrinterConfig(),
    ...patch,
  });
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(DESKTOP_PRINTER_CONFIG_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota or private-mode errors and return normalized config.
    }
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    const event =
      typeof CustomEvent === 'function'
        ? new CustomEvent(DESKTOP_PRINTER_CONFIG_CHANGED_EVENT, { detail: next })
        : new Event(DESKTOP_PRINTER_CONFIG_CHANGED_EVENT);
    window.dispatchEvent(event);
  }
  return next;
}

export function ensureDesktopBridgeId(): string {
  const current = getDesktopPrinterConfig();
  if (current.bridgeId) return current.bridgeId;
  const generated = generateBridgeId();
  return saveDesktopPrinterConfig({ bridgeId: generated }).bridgeId;
}

export async function listDesktopPrinters(): Promise<DesktopPrinter[]> {
  const invoke = getTauriBridge()?.core?.invoke;
  if (typeof invoke !== 'function') {
    throw new Error('La impresión directa solo está disponible en la app de escritorio.');
  }
  const raw = await invoke<unknown>('list_desktop_printers');
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      name: typeof item.name === 'string' ? item.name.trim() : '',
      isDefault: Boolean(item.isDefault),
    }))
    .filter((printer) => printer.name.length > 0);
}

export async function printSilentDesktop(
  request: SilentPrintRequest,
): Promise<SilentPrintResult> {
  const invoke = getTauriBridge()?.core?.invoke;
  if (typeof invoke !== 'function') {
    throw new Error('La impresión directa solo está disponible en la app de escritorio.');
  }
  return invoke<SilentPrintResult>('print_silent', { request });
}

export async function openDesktopCashDrawer(printerName?: string | null): Promise<string> {
  const invoke = getTauriBridge()?.core?.invoke;
  if (typeof invoke !== 'function') {
    throw new Error('El control de cajón de caja solo está disponible en la app de escritorio.');
  }
  const normalized = typeof printerName === 'string' ? printerName.trim() : '';
  return invoke<string>('open_cash_drawer', { printerName: normalized || null });
}

type PrintToastListener = (toast: PrintToast | null) => void;

let nextToastId = 1;
let currentToast: PrintToast | null = null;
let toastClearTimer: ReturnType<typeof setTimeout> | null = null;
const toastListeners = new Set<PrintToastListener>();

function notifyToastListeners(): void {
  toastListeners.forEach((listener) => {
    listener(currentToast);
  });
}

export function clearPrintToast(): void {
  if (toastClearTimer !== null) {
    clearTimeout(toastClearTimer);
    toastClearTimer = null;
  }
  dismissToast('desktop-print');
  if (currentToast === null) return;
  currentToast = null;
  notifyToastListeners();
}

export function emitPrintToast(tone: PrintToast['tone'], message: string): void {
  if (toastClearTimer !== null) {
    clearTimeout(toastClearTimer);
    toastClearTimer = null;
  }
  currentToast = {
    id: nextToastId++,
    tone,
    message,
  };
  notifyToastListeners();
  showToast(tone, message, {
    id: 'desktop-print',
    icon: 'printer',
    durationMs: TOAST_CLEAR_MS[tone],
  });

  toastClearTimer = setTimeout(() => {
    toastClearTimer = null;
    currentToast = null;
    notifyToastListeners();
  }, TOAST_CLEAR_MS[tone]);
}

export function subscribePrintToast(listener: PrintToastListener): () => void {
  toastListeners.add(listener);
  if (currentToast !== null) {
    listener(currentToast);
  }
  return () => {
    toastListeners.delete(listener);
  };
}
