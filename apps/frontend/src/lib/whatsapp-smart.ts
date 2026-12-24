import {
  DEFAULT_WHATSAPP_TEMPLATES,
  buildWhatsAppUrl,
  mergeWhatsAppTemplates,
  renderWhatsAppTemplate,
  type WhatsAppTemplateKey,
  type WhatsAppTemplates,
} from '@inversiones/shared';
import type { SystemSettings } from './api/settings.ts';
import { getSettings } from './api/settings.ts';
import { formatDop } from './currency.ts';

export interface SmartWhatsAppSettings {
  companyName?: string | null;
  whatsappTemplates?: Partial<WhatsAppTemplates> | null;
}

export interface WhatsAppMessageResult {
  text: string;
  url: string | null;
}

const SETTINGS_CACHE_TTL_MS = 5 * 60 * 1000;

interface CachedSettings {
  value: SmartWhatsAppSettings;
  fetchedAt: number;
}

let settingsCache: CachedSettings | null = null;
let pendingSettingsRequest: Promise<SmartWhatsAppSettings> | null = null;

function normalizeSettings(settings?: SmartWhatsAppSettings | null): {
  companyName: string;
  templates: WhatsAppTemplates;
} {
  return {
    companyName: settings?.companyName?.trim() || 'Inversiones Willians Marte',
    templates: mergeWhatsAppTemplates(settings?.whatsappTemplates ?? null),
  };
}

/** Seeds the in-memory cache without hitting the network. */
export function primeWhatsAppSettings(settings: SmartWhatsAppSettings): void {
  settingsCache = { value: settings, fetchedAt: Date.now() };
}

export function clearWhatsAppSettingsCache(): void {
  settingsCache = null;
  pendingSettingsRequest = null;
}

export async function loadWhatsAppSettings(forceRefresh = false): Promise<SmartWhatsAppSettings> {
  if (!forceRefresh && settingsCache && Date.now() - settingsCache.fetchedAt < SETTINGS_CACHE_TTL_MS) {
    return settingsCache.value;
  }

  if (!forceRefresh && pendingSettingsRequest) {
    return pendingSettingsRequest;
  }

  const request = getSettings()
    .then((settings: SystemSettings) => {
      const next: SmartWhatsAppSettings = {
        companyName: settings?.companyName ?? null,
        whatsappTemplates: settings?.whatsappTemplates ?? null,
      };
      settingsCache = { value: next, fetchedAt: Date.now() };
      return next;
    })
    .catch(() => {
      const fallback = settingsCache?.value ?? {};
      settingsCache = { value: fallback, fetchedAt: Date.now() };
      return fallback;
    })
    .finally(() => {
      pendingSettingsRequest = null;
    });

  pendingSettingsRequest = request;
  return request;
}

async function resolveSettings(
  override?: SmartWhatsAppSettings | null,
): Promise<{ companyName: string; templates: WhatsAppTemplates }> {
  if (override) {
    return normalizeSettings(override);
  }
  const loaded = await loadWhatsAppSettings();
  return normalizeSettings(loaded);
}

const MONTHS_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

function buildDominicanDateParts(
  year: number,
  month: number,
  day: number,
): string {
  if (month < 1 || month > 12 || day < 1 || day > 31) return '—';
  return `${day} de ${MONTHS_ES[month - 1]} de ${year}`;
}

/** Formats a date as `15 de diciembre de 2026` in Dominican Republic local time. */
export function formatDominicanDate(value?: string | Date | null, fallback = '—'): string {
  if (value === null || value === undefined || value === '') return fallback;
  try {
    if (typeof value === 'string') {
      const plain = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(value.trim());
      if (plain) {
        // ISO dates without zone should not shift by timezone.
        if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
          return buildDominicanDateParts(Number(plain[1]), Number(plain[2]), Number(plain[3]));
        }
      }
    }
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return fallback;
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Santo_Domingo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
    return buildDominicanDateParts(Number(get('year')), Number(get('month')), Number(get('day')));
  } catch {
    return fallback;
  }
}

function formatWhatsAppMoney(value?: number | null): string {
  const numeric = Number(value);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  const cents = Math.round(safe * 100);
  const hasDecimals = Math.abs(cents) % 100 !== 0;
  return formatDop(safe, { decimals: hasDecimals ? 2 : 0 });
}

function renderMessage(
  key: WhatsAppTemplateKey,
  variables: Record<string, string | number | null | undefined>,
  settings: { companyName: string; templates: WhatsAppTemplates },
): string {
  const template =
    settings.templates[key]?.trim() || DEFAULT_WHATSAPP_TEMPLATES[key];
  return renderWhatsAppTemplate(template, {
    empresa: settings.companyName,
    ...variables,
  });
}

function buildResult(phone: string | null | undefined, text: string): WhatsAppMessageResult {
  return { text, url: buildWhatsAppUrl(phone, text) };
}

export interface ReminderWhatsAppParams {
  phone?: string | null;
  clientName: string;
  loanNumber: number | string;
  amount: number;
  balance?: number | null;
  dueDate?: string | Date | null;
  overdueDays?: number | null;
  settings?: SmartWhatsAppSettings | null;
}

export async function buildReminderWhatsApp(
  params: ReminderWhatsAppParams,
): Promise<WhatsAppMessageResult> {
  const settings = await resolveSettings(params.settings);
  const overdueDays = Math.max(0, Math.floor(Number(params.overdueDays) || 0));
  const clientName = params.clientName?.trim() || 'Cliente';
  const dueDateLabel = formatDominicanDate(params.dueDate);
  if (overdueDays > 0) {
    const text = renderMessage(
      'overdue_notice',
      {
        cliente: clientName,
        prestamo: params.loanNumber,
        monto: formatWhatsAppMoney(params.amount),
        dias_atraso: overdueDays,
        balance: formatWhatsAppMoney(params.balance ?? params.amount),
        fecha: dueDateLabel,
      },
      settings,
    );
    return buildResult(params.phone, text);
  }

  const text = renderMessage(
    'upcoming_reminder',
    {
      cliente: clientName,
      prestamo: params.loanNumber,
      monto: formatWhatsAppMoney(params.amount),
      fecha: dueDateLabel,
      balance: formatWhatsAppMoney(params.balance ?? params.amount),
      dias_atraso: 0,
    },
    settings,
  );
  return buildResult(params.phone, text);
}

export interface PaymentReceiptWhatsAppParams {
  phone?: string | null;
  clientName: string;
  receiptNumber: number | string;
  loanNumber: number | string;
  amount: number;
  paymentMethod?: string | null;
  paymentDate?: string | Date | null;
  balance?: number | null;
  remainingBalance?: number | null;
  settings?: SmartWhatsAppSettings | null;
}

export async function buildPaymentReceiptWhatsApp(
  params: PaymentReceiptWhatsAppParams,
): Promise<WhatsAppMessageResult> {
  const settings = await resolveSettings(params.settings);
  const text = renderMessage(
    'payment_receipt',
    {
      cliente: params.clientName?.trim() || 'Cliente',
      recibo: params.receiptNumber,
      prestamo: params.loanNumber,
      monto: formatWhatsAppMoney(params.amount),
      metodo: params.paymentMethod?.trim() || 'Efectivo',
      fecha: formatDominicanDate(params.paymentDate ?? new Date()),
      balance: formatWhatsAppMoney(params.remainingBalance ?? params.balance ?? 0),
    },
    settings,
  );
  return buildResult(params.phone, text);
}

export interface AccountStatementWhatsAppParams {
  phone?: string | null;
  clientName: string;
  loanNumber: number | string;
  balance: number;
  installmentAmount?: number | null;
  nextDueDate?: string | Date | null;
  dueDate?: string | Date | null;
  overdueAmount?: number | null;
  amountDue?: number | null;
  settings?: SmartWhatsAppSettings | null;
}

export async function buildAccountStatementWhatsApp(
  params: AccountStatementWhatsAppParams,
): Promise<WhatsAppMessageResult> {
  const settings = await resolveSettings(params.settings);
  const installmentAmount = params.installmentAmount ?? params.amountDue ?? params.overdueAmount ?? 0;
  const dueAmount = params.amountDue ?? params.overdueAmount ?? installmentAmount;
  const text = renderMessage(
    'account_statement',
    {
      cliente: params.clientName?.trim() || 'Cliente',
      prestamo: params.loanNumber,
      balance: formatWhatsAppMoney(params.balance),
      cuota: formatWhatsAppMoney(installmentAmount),
      fecha: formatDominicanDate(params.nextDueDate ?? params.dueDate),
      monto: formatWhatsAppMoney(dueAmount),
    },
    settings,
  );
  return buildResult(params.phone, text);
}

/**
 * Opens a WhatsApp URL in a new tab safely, preventing opener access.
 * Returns false when running without a DOM or when the URL is not http(s).
 */
export function openWhatsAppLink(url: string): boolean {
  if (typeof window === 'undefined' || typeof window.open !== 'function') return false;
  const trimmed = String(url ?? '').trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  window.open(trimmed, '_blank', 'noopener,noreferrer');
  return true;
}
