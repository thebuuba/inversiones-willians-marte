'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  CalendarDays,
  Check,
  Loader2,
  MessageCircle,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  DEFAULT_WHATSAPP_TEMPLATES,
  getDominicanHolidays,
  mergeWhatsAppTemplates,
  type WhatsAppTemplateKey,
  type WhatsAppTemplates,
} from '@inversiones/shared';
import { updateSettings, type SystemHoliday, type SystemSettings } from '@/lib/api/settings';
import { clearWhatsAppSettingsCache } from '@/lib/whatsapp-smart';
import { invalidateAfterSettingsMutation } from '@/lib/cache-invalidation';
import { writeClientCache } from '@/lib/client-cache';
import { toast } from '@/lib/toast';
import { Card } from '@/components/ui/card';
import { polymetTextareaClass } from '@/components/ui/polymet-form-primitives';
import { actionMotionClass } from '@/components/ui/visual-system';
import { cn } from '@/lib/utils';

const TEMPLATE_FIELDS: ReadonlyArray<{
  key: WhatsAppTemplateKey;
  label: string;
}> = [
  { key: 'upcoming_reminder', label: 'Recordatorio próximo' },
  { key: 'overdue_notice', label: 'Aviso de atraso' },
  { key: 'payment_receipt', label: 'Recibo de pago' },
  { key: 'account_statement', label: 'Estado de cuenta' },
];

const PLACEHOLDERS = [
  '{cliente}',
  '{prestamo}',
  '{monto}',
  '{fecha}',
  '{balance}',
  '{dias_atraso}',
  '{empresa}',
] as const;

const holidayInputClass =
  'h-11 w-full rounded-xl border border-transparent bg-surface-subtle px-3.5 text-sm font-medium text-text-primary outline-none transition focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15 disabled:opacity-60 tabular-nums';

function normalizeIsoDate(value: string): string | null {
  const trimmed = String(value ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function extractCustomHolidays(
  holidays: SystemHoliday[] | null | undefined,
  officialDates: Set<string>,
): string[] {
  if (!Array.isArray(holidays)) return [];
  const unique = new Set<string>();
  for (const entry of holidays) {
    const raw =
      typeof entry === 'string'
        ? entry
        : entry && typeof entry === 'object'
          ? entry.date
          : '';
    const iso = normalizeIsoDate(raw);
    if (iso && !officialDates.has(iso)) unique.add(iso);
  }
  return [...unique].sort((a, b) => a.localeCompare(b));
}

function formatHolidayShortDate(iso: string): string {
  const date = new Date(`${iso}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('es-DO', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

interface WhatsAppHolidaysCardProps {
  settings: SystemSettings;
  onUpdated: (settings: SystemSettings) => void;
}

export function WhatsAppHolidaysCard({ settings, onUpdated }: WhatsAppHolidaysCardProps) {
  const currentYear = new Date().getFullYear();
  const officialHolidays = useMemo(() => getDominicanHolidays(currentYear), [currentYear]);
  const officialDates = useMemo(
    () => new Set(officialHolidays.map((holiday) => holiday.date)),
    [officialHolidays],
  );

  const serverTemplates = useMemo(
    () => mergeWhatsAppTemplates(settings.whatsappTemplates),
    [settings.whatsappTemplates],
  );
  const serverTemplatesSignature = JSON.stringify(serverTemplates);
  const [templates, setTemplates] = useState<WhatsAppTemplates>(() => serverTemplates);
  const appliedTemplatesSignature = useRef(serverTemplatesSignature);

  const serverCustomHolidays = useMemo(
    () => extractCustomHolidays(settings.holidays, officialDates),
    [settings.holidays, officialDates],
  );
  const serverHolidaysSignature = JSON.stringify(serverCustomHolidays);
  const [customHolidays, setCustomHolidays] = useState<string[]>(() => serverCustomHolidays);
  const appliedHolidaysSignature = useRef(serverHolidaysSignature);

  useEffect(() => {
    if (appliedTemplatesSignature.current === serverTemplatesSignature) return;
    appliedTemplatesSignature.current = serverTemplatesSignature;
    setTemplates(serverTemplates);
  }, [serverTemplates, serverTemplatesSignature]);

  useEffect(() => {
    if (appliedHolidaysSignature.current === serverHolidaysSignature) return;
    appliedHolidaysSignature.current = serverHolidaysSignature;
    setCustomHolidays(serverCustomHolidays);
  }, [serverCustomHolidays, serverHolidaysSignature]);

  const [activeTemplate, setActiveTemplate] = useState<WhatsAppTemplateKey>('upcoming_reminder');
  const textareaRefs = useRef<Partial<Record<WhatsAppTemplateKey, HTMLTextAreaElement | null>>>(
    {},
  );
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [holidayError, setHolidayError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const activeTemplateLabel =
    TEMPLATE_FIELDS.find((field) => field.key === activeTemplate)?.label ?? '';

  function insertPlaceholder(token: string) {
    const key = activeTemplate;
    const textarea = textareaRefs.current[key];
    const current = templates[key] ?? '';
    const start = textarea ? textarea.selectionStart : current.length;
    const end = textarea ? textarea.selectionEnd : current.length;
    const next = `${current.slice(0, start)}${token}${current.slice(end)}`;
    setTemplates((prev) => ({ ...prev, [key]: next }));
    window.requestAnimationFrame(() => {
      const element = textareaRefs.current[key];
      if (!element) return;
      element.focus();
      const position = start + token.length;
      element.setSelectionRange(position, position);
    });
  }

  function restoreDefaultTemplates() {
    setTemplates({ ...DEFAULT_WHATSAPP_TEMPLATES });
    setSaveError('');
    toast.info(
      'Plantillas restauradas a los valores predeterminados. Guarda los cambios para aplicarlas.',
    );
  }

  function handleAddHoliday(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const iso = normalizeIsoDate(newHolidayDate);
    if (!iso) {
      setHolidayError('Selecciona una fecha válida con formato YYYY-MM-DD.');
      return;
    }
    if (officialDates.has(iso)) {
      setHolidayError('Esa fecha ya es un feriado oficial de República Dominicana.');
      return;
    }
    if (customHolidays.includes(iso)) {
      setHolidayError('Esa fecha ya está agregada como día no laborable.');
      return;
    }
    setCustomHolidays((prev) => [...prev, iso].sort((a, b) => a.localeCompare(b)));
    setNewHolidayDate('');
    setHolidayError('');
  }

  function removeCustomHoliday(iso: string) {
    setCustomHolidays((prev) => prev.filter((date) => date !== iso));
    setHolidayError('');
  }

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setSaveError('');
    try {
      const saved = await updateSettings({
        whatsappTemplates: templates,
        holidays: customHolidays,
      });
      clearWhatsAppSettingsCache();
      invalidateAfterSettingsMutation();
      writeClientCache('settings', saved, 60_000);
      onUpdated(saved);
      toast.success('Plantillas de WhatsApp y feriados actualizados.');
    } catch {
      setSaveError('No pudimos guardar las plantillas y los feriados. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="rounded-panel border border-border-soft/70 bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
      <section aria-labelledby="whatsapp-templates-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <MessageCircle className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="whatsapp-templates-heading"
                className="text-[15px] font-bold text-text-primary"
              >
                Plantillas de WhatsApp
              </h2>
              <p className="mt-0.5 text-xs text-text-muted">
                Mensajes automáticos con variables entre llaves.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={restoreDefaultTemplates}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-3.5 text-xs font-semibold text-text-secondary hover:bg-card hover:text-text-primary disabled:opacity-50',
              actionMotionClass,
            )}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Restaurar predeterminadas
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-border-soft bg-surface-subtle/50 p-3.5">
          <p className="text-[11px] font-semibold text-text-secondary">
            Variables disponibles{' '}
            <span className="font-medium text-text-muted">
              · clic para insertar en «{activeTemplateLabel}»
            </span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {PLACEHOLDERS.map((token) => (
              <button
                key={token}
                type="button"
                disabled={saving}
                aria-label={`Insertar ${token}`}
                onClick={() => insertPlaceholder(token)}
                className={cn(
                  'rounded-full border border-primary-border bg-primary-soft px-3 py-1 text-xs font-semibold text-primary hover:bg-primary-border/60 disabled:opacity-50 tabular-nums',
                  actionMotionClass,
                )}
              >
                {token}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {TEMPLATE_FIELDS.map((field) => (
            <label key={field.key} className="block space-y-1.5">
              <span className="flex items-center justify-between gap-2 text-xs font-semibold text-text-secondary">
                <span>{field.label}</span>
                <span className="font-mono text-[10px] font-medium text-text-muted">
                  {field.key}
                </span>
              </span>
              <textarea
                ref={(element) => {
                  textareaRefs.current[field.key] = element;
                }}
                aria-label={field.label}
                disabled={saving}
                value={templates[field.key] ?? ''}
                onFocus={() => setActiveTemplate(field.key)}
                onChange={(event) => {
                  const value = event.target.value;
                  setTemplates((prev) => ({ ...prev, [field.key]: value }));
                  setSaveError('');
                }}
                className={cn(
                  polymetTextareaClass,
                  'min-h-[128px] text-xs leading-5 disabled:opacity-60',
                )}
              />
            </label>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="dominican-holidays-heading"
        className="mt-6 border-t border-border-soft pt-6"
      >
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
            <CalendarDays className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="dominican-holidays-heading" className="text-[15px] font-bold text-text-primary">
              Feriados y días no laborables (RD)
            </h2>
            <p className="mt-0.5 text-xs text-text-muted">
              Feriados oficiales de {currentYear} y fechas personalizadas que se evitan al calcular
              vencimientos.
            </p>
          </div>
        </div>

        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
            Feriados oficiales {currentYear}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {officialHolidays.map((holiday) => (
              <span
                key={holiday.date}
                className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-3 py-1.5 text-xs text-text-secondary"
              >
                <span className="font-semibold text-text-primary tabular-nums">
                  {formatHolidayShortDate(holiday.date)}
                </span>
                <span>{holiday.name}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
            Fechas personalizadas
          </p>
          {customHolidays.length === 0 ? (
            <p className="mt-2 text-xs text-text-muted">
              No hay fechas personalizadas agregadas.
            </p>
          ) : (
            <ul aria-label="Fechas personalizadas" className="mt-2 flex flex-wrap gap-2">
              {customHolidays.map((date) => (
                <li key={date}>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-border bg-primary-soft py-1 pl-3 pr-1.5 text-xs font-semibold text-primary tabular-nums">
                    {date}
                    <button
                      type="button"
                      disabled={saving}
                      aria-label={`Quitar ${date}`}
                      onClick={() => removeCustomHoliday(date)}
                      className={cn(
                        'flex size-5 items-center justify-center rounded-full text-primary hover:bg-card hover:text-state-danger disabled:opacity-50',
                        actionMotionClass,
                      )}
                    >
                      <X className="size-3" aria-hidden="true" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={handleAddHoliday}>
          <label className="block w-full max-w-[220px] space-y-1.5">
            <span className="block text-xs font-semibold text-text-secondary">
              Agregar fecha (YYYY-MM-DD)
            </span>
            <input
              type="date"
              required
              disabled={saving}
              value={newHolidayDate}
              onChange={(event) => {
                setNewHolidayDate(event.target.value);
                setHolidayError('');
              }}
              className={holidayInputClass}
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className={cn(
              'inline-flex h-11 items-center gap-1.5 rounded-full border border-primary-border bg-primary-soft px-4 text-xs font-semibold text-primary hover:bg-primary-border/60 disabled:opacity-50',
              actionMotionClass,
            )}
          >
            <Plus className="size-4" aria-hidden="true" />
            Agregar fecha
          </button>
        </form>

        {holidayError ? (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger"
          >
            {holidayError}
          </p>
        ) : null}
      </section>

      {saveError ? (
        <p
          role="alert"
          className="mt-5 rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger"
        >
          {saveError}
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-border-soft pt-5">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className={cn(
            'inline-flex h-10 items-center justify-center gap-2 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground shadow-action hover:bg-action-primary-hover disabled:opacity-60',
            actionMotionClass,
          )}
        >
          {saving ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="size-4" aria-hidden="true" />
          )}
          {saving ? 'Guardando...' : 'Guardar cambios'}
        </button>
      </div>
    </Card>
  );
}
