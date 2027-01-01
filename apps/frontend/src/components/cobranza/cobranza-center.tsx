'use client';

import { SkeletonBone, TableRowSkeleton } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Landmark,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingDown,
  X,
} from 'lucide-react';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import {
  getCollectionCenter,
  type CollectionCenterAlert,
  type CollectionCenterQueueItem,
} from '@/lib/api/dashboard';
import {
  createCollectionInteraction,
  unmarkLoanManagedToday,
} from '@/lib/api/collection-interactions';
import { toast } from '@/lib/toast';
import { todayInOffice } from '@/components/cash/cash-utils';
import { usePermissions } from '@/lib/use-permissions';
import { formatDop } from '@/lib/currency';
import {
  buildReminderWhatsApp,
  loadWhatsAppSettings,
  openWhatsAppLink,
} from '@/lib/whatsapp-smart';
import { invalidateCachePrefix, useClientCache } from '@/lib/use-client-cache';
import { cn } from '@/lib/utils';
import { useEscapeKey } from '@/lib/use-keyboard-shortcuts';
import { PunctualityRing } from '@/components/ui/punctuality-ring';
import { PromiseDialog } from './promise-dialog';
import { AgendaTasksPanel } from './agenda-tasks-panel';
import { VisitRoutePanel } from './visit-route-panel';
import { actionMotionClass } from '@/components/ui/visual-system';

const avatarPalettes = [
  'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  'bg-violet-500/12 text-violet-700 dark:text-violet-300',
  'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  'bg-blue-500/12 text-blue-700 dark:text-blue-300',
];

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || 'CL';
}

function formatCompactMoney(amount: number) {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (amount >= 1_000) return `${Math.round(amount / 1_000)}K`;
  return String(Math.round(amount));
}

function normalizeSearchText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function hasContactablePhone(phone: string | null | undefined) {
  const digits = phone?.replace(/\D/g, '') ?? '';
  return digits.length >= 10;
}

const LAST_CONTACT_RESULT_LABELS: Record<string, string> = {
  CONTACTED: 'Contactado',
  NO_ANSWER: 'No contestó',
  PAYMENT_PROMISE: 'Promesa',
  EXTENSION_REQUEST: 'Pidió prórroga',
  REFUSED: 'Se negó',
  WRONG_NUMBER: 'Número incorrecto',
  DISPUTE: 'En desacuerdo',
  OTHER: 'Gestionado',
};

function describeLastContact(
  result: string | null | undefined,
  daysAgo: number | null | undefined,
): string | null {
  if (!result) return null;
  const label = LAST_CONTACT_RESULT_LABELS[result] ?? 'Gestionado';
  if (daysAgo == null || Number.isNaN(daysAgo)) return `Último contacto: ${label}`;
  const when = daysAgo <= 0 ? 'hoy' : `hace ${daysAgo}d`;
  return `Último contacto: ${when} · ${label}`;
}

const QUICK_RESULT_ACTIONS: Array<{
  key: string;
  label: string;
  channel: 'CALL' | 'WHATSAPP';
  result: 'CONTACTED' | 'NO_ANSWER';
  notes: string;
  successMessage: string;
}> = [
  {
    key: 'contacted',
    label: 'Contactado',
    channel: 'CALL',
    result: 'CONTACTED',
    notes: 'Contactado desde Centro de cobranza',
    successMessage: 'Contacto registrado.',
  },
  {
    key: 'no-answer',
    label: 'No contestó',
    channel: 'CALL',
    result: 'NO_ANSWER',
    notes: 'No contestó llamada',
    successMessage: 'Registrado: no contestó.',
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp enviado',
    channel: 'WHATSAPP',
    result: 'CONTACTED',
    notes: 'Recordatorio enviado por WhatsApp',
    successMessage: 'WhatsApp registrado.',
  },
];

async function buildSmartReminderUrl(item: CollectionCenterQueueItem): Promise<string | null> {
  const result = await buildReminderWhatsApp({
    phone: item.phone,
    clientName: item.clientName,
    loanNumber: item.loanNumber,
    amount: item.amount,
    overdueDays: item.daysOverdue,
    dueDate: item.dueDate,
    balance: item.balance,
  });
  return result.url;
}

function useSmartWhatsAppUrls(items: CollectionCenterQueueItem[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (items.length === 0) return;
    let active = true;
    void (async () => {
      await loadWhatsAppSettings();
      const pairs = await Promise.all(
        items.map(async (item) => {
          const url = await buildSmartReminderUrl(item);
          return [item.loanId, url] as const;
        }),
      );
      if (!active) return;
      const next: Record<string, string> = {};
      for (const [loanId, url] of pairs) {
        if (url) next[loanId] = url;
      }
      setUrls(next);
    })();
    return () => {
      active = false;
    };
  }, [items]);

  return urls;
}

function MoneyInline({ amount, className }: { amount: number; className?: string }) {
  const formatted = formatDop(amount, { decimals: 0 }).replace(/^RD\$\s*/, '');
  return (
    <span
      className={cn(
        'inline-flex items-baseline whitespace-nowrap font-semibold tracking-tight tabular-nums',
        className,
      )}
    >
      <span className="mr-[0.25em] text-[0.62em] font-medium opacity-60">RD$</span>
      <span className="font-semibold text-text-primary">{formatted}</span>
    </span>
  );
}

function BulkReminderModal({
  items,
  onClose,
}: {
  items: CollectionCenterQueueItem[];
  onClose: () => void;
}) {
  useEscapeKey(onClose);
  const [copied, setCopied] = useState(false);
  const contactable = useMemo(
    () => items.filter((item) => hasContactablePhone(item.phone)),
    [items],
  );
  const whatsAppUrls = useSmartWhatsAppUrls(contactable);

  async function copySummary() {
    const lines = items.map(
      (item) =>
        `• ${item.clientName} (P-${item.loanNumber}): ${formatDop(item.amount, { decimals: 0, space: true })}${item.daysOverdue > 0 ? ` · ${item.daysOverdue}d atraso` : ''} ${item.phone ? `· ${item.phone}` : ''}`,
    );
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-4 backdrop-blur-xs sm:items-center"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-reminder-title"
        className="max-h-[85dvh] w-full max-w-lg overflow-hidden rounded-[1.5rem] border border-border-soft bg-card text-text-primary shadow-modal dark:ring-1 dark:ring-white/5"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border-soft p-5">
          <div>
            <h2 id="bulk-reminder-title" className="text-[15px] font-bold tracking-tight">
              Recordatorios de cobro
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              {contactable.length} cliente(s) con WhatsApp listo para recordar en 1 clic.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="flex size-9 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[52dvh] divide-y divide-border-soft overflow-y-auto px-5">
          {contactable.length === 0 ? (
            <p className="py-10 text-center text-sm text-text-secondary">
              No hay clientes con número telefónico válido en la cola actual.
            </p>
          ) : (
            contactable.map((item) => {
              const waUrl = whatsAppUrls[item.loanId] ?? null;
              return (
                <div key={item.loanId} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-text-primary">
                      {item.clientName}
                    </p>
                    <p className="text-xs text-text-secondary tabular-nums">
                      P-{item.loanNumber} · {formatDop(item.amount, { decimals: 0, space: true })}
                      {item.daysOverdue > 0 ? ` · ${item.daysOverdue}d` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!waUrl}
                    onClick={() => {
                      if (waUrl) openWhatsAppLink(waUrl);
                    }}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-bold text-emerald-700 transition hover:bg-emerald-500/20 disabled:opacity-60 dark:text-emerald-300"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Enviar
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border-soft p-4">
          <button
            type="button"
            onClick={() => void copySummary()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-soft bg-surface-subtle px-3.5 text-xs font-bold text-text-primary transition hover:bg-surface-muted-ui"
          >
            <Copy className="h-3.5 w-3.5" />
            {copied ? 'Resumen copiado' : 'Copiar resumen'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl bg-action-primary px-5 text-xs font-bold text-action-foreground shadow-action hover:bg-action-primary-hover"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}

function EarlyAlertRow({ alert }: { alert: CollectionCenterAlert }) {
  const iconStyle =
    alert.kind === 'DELINQUENCY_RISK'
      ? {
          wrap: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
          Icon: TrendingDown,
        }
      : alert.kind === 'INVESTOR_INTEREST'
        ? {
            wrap: 'bg-violet-500/15 text-violet-600 dark:text-violet-300',
            Icon: Landmark,
          }
        : {
            wrap: 'bg-blue-500/15 text-blue-600 dark:text-blue-300',
            Icon: Calendar,
          };

  const Icon = iconStyle.Icon;

  return (
    <Link
      href={alert.href}
      className="group flex items-start gap-3 rounded-2xl p-2 -mx-2 transition hover:bg-surface-subtle/80"
    >
      <span
        className={cn(
          'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full',
          iconStyle.wrap,
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-text-primary group-hover:text-primary">
          {alert.title}
        </span>
        <span className="block text-xs text-text-muted">
          {alert.detail}
          {alert.kind === 'INVESTOR_INTEREST' && alert.amount != null ? (
            <>
              {' '}
              <strong className="font-semibold text-text-primary tabular-nums">
                ({formatDop(alert.amount, { decimals: 0, space: true })})
              </strong>
            </>
          ) : null}
        </span>
      </span>
    </Link>
  );
}

const SECTION_BATCH = 25;

export function CobranzaCenter({ initialView = 'cola' }: { initialView?: 'cola' | 'agenda' | 'ruta' }) {
  const { can } = usePermissions();
  const canManageCollections = can('collections.manage');
  const [view, setView] = useState<'cola' | 'agenda' | 'ruta'>(initialView);
  const [agendaMounted, setAgendaMounted] = useState(initialView === 'agenda');
  const [visibleBySection, setVisibleBySection] = useState<Record<string, number>>({});
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [promiseItem, setPromiseItem] = useState<CollectionCenterQueueItem | null>(null);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [managedOverrides, setManagedOverrides] = useState<Record<string, boolean>>({});
  const [togglingLoanId, setTogglingLoanId] = useState<string | null>(null);
  const [quickResultLoanId, setQuickResultLoanId] = useState<string | null>(null);
  const quickResultRef = useRef<HTMLDivElement | null>(null);
  const [localLastContactOverrides, setLocalLastContactOverrides] = useState<
    Record<string, { result: string; daysAgo: number }>
  >({});
  const [portfolioFilter, setPortfolioFilter] = useState('ALL');
  const [cardFilter, setCardFilter] = useState<'ALL' | 'NO_CARD' | 'WITH_CARD'>('ALL');
  const [onlyUnmanaged, setOnlyUnmanaged] = useState(false);
  const [onlyPromises, setOnlyPromises] = useState(false);
  const [hideFuturePromises, setHideFuturePromises] = useState(false);
  const [onlyEscalation, setOnlyEscalation] = useState(false);

  const { data, loading, error, retry } = useClientCache(
    'cobranza:center',
    getCollectionCenter,
    300_000,
    'No se pudo cargar el centro de cobranza.',
  );

  const initialLoading = loading && !data;

  const isItemManaged = (item: CollectionCenterQueueItem) =>
    managedOverrides[item.loanId] ?? item.managedToday;

  useEscapeKey(() => setQuickResultLoanId(null), quickResultLoanId !== null);

  useEffect(() => {
    if (!quickResultLoanId) return;
    const handleOutside = (event: MouseEvent) => {
      if (!quickResultRef.current?.contains(event.target as Node)) {
        setQuickResultLoanId(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [quickResultLoanId]);

  const allQueue = useMemo(() => data?.queue ?? [], [data?.queue]);
  const weekDays = useMemo(() => data?.weekDays ?? [], [data?.weekDays]);
  const earlyAlerts = useMemo(() => data?.earlyAlerts ?? [], [data?.earlyAlerts]);

  const portfolioOptions = useMemo(() => {
    const names = new Set<string>();
    for (const item of allQueue) {
      const name = item.portfolioName?.trim();
      if (name) names.add(name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'es'));
  }, [allQueue]);

  const filteredQueue = useMemo(() => {
    let dayQueue = allQueue;
    if (selectedDay) {
      const selectedDayInfo = weekDays.find((d) => d.date === selectedDay);
      if (selectedDayInfo?.isToday) {
        dayQueue = allQueue.filter(
          (item) => item.dueDate === selectedDay || item.daysOverdue > 0 || item.hasPromiseToday,
        );
      } else {
        dayQueue = allQueue.filter((item) => item.dueDate === selectedDay);
      }
    }

    if (portfolioFilter !== 'ALL') {
      dayQueue = dayQueue.filter(
        (item) => (item.portfolioName ?? '').trim() === portfolioFilter,
      );
    }

    if (cardFilter !== 'ALL') {
      dayQueue = dayQueue.filter((item) =>
        cardFilter === 'WITH_CARD' ? Boolean(item.hasCard) : !item.hasCard,
      );
    }

    if (onlyUnmanaged) {
      dayQueue = dayQueue.filter(
        (item) => !(managedOverrides[item.loanId] ?? item.managedToday),
      );
    }

    if (onlyPromises) {
      dayQueue = dayQueue.filter((item) => item.hasPromiseToday);
    }

    if (hideFuturePromises) {
      dayQueue = dayQueue.filter((item) => item.hasFuturePromise !== true);
    }

    if (onlyEscalation) {
      dayQueue = dayQueue.filter(
        (item) => item.escalationLevel === 'CRITICAL' || item.escalationLevel === 'GUARANTOR',
      );
    }

    const tokens = normalizeSearchText(searchQuery).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return dayQueue;

    return dayQueue.filter((item) => {
      const haystack = normalizeSearchText(
        [
          item.clientName,
          `p-${item.loanNumber}`,
          String(item.loanNumber),
          item.phone ?? '',
          item.portfolioName ?? '',
          item.note,
        ].join(' '),
      );
      return tokens.every((token) => haystack.includes(token));
    });
  }, [
    allQueue,
    selectedDay,
    weekDays,
    searchQuery,
    portfolioFilter,
    cardFilter,
    onlyUnmanaged,
    onlyPromises,
    hideFuturePromises,
    onlyEscalation,
    managedOverrides,
  ]);

  const sections = useMemo(() => {
    const defs: Array<{
      key: CollectionCenterQueueItem['group'];
      title: string;
      barClass: string;
      pillClass: string;
    }> = [
      {
        key: 'HIGH',
        title: 'Prioridad alta',
        barClass: 'bg-rose-500',
        pillClass: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
      },
      {
        key: 'PROMISE_SHORT',
        title: 'Promesas y atrasos cortos',
        barClass: 'bg-amber-400',
        pillClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
      },
      {
        key: 'UPCOMING',
        title: 'Vencimientos normales',
        barClass: 'bg-action-primary',
        pillClass: 'bg-primary-soft text-primary',
      },
    ];
    return defs
      .map((def) => {
        const items = filteredQueue.filter((item) => item.group === def.key);
        const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);
        return { ...def, items, totalAmount };
      })
      .filter((section) => section.items.length > 0);
  }, [filteredQueue]);

  const managedCount = allQueue.filter(isItemManaged).length;
  const totalQueueCount = allQueue.length;
  const progressPct = totalQueueCount > 0 ? Math.round((managedCount / totalQueueCount) * 100) : 0;
  const queueAmount = data?.summary.queueAmount ?? 0;
  const promisesToday = data?.summary.promisesToday ?? 0;

  function clearLocalLastContact(loanId: string) {
    setLocalLastContactOverrides((prev) => {
      if (!(loanId in prev)) return prev;
      const next = { ...prev };
      delete next[loanId];
      return next;
    });
  }

  async function unmarkManaged(item: CollectionCenterQueueItem) {
    if (togglingLoanId === item.loanId) return;
    setTogglingLoanId(item.loanId);
    setManagedOverrides((prev) => ({ ...prev, [item.loanId]: false }));
    clearLocalLastContact(item.loanId);
    try {
      await unmarkLoanManagedToday(item.loanId);
      invalidateCachePrefix('cobranza:');
      toast.success('Marcado como pendiente.');
    } catch {
      setManagedOverrides((prev) => ({ ...prev, [item.loanId]: true }));
      toast.error('No se pudo desmarcar la gestión.');
    } finally {
      setTogglingLoanId(null);
    }
  }

  async function applyQuickResult(
    item: CollectionCenterQueueItem,
    payload: {
      channel: 'CALL' | 'WHATSAPP';
      result: 'CONTACTED' | 'NO_ANSWER';
      notes: string;
      successMessage: string;
    },
  ) {
    if (togglingLoanId === item.loanId) return;
    setQuickResultLoanId(null);
    setTogglingLoanId(item.loanId);
    setManagedOverrides((prev) => ({ ...prev, [item.loanId]: true }));
    setLocalLastContactOverrides((prev) => ({
      ...prev,
      [item.loanId]: { result: payload.result, daysAgo: 0 },
    }));
    try {
      await createCollectionInteraction({
        clientId: item.clientId,
        loanId: item.loanId,
        channel: payload.channel,
        result: payload.result,
        notes: payload.notes,
      });
      invalidateCachePrefix('cobranza:');
      toast.success(payload.successMessage);
    } catch {
      setManagedOverrides((prev) => ({ ...prev, [item.loanId]: false }));
      clearLocalLastContact(item.loanId);
      toast.error('No se pudo registrar la gestión.');
    } finally {
      setTogglingLoanId(null);
    }
  }

  async function escalateItem(item: CollectionCenterQueueItem) {
    if (togglingLoanId === item.loanId) return;
    setTogglingLoanId(item.loanId);
    setManagedOverrides((prev) => ({ ...prev, [item.loanId]: true }));
    try {
      await createCollectionInteraction({
        clientId: item.clientId,
        loanId: item.loanId,
        channel: 'OTHER',
        result: 'OTHER',
        notes: `Escalamiento automático: ${item.escalationReason ?? 'Seguimiento prioritario'}`,
        nextFollowUpDate: todayInOffice(),
      });
      invalidateCachePrefix('cobranza:');
      toast.success('Tarea de escalamiento creada.');
    } catch {
      setManagedOverrides((prev) => ({ ...prev, [item.loanId]: false }));
      toast.error('No se pudo crear la tarea de escalamiento.');
    } finally {
      setTogglingLoanId(null);
    }
  }

  function markWhatsAppSent(item: CollectionCenterQueueItem) {
    if (isItemManaged(item) || togglingLoanId === item.loanId) return;
    setManagedOverrides((prev) => ({ ...prev, [item.loanId]: true }));
    setLocalLastContactOverrides((prev) => ({
      ...prev,
      [item.loanId]: { result: 'CONTACTED', daysAgo: 0 },
    }));
    void createCollectionInteraction({
      clientId: item.clientId,
      loanId: item.loanId,
      channel: 'WHATSAPP',
      result: 'CONTACTED',
      notes: 'Recordatorio enviado por WhatsApp',
    })
      .then(() => {
        invalidateCachePrefix('cobranza:');
      })
      .catch(() => {
        setManagedOverrides((prev) => ({ ...prev, [item.loanId]: false }));
        clearLocalLastContact(item.loanId);
      });
  }

  function handleToggleClick(item: CollectionCenterQueueItem, managed: boolean) {
    if (managed) {
      void unmarkManaged(item);
      return;
    }
    setQuickResultLoanId((current) => (current === item.loanId ? null : item.loanId));
  }

  function handleSearchChange(value: string) {
    setSearchQuery(value);
    setVisibleBySection({});
  }

  function clearFilters() {
    setSearchQuery('');
    setPortfolioFilter('ALL');
    setCardFilter('ALL');
    setOnlyUnmanaged(false);
    setOnlyPromises(false);
    setHideFuturePromises(false);
    setOnlyEscalation(false);
    setSelectedDay(null);
    setVisibleBySection({});
    setQuickResultLoanId(null);
  }

  function handlePromiseSaved() {
    invalidateCachePrefix('cobranza:');
    retry();
  }

  const activeDayMeta = selectedDay ? weekDays.find((d) => d.date === selectedDay) : null;
  const hasExtraFilters =
    portfolioFilter !== 'ALL' ||
    cardFilter !== 'ALL' ||
    onlyUnmanaged ||
    onlyPromises ||
    hideFuturePromises ||
    onlyEscalation;
  const hasActiveFilters = Boolean(selectedDay) || searchQuery.trim().length > 0 || hasExtraFilters;

  return (
    <div className="min-h-screen w-full min-w-0 space-y-6 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">
            Centro de cobranza
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="Vista de cobranza"
            className="inline-flex flex-wrap items-center gap-0.5 rounded-full bg-surface-subtle p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={view === 'cola'}
              onClick={() => setView('cola')}
              className={cn(
                'h-11 rounded-full px-3.5 text-xs font-bold',
                actionMotionClass,
                view === 'cola'
                  ? 'bg-card text-text-primary shadow-soft'
                  : 'text-text-secondary hover:text-primary',
              )}
            >
              Cola de cobranza
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'agenda'}
              onClick={() => {
                setAgendaMounted(true);
                setView('agenda');
              }}
              className={cn(
                'h-11 rounded-full px-3.5 text-xs font-bold',
                actionMotionClass,
                view === 'agenda'
                  ? 'bg-card text-text-primary shadow-soft'
                  : 'text-text-secondary hover:text-primary',
              )}
            >
              Agenda y tareas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'ruta'}
              onClick={() => setView('ruta')}
              className={cn(
                'inline-flex h-11 items-center gap-2 rounded-full px-3.5 text-xs font-bold',
                actionMotionClass,
                view === 'ruta'
                  ? 'bg-card text-text-primary shadow-soft'
                  : 'text-text-secondary hover:text-primary',
              )}
            >
              <MapPin className="size-4" aria-hidden="true" />
              Ruta de visitas
            </button>
          </div>

          {view === 'cola' ? (
            <button
              type="button"
              disabled={allQueue.length === 0}
              onClick={() => setReminderOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-action-primary px-4 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
            >
              <BellRing className="h-4 w-4" aria-hidden="true" />
              Recordar a todos
            </button>
          ) : null}
        </div>
      </header>

      {view === 'ruta' ? <VisitRoutePanel /> : null}

      {agendaMounted ? (
        <div className={view === 'agenda' ? undefined : 'hidden'}>
          <AgendaTasksPanel />
        </div>
      ) : null}

      <div className={view === 'cola' ? 'space-y-6' : 'hidden'}>
          {error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[1.5rem] bg-state-danger-bg px-5 py-4 text-sm font-semibold text-state-danger"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={retry}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-state-danger px-4 text-xs font-bold text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reintentar
              </button>
            </div>
          ) : null}

          {/* 7-Day Weekly Agenda Strip */}
          {initialLoading ? (
            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: 7 }, (_, i) => (
                <div key={i} className="flex h-[86px] flex-col items-center justify-center gap-2 rounded-2xl bg-card px-2 shadow-card">
                  <SkeletonBone className="h-2.5 w-6 max-w-full" />
                  <SkeletonBone className="size-6" />
                  <SkeletonBone className="hidden h-2.5 w-12 max-w-full sm:block" />
                </div>
              ))}
            </div>
          ) : weekDays.length > 0 ? (
            <div className="space-y-2">
              <div className="grid grid-cols-7 gap-2">
                {weekDays.map((day) => {
                  const isHighlighted = selectedDay ? selectedDay === day.date : day.isToday;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      aria-pressed={selectedDay === day.date}
                      onClick={() =>
                        setSelectedDay((current) => (current === day.date ? null : day.date))
                      }
                      className={cn(
                        'flex flex-col items-center gap-0.5 rounded-2xl px-2 py-3 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-border',
                        isHighlighted
                          ? 'bg-action-primary text-action-foreground shadow-lg shadow-primary/25'
                          : 'bg-card text-text-primary shadow-card hover:bg-surface-subtle dark:ring-1 dark:ring-white/5',
                      )}
                    >
                      <span
                        className={cn(
                          'text-xs font-semibold',
                          isHighlighted ? 'text-white/85' : 'text-text-muted',
                        )}
                      >
                        {day.dayShort}
                      </span>
                      <span className="text-lg font-extrabold tabular-nums">{day.dayNumber}</span>
                      <span
                        className={cn(
                          'hidden text-xs font-semibold tabular-nums sm:block',
                          isHighlighted ? 'text-white/90' : 'text-text-secondary',
                        )}
                      >
                        {formatCompactMoney(day.expectedAmount)} · {day.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeDayMeta ? (
                <div className="flex items-center justify-between rounded-2xl bg-primary-soft/70 px-4 py-2 text-xs font-semibold text-primary">
                  <span>
                    Filtrando vencimientos de {activeDayMeta.dayShort} {activeDayMeta.dayNumber} (
                    {filteredQueue.length} en cola)
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedDay(null)}
                    className="font-bold underline-offset-2 hover:underline"
                  >
                    Ver toda la cola
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex h-10 w-full max-w-md items-center gap-2 rounded-full bg-card px-3.5 text-sm text-text-muted shadow-card focus-within:ring-2 focus-within:ring-primary/25 dark:ring-1 dark:ring-white/5">
                <Search aria-hidden="true" className="size-4 shrink-0" />
                <input
                  data-shortcut-search="true"
                  aria-label="Buscar en cobranza"
                  className="h-full w-full min-w-0 bg-transparent text-text-primary outline-none placeholder:text-text-muted"
                  placeholder="Cliente, teléfono, préstamo o cartera…"
                  value={searchQuery}
                  onChange={(event) => handleSearchChange(event.target.value)}
                />
                {searchQuery ? (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => handleSearchChange('')}
                    className="flex size-7 shrink-0 items-center justify-center rounded-full transition hover:bg-surface-subtle hover:text-text-primary"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                ) : (
                  <ShortcutBadge keys={['/']} tone="input" className="hidden lg:inline-flex" />
                )}
              </label>
              {searchQuery.trim() ? (
                <span className="text-xs font-semibold text-text-secondary tabular-nums">
                  {filteredQueue.length} de {allQueue.length} en cola
                </span>
              ) : hasActiveFilters ? (
                <span className="text-xs font-semibold text-text-secondary tabular-nums">
                  {filteredQueue.length} de {allQueue.length} en cola
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filtrar por cartera"
                value={portfolioFilter}
                onChange={(event) => setPortfolioFilter(event.target.value)}
                className="h-8 rounded-full border border-border-soft bg-card px-3 text-xs font-semibold text-text-secondary shadow-soft outline-none transition hover:text-text-primary focus-visible:ring-2 focus-visible:ring-primary-border"
              >
                <option value="ALL">Todas las carteras</option>
                {portfolioOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por tarjeta"
                value={cardFilter}
                onChange={(event) =>
                  setCardFilter(event.target.value as 'ALL' | 'NO_CARD' | 'WITH_CARD')
                }
                className="h-8 rounded-full border border-border-soft bg-card px-3 text-xs font-semibold text-text-secondary shadow-soft outline-none transition hover:text-text-primary focus-visible:ring-2 focus-visible:ring-primary-border"
              >
                <option value="ALL">Todos</option>
                <option value="NO_CARD">Sin tarjeta</option>
                <option value="WITH_CARD">Con tarjeta</option>
              </select>

              <button
                type="button"
                aria-pressed={onlyUnmanaged}
                onClick={() => setOnlyUnmanaged((current) => !current)}
                className={cn(
                  'h-8 rounded-full px-3 text-xs font-bold transition',
                  onlyUnmanaged
                    ? 'bg-action-primary text-action-foreground shadow-action'
                    : 'border border-border-soft bg-card text-text-secondary hover:text-primary',
                )}
              >
                Sin gestionar
              </button>

              <button
                type="button"
                aria-pressed={onlyPromises}
                onClick={() => setOnlyPromises((current) => !current)}
                className={cn(
                  'h-8 rounded-full px-3 text-xs font-bold transition',
                  onlyPromises
                    ? 'bg-action-primary text-action-foreground shadow-action'
                    : 'border border-border-soft bg-card text-text-secondary hover:text-primary',
                )}
              >
                Promesas hoy
              </button>

              <button
                type="button"
                aria-pressed={hideFuturePromises}
                onClick={() => setHideFuturePromises((current) => !current)}
                className={cn(
                  'h-8 rounded-full px-3 text-xs font-bold transition',
                  hideFuturePromises
                    ? 'bg-action-primary text-action-foreground shadow-action'
                    : 'border border-border-soft bg-card text-text-secondary hover:text-primary',
                )}
              >
                Ocultar promesas futuras
              </button>

              <button
                type="button"
                aria-pressed={onlyEscalation}
                onClick={() => setOnlyEscalation((current) => !current)}
                className={cn(
                  'h-8 rounded-full px-3 text-xs font-bold transition',
                  onlyEscalation
                    ? 'bg-action-primary text-action-foreground shadow-action'
                    : 'border border-border-soft bg-card text-text-secondary hover:text-primary',
                )}
              >
                Escalamiento
              </button>

              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="h-8 rounded-full px-3 text-xs font-bold text-primary underline-offset-2 transition hover:bg-primary-soft hover:underline"
                >
                  Limpiar filtros
                </button>
              ) : null}
            </div>
          </div>

          {/* 2-Column Workspace */}
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
            {/* Left Column: Grouped Priority Queue */}
            <div className="min-w-0 space-y-6">
              {initialLoading ? (
                <div className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5" role="status" aria-label="Cargando cola de cobranza">
                  <div className="flex items-center gap-3 border-b border-border-soft p-5">
                    <SkeletonBone className="size-9" />
                    <SkeletonBone className="h-4 w-40 max-w-full" />
                  </div>
                  <TableRowSkeleton rows={4} />
                </div>
              ) : sections.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-panel bg-card px-6 py-16 text-center shadow-card dark:ring-1 dark:ring-white/5">
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                    <CheckCircle2 className="h-6 w-6" />
                  </span>
                  {searchQuery.trim() ? (
                    <>
                      <p className="mt-3 text-base font-bold text-text-primary">
                        Sin coincidencias para esta búsqueda
                      </p>
                      <p className="mt-1 text-xs text-text-secondary">
                        Prueba con otro cliente, teléfono, préstamo o cartera.
                      </p>
                      <button
                        type="button"
                        onClick={() => handleSearchChange('')}
                        className="mt-4 h-9 rounded-xl bg-action-primary px-4 text-xs font-bold text-action-foreground shadow-action"
                      >
                        Limpiar búsqueda
                      </button>
                    </>
                  ) : hasExtraFilters ? (
                    <>
                      <p className="mt-3 text-base font-bold text-text-primary">
                        Sin coincidencias con estos filtros
                      </p>
                      <p className="mt-1 text-xs text-text-secondary">
                        Ajusta la cartera, la tarjeta o los filtros rápidos para ver más cobros.
                      </p>
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="mt-4 h-9 rounded-xl bg-action-primary px-4 text-xs font-bold text-action-foreground shadow-action"
                      >
                        Limpiar filtros
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="mt-3 text-base font-bold text-text-primary">
                        {selectedDay
                          ? 'Sin cobros programados para este día'
                          : '¡Cartera al día! Sin cobros pendientes'}
                      </p>
                      <p className="mt-1 text-xs text-text-secondary">
                        {selectedDay
                          ? 'Selecciona otro día de la semana o vuelve a ver toda la cola.'
                          : 'No hay cuotas vencidas ni vencimientos próximos en los próximos 7 días.'}
                      </p>
                      {selectedDay ? (
                        <button
                          type="button"
                          onClick={() => setSelectedDay(null)}
                          className="mt-4 h-9 rounded-xl bg-action-primary px-4 text-xs font-bold text-action-foreground shadow-action"
                        >
                          Ver toda la cola
                        </button>
                      ) : null}
                    </>
                  )}
                </div>
              ) : (
                sections.map((section) => {
                  const visibleCount = visibleBySection[section.key] ?? SECTION_BATCH;
                  const visibleItems = section.items.slice(0, visibleCount);
                  const remaining = section.items.length - visibleItems.length;

                  return (
                    <section key={section.key} className="space-y-2">
                      <div className="flex items-center justify-between px-1">
                        <div className="flex items-center gap-2">
                          <h2 className="text-[15px] font-bold text-text-primary">
                            {section.title}
                          </h2>
                          <span className="text-xs font-bold text-text-muted tabular-nums">
                            {section.items.length}
                          </span>
                        </div>
                        <MoneyInline amount={section.totalAmount} className="text-xs" />
                      </div>

                      <ul className="space-y-2">
                        {visibleItems.map((item) => {
                          const managed = isItemManaged(item);
                          const avatarColor = avatarPalettes[item.clientId % avatarPalettes.length];
                          const quickOpen = quickResultLoanId === item.loanId;
                          const lastContactOverride = localLastContactOverrides[item.loanId];
                          const lastContactText = describeLastContact(
                            lastContactOverride?.result ?? item.lastContactResult,
                            lastContactOverride
                              ? lastContactOverride.daysAgo
                              : item.lastContactDaysAgo,
                          );
                          return (
                            <li
                              key={item.loanId}
                              className={cn(
                                'relative flex flex-wrap items-center gap-4 overflow-visible rounded-2xl bg-card py-3.5 pl-5 pr-4 shadow-card transition-opacity dark:ring-1 dark:ring-white/5 lg:flex-nowrap',
                                managed && 'opacity-55',
                              )}
                            >
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'absolute bottom-3 left-0 top-3 w-1 rounded-full',
                                  section.barClass,
                                )}
                              />

                              {/* Completion toggle + quick result picker */}
                              {canManageCollections ? (
                              <div
                                ref={quickOpen ? quickResultRef : undefined}
                                className="relative shrink-0"
                              >
                                <button
                                  type="button"
                                  disabled={togglingLoanId === item.loanId}
                                  aria-label={managed ? 'Marcar pendiente' : 'Marcar gestionado'}
                                  aria-expanded={managed ? undefined : quickOpen}
                                  onClick={() => handleToggleClick(item, managed)}
                                  className={cn(
                                    'flex size-6 shrink-0 items-center justify-center rounded-lg border-2 transition',
                                    managed
                                      ? 'border-primary bg-action-primary text-action-foreground'
                                      : 'border-border-strong-ui bg-card hover:border-primary',
                                  )}
                                >
                                  {managed ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
                                </button>

                                {quickOpen ? (
                                  <div
                                    role="menu"
                                    aria-label={`Resultado rápido para ${item.clientName}`}
                                    className="absolute left-0 top-full z-30 mt-2 w-52 rounded-2xl border border-border-soft bg-card p-1.5 shadow-modal"
                                  >
                                    {QUICK_RESULT_ACTIONS.map((action) => (
                                      <button
                                        key={action.key}
                                        type="button"
                                        role="menuitem"
                                        onClick={() =>
                                          void applyQuickResult(item, {
                                            channel: action.channel,
                                            result: action.result,
                                            notes: action.notes,
                                            successMessage: action.successMessage,
                                          })
                                        }
                                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-text-primary transition hover:bg-primary-soft hover:text-primary"
                                      >
                                        {action.label}
                                      </button>
                                    ))}
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setQuickResultLoanId(null);
                                        setPromiseItem(item);
                                      }}
                                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-text-primary transition hover:bg-primary-soft hover:text-primary"
                                    >
                                      Promesa de pago
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                              ) : null}

                              {/* Avatar */}
                              <span
                                className={cn(
                                  'flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                                  avatarColor,
                                )}
                              >
                                {getInitials(item.clientName)}
                              </span>

                              {/* Client + Loan details */}
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <Link
                                    href={`/clientes/${item.clientId}`}
                                    prefetch={false}
                                    className={cn(
                                      'truncate text-sm font-bold text-text-primary hover:text-primary',
                                      managed && 'line-through decoration-text-muted',
                                    )}
                                  >
                                    {item.clientName}
                                  </Link>
                                  <Link
                                    href={`/prestamos/${item.loanId}`}
                                    prefetch={false}
                                    title="Ver detalle del préstamo"
                                    className="rounded-full bg-surface-subtle px-2 py-0.5 font-mono text-xs font-semibold text-text-secondary transition hover:bg-primary-soft hover:text-primary tabular-nums"
                                  >
                                    P-{item.loanNumber}
                                  </Link>
                                  {item.hasCard ? (
                                    <span
                                      title="Cliente con tarjeta en custodia"
                                      className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-2 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-600/20 dark:bg-sky-400/15 dark:text-sky-300 dark:ring-sky-400/30"
                                    >
                                      <CreditCard aria-hidden="true" className="size-3 shrink-0" />
                                      Tarjeta
                                    </span>
                                  ) : null}
                                  {item.daysOverdue > 0 ? (
                                    <span
                                      className={cn(
                                        'rounded-full px-2 py-0.5 text-xs font-bold tabular-nums',
                                        item.daysOverdue >= 15
                                          ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
                                      )}
                                    >
                                      {item.daysOverdue} {item.daysOverdue === 1 ? 'día' : 'días'}
                                    </span>
                                  ) : null}
                                  {item.activePromise ? (
                                    <span className="rounded-full bg-violet-500/12 px-2 py-0.5 text-xs font-bold text-violet-700 dark:text-violet-300">
                                      Promesa
                                    </span>
                                  ) : null}
                                  {item.escalationLevel === 'CRITICAL' ||
                                  item.escalationLevel === 'GUARANTOR' ? (
                                    <span
                                      className={cn(
                                        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ring-inset',
                                        item.escalationLevel === 'CRITICAL'
                                          ? 'bg-rose-500/12 text-rose-700 ring-rose-600/20 dark:text-rose-300 dark:ring-rose-400/30'
                                          : 'bg-amber-500/15 text-amber-700 ring-amber-600/20 dark:text-amber-300 dark:ring-amber-400/30',
                                      )}
                                    >
                                      <ShieldAlert aria-hidden="true" className="size-3 shrink-0" />
                                      {item.escalationReason ??
                                        (item.escalationLevel === 'CRITICAL'
                                          ? 'Escalamiento crítico'
                                          : 'Avisar garante')}
                                    </span>
                                  ) : null}
                                </div>
                                <p className="truncate text-xs text-text-muted">
                                  {item.dueLabel} · {item.note}
                                </p>
                                {lastContactText ? (
                                  <p className="truncate text-xs text-text-secondary">
                                    {lastContactText}
                                  </p>
                                ) : null}
                              </div>

                              {/* Punctuality ring */}
                              <PunctualityRing
                                score={item.punctualityScore}
                                size="md"
                                appearance="polymet"
                                className="shrink-0"
                              />

                              {/* Amount */}
                              <div className="w-24 shrink-0 text-right">
                                <MoneyInline
                                  amount={item.amount}
                                  className="justify-end text-[15px]"
                                />
                              </div>

                              {/* Inline Actions */}
                              <div className="flex shrink-0 items-center gap-1.5">
                                {hasContactablePhone(item.phone) ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void buildSmartReminderUrl(item).then((url) => {
                                        if (url) openWhatsAppLink(url);
                                      });
                                    }}
                                    onClickCapture={() => markWhatsAppSent(item)}
                                    aria-label={`WhatsApp a ${item.clientName}`}
                                    title="Enviar recordatorio por WhatsApp"
                                    className="flex size-8 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                ) : (
                                  <span
                                    aria-hidden="true"
                                    className="hidden size-8 shrink-0 sm:inline-block"
                                  />
                                )}

                                {item.phone ? (
                                  <a
                                    href={`tel:${item.phone}`}
                                    aria-label={`Llamar a ${item.clientName}`}
                                    title="Llamar"
                                    className="flex size-8 items-center justify-center rounded-xl border border-border-soft bg-card text-text-secondary transition hover:border-border-strong-ui hover:text-text-primary"
                                  >
                                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                                  </a>
                                ) : (
                                  <span
                                    aria-hidden="true"
                                    className="hidden size-8 shrink-0 sm:inline-block"
                                  />
                                )}

                                <button
                                  type="button"
                                  aria-label={`Registrar promesa para ${item.clientName}`}
                                  title="Registrar promesa de pago"
                                  onClick={() => setPromiseItem(item)}
                                  className="flex size-8 items-center justify-center rounded-xl border border-border-soft bg-card text-text-secondary transition hover:border-primary/40 hover:text-primary"
                                >
                                  <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>

                                {item.guarantorPhone ? (
                                  <a
                                    href={`tel:${item.guarantorPhone}`}
                                    aria-label={`Llamar garante de ${item.clientName}`}
                                    title={`Llamar garante: ${item.guarantorName ?? item.guarantorPhone}`}
                                    className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 text-xs font-bold text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-300"
                                  >
                                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                                    Garante
                                  </a>
                                ) : null}

                                {item.escalationLevel === 'CRITICAL' ||
                                item.escalationLevel === 'GUARANTOR' ? (
                                  <button
                                    type="button"
                                    disabled={togglingLoanId === item.loanId}
                                    onClick={() => void escalateItem(item)}
                                    aria-label={`Escalar ${item.clientName}`}
                                    title="Crear tarea de escalamiento"
                                    className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
                                  >
                                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                                    Escalar
                                  </button>
                                ) : null}

                                <Link
                                  href={`/prestamos/cobrar?loanId=${item.loanId}`}
                                  prefetch={false}
                                  className="inline-flex h-8 items-center justify-center rounded-xl bg-primary-soft px-3 text-xs font-semibold text-primary transition hover:bg-action-primary-hover hover:text-action-foreground"
                                >
                                  Cobrar
                                </Link>
                              </div>
                            </li>
                          );
                        })}
                      </ul>

                      {section.items.length > visibleCount ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-card px-4 py-2.5 shadow-card dark:ring-1 dark:ring-white/5">
                          <span className="text-xs font-medium text-text-secondary tabular-nums">
                            Mostrando {visibleItems.length} de {section.items.length} en esta
                            prioridad
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setVisibleBySection((prev) => ({
                                  ...prev,
                                  [section.key]:
                                    (prev[section.key] ?? SECTION_BATCH) + SECTION_BATCH,
                                }))
                              }
                              className="inline-flex h-8 items-center justify-center rounded-full bg-primary-soft px-3.5 text-xs font-bold text-primary transition hover:bg-action-primary-hover hover:text-action-foreground tabular-nums"
                            >
                              {`Mostrar ${Math.min(SECTION_BATCH, remaining)} más (quedan ${remaining})`}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setVisibleBySection((prev) => ({
                                  ...prev,
                                  [section.key]: section.items.length,
                                }))
                              }
                              className="inline-flex h-8 items-center justify-center rounded-full border border-border-soft bg-surface-subtle px-3.5 text-xs font-semibold text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary tabular-nums"
                            >
                              {`Mostrar todos (${section.items.length})`}
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </section>
                  );
                })
              )}
            </div>

            {/* Right Rail (320px) */}
            <aside className="min-w-0 space-y-6">
              {/* Progreso del día */}
              <section className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
                <h2 className="text-[15px] font-bold text-text-primary">Progreso del día</h2>

                <div className="mt-2 flex items-end justify-between gap-2">
                  <p className="text-3xl font-extrabold tracking-tight text-text-primary tabular-nums">
                    {managedCount}
                    <span className="text-base font-semibold text-text-muted">
                      /{totalQueueCount}
                    </span>
                  </p>
                  <span className="text-sm font-bold text-primary tabular-nums">
                    {progressPct}%
                  </span>
                </div>

                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                  <div
                    className="h-full rounded-full bg-action-primary transition-[width] duration-300"
                    style={{
                      width: `${progressPct > 0 ? Math.max(progressPct, 4) : 0}%`,
                    }}
                  />
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-xs text-text-muted">En cola</p>
                    <MoneyInline amount={queueAmount} className="mt-0.5 text-sm" />
                  </div>
                  <div>
                    <p className="text-xs text-text-muted">Promesas hoy</p>
                    <p className="mt-0.5 text-sm font-semibold text-text-primary tabular-nums">
                      {promisesToday}
                    </p>
                  </div>
                </div>
              </section>

              {/* Alertas tempranas */}
              <section className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
                <div>
                  <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
                    Alertas tempranas
                  </h2>
                  <p className="mt-0.5 text-xs text-text-muted">Antes de que algo se atrase</p>
                </div>

                <div className="mt-4 space-y-2.5">
                  {initialLoading ? (
                    [0, 1, 2].map((i) => (
                      <div key={i} className="flex h-12 items-center gap-3">
                        <SkeletonBone className="size-8 shrink-0" />
                        <div className="min-w-0 flex-1 space-y-2">
                          <SkeletonBone className="h-3 w-3/4" />
                          <SkeletonBone className="h-2.5 w-1/2" />
                        </div>
                        <SkeletonBone className="h-5 w-12" />
                      </div>
                    ))
                  ) : earlyAlerts.length === 0 ? (
                    <div className="rounded-2xl bg-surface-subtle/60 px-4 py-6 text-center">
                      <CheckCircle2 className="mx-auto h-5 w-5 text-primary" />
                      <p className="mt-1.5 text-xs font-semibold text-text-primary">
                        Sin alertas críticas hoy
                      </p>
                      <p className="mt-0.5 text-xs text-text-secondary">
                        Los vencimientos cercanos y pagos de inversionistas están controlados.
                      </p>
                    </div>
                  ) : (
                    earlyAlerts.map((alert) => <EarlyAlertRow key={alert.id} alert={alert} />)
                  )}
                </div>
              </section>
            </aside>
          </div>
      </div>

      {promiseItem ? (
        <PromiseDialog
          item={promiseItem}
          onClose={() => setPromiseItem(null)}
          onSaved={handlePromiseSaved}
        />
      ) : null}

      {reminderOpen ? (
        <BulkReminderModal items={filteredQueue} onClose={() => setReminderOpen(false)} />
      ) : null}
    </div>
  );
}
