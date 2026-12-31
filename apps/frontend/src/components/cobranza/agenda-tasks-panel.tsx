'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Banknote,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  House,
  Landmark,
  Phone,
  Plus,
  Users,
  X,
} from 'lucide-react';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import type { CreateTaskDto, InvestorItem, TaskItem, TaskStatus } from '@inversiones/shared';
import { createTask, deleteTask, getTasks, updateTask } from '@/lib/api/tasks';
import { getInvestors } from '@/lib/api/investors';
import { getUserDirectory, type UserDirectoryItem } from '@/lib/api/users';
import { useAuth } from '@/lib/auth-context';
import { usePermissions } from '@/lib/use-permissions';
import { formatDop } from '@/lib/currency';
import { formatInvestmentCode } from '@/lib/codes';
import { cn } from '@/lib/utils';
import { fetchClientCache, readClientCache, revalidateClientCacheKey, writeClientCache } from '@/lib/client-cache';
import { useCacheRevalidationVersion } from '@/lib/use-client-cache';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import {
  getScheduledInvestorWithdrawals,
} from '@/components/investors/investors-panel.helpers';
import {
  buildAgendaMonth,
  getAgendaDate,
  getAgendaDayEvents,
  getAgendaEventType,
  type AgendaEventType,
} from '@/components/agenda/agenda.helpers';

const eventTypes = {
  cobro: {
    label: 'Cobro',
    icon: Banknote,
    tone: 'bg-primary-soft text-primary',
    dot: 'bg-action-primary',
  },
  visita: {
    label: 'Visita',
    icon: House,
    tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  llamada: {
    label: 'Llamada',
    icon: Phone,
    tone: 'bg-blue-500/12 text-blue-700 dark:text-blue-300',
    dot: 'bg-blue-500',
  },
  reunion: {
    label: 'Reunión',
    icon: Users,
    tone: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
    dot: 'bg-violet-500',
  },
} as const;

const inputClass =
  'mt-1.5 h-11 w-full rounded-xl border border-border-strong-ui bg-card px-3 text-sm text-text-primary outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary-border';

function EventEditor({
  event,
  date,
  assignees,
  currentUserId,
  canDelete,
  onClose,
  onSave,
  onDelete,
}: {
  event: TaskItem | null;
  date: string;
  assignees: UserDirectoryItem[];
  currentUserId: string;
  canDelete: boolean;
  onClose: () => void;
  onSave: (values: CreateTaskDto & { status: TaskStatus }) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(event?.title ?? '');
  const [description, setDescription] = useState(event?.description ?? '');
  const [eventDate, setEventDate] = useState(event?.dueDate ? getAgendaDate(event.dueDate) : date);
  const [time, setTime] = useState(event?.time ?? '');
  const [category, setCategory] = useState<AgendaEventType>(
    getAgendaEventType(event?.category ?? 'cobro'),
  );
  const [assignedToId, setAssignedToId] = useState(event?.assignedToId ?? currentUserId);
  const [status, setStatus] = useState<TaskStatus>(event?.status ?? 'PENDING');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    dialog?.querySelector<HTMLInputElement>('input')?.focus();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!title.trim()) {
      setError('Escribe el título del evento.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({
        title: title.trim(),
        description: description.trim(),
        dueDate: `${eventDate}T12:00:00-04:00`,
        time,
        category,
        assignedToId: assignedToId || undefined,
        status,
      });
      onClose();
    } catch {
      setError('No se pudo guardar el evento. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (saving || !window.confirm('¿Eliminar este evento?')) return;
    setSaving(true);
    setError('');
    try {
      await onDelete();
      onClose();
    } catch {
      setError('No se pudo eliminar el evento. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  const people = assignees.filter((person) => person.active || person.id === assignedToId);
  if (assignedToId && !people.some((person) => person.id === assignedToId)) {
    people.push({
      id: assignedToId,
      name: event?.assignedTo?.name ?? 'Yo',
      active: true,
    } as UserDirectoryItem);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="agenda-editor-title"
      onCancel={(e) => {
        if (saving) e.preventDefault();
        else onClose();
      }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-[1.5rem] border border-border-soft bg-card p-6 text-text-primary shadow-modal backdrop:bg-slate-950/45 dark:ring-1 dark:ring-white/5"
    >
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 id="agenda-editor-title" className="text-[15px] font-bold tracking-tight">
          {event ? 'Editar evento' : 'Nuevo evento'}
        </h2>
        <button
          type="button"
          aria-label="Cerrar"
          disabled={saving}
          onClick={onClose}
          className="flex size-9 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary transition hover:text-text-primary disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-xs font-semibold text-text-secondary">
          Título
          <input
            autoFocus
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClass}
            placeholder="Ej.: Visita domiciliaria"
          />
        </label>
        <label className="block text-xs font-semibold text-text-secondary">
          Persona o detalle
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
            placeholder="Nombre o detalles del evento"
          />
        </label>
        <label className="block text-xs font-semibold text-text-secondary">
          Tipo
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as AgendaEventType)}
            className={inputClass}
          >
            {Object.entries(eventTypes).map(([key, type]) => (
              <option key={key} value={key}>
                {type.label}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs font-semibold text-text-secondary">
            Fecha
            <input
              type="date"
              required
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block text-xs font-semibold text-text-secondary">
            Hora
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className={inputClass}
            />
          </label>
        </div>
        {people.length > 1 && (
          <label className="block text-xs font-semibold text-text-secondary">
            Responsable
            <select
              value={assignedToId}
              onChange={(e) => setAssignedToId(e.target.value)}
              className={inputClass}
            >
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {event && (
          <label className="block text-xs font-semibold text-text-secondary">
            Estado
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              className={inputClass}
            >
              <option value="PENDING">Pendiente</option>
              <option value="IN_PROGRESS">En progreso</option>
              <option value="COMPLETED">Completado</option>
            </select>
          </label>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-state-danger-bg px-3 py-2 text-xs font-semibold text-state-danger"
          >
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          {event && canDelete && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void remove()}
              className="mr-auto h-10 px-2 text-xs font-bold text-state-danger disabled:opacity-50"
            >
              Eliminar
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="h-10 rounded-xl border border-border-strong-ui px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-10 rounded-xl bg-action-primary px-5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar evento'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function AgendaTasksPanel() {
  const { user } = useAuth();
  const { can } = usePermissions();
  const canManageCollections = can('collections.manage');
  const canDeleteTasks = can('collections.deleteTasks');
  const canViewInvestors = can('investors.view');
  const canPayInterest = can('investors.payInterest');
  const [events, setEvents] = useState<TaskItem[]>(
    () => readClientCache<TaskItem[]>('cobranza:tasks')?.data ?? [],
  );
  const [selectedDate, setSelectedDate] = useState(getAgendaDate);
  const [viewingMonth, setViewingMonth] = useState(() => getAgendaDate().slice(0, 7));
  const [editor, setEditor] = useState<TaskItem | null | undefined>(undefined);
  const [assignees, setAssignees] = useState<UserDirectoryItem[]>(
    () => readClientCache<UserDirectoryItem[]>('users:directory')?.data ?? [],
  );
  const [investors, setInvestors] = useState<InvestorItem[]>(
    () => readClientCache<InvestorItem[]>('investors')?.data ?? [],
  );
  const [loading, setLoading] = useState(() => !readClientCache('cobranza:tasks'));
  const [error, setError] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const activeRef = useRef(true);
  const tasksCacheVersion = useCacheRevalidationVersion('cobranza:tasks');
  const metaCacheVersion = useCacheRevalidationVersion(['users:directory', 'investors']);

  useShortcutAction(
    'new',
    () => setEditor(null),
    { enabled: canManageCollections && !loading && editor === undefined },
  );

  const load = useCallback(async (isActive: () => boolean = () => activeRef.current) => {
    if (!isActive()) return;
    setLoading(!readClientCache('cobranza:tasks'));
    setError('');
    try {
      const tasks = await fetchClientCache('cobranza:tasks', getTasks, 30_000);
      if (isActive()) setEvents(tasks);
    } catch {
      if (isActive()) setError('No se pudo cargar la agenda de tareas.');
    } finally {
      if (isActive()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    activeRef.current = true;
    const cached = readClientCache<TaskItem[]>('cobranza:tasks');
    if (cached && !cached.stale) return () => { activeRef.current = false; };
    queueMicrotask(() => {
      if (active) void load(() => active);
    });
    return () => {
      active = false;
      activeRef.current = false;
    };
  }, [load, tasksCacheVersion]);

  useEffect(() => {
    let active = true;
    const cachedUsers = readClientCache<UserDirectoryItem[]>('users:directory');
    if (!(cachedUsers && !cachedUsers.stale)) {
      fetchClientCache('users:directory', getUserDirectory, 300_000)
        .then((people) => {
          if (active) setAssignees(people);
        })
        .catch(() => undefined);
    }
    if (canViewInvestors) {
      const cachedInvestors = readClientCache<InvestorItem[]>('investors');
      if (!(cachedInvestors && !cachedInvestors.stale)) {
        fetchClientCache('investors', getInvestors, 60_000)
          .then((list) => {
            if (active) setInvestors(list);
          })
          .catch(() => undefined);
      }
    }
    return () => {
      active = false;
    };
  }, [canViewInvestors, metaCacheVersion]);

  const scheduledWithdrawals = useMemo(
    () => (canViewInvestors ? getScheduledInvestorWithdrawals(investors) : []),
    [canViewInvestors, investors],
  );
  const withdrawalsByDate = useMemo(() => {
    const map = new Map<string, typeof scheduledWithdrawals>();
    for (const row of scheduledWithdrawals) {
      const list = map.get(row.timing.dateKey) ?? [];
      list.push(row);
      map.set(row.timing.dateKey, list);
    }
    return map;
  }, [scheduledWithdrawals]);
  const selectedWithdrawals = withdrawalsByDate.get(selectedDate) ?? [];

  const cells = buildAgendaMonth(`${viewingMonth}-01`);
  const selectedEvents = getAgendaDayEvents(events, selectedDate);
  const pendingSelectedCount =
    selectedEvents.filter((e) => e.status !== 'COMPLETED').length + selectedWithdrawals.length;
  const today = getAgendaDate();
  const monthLabel = new Date(`${viewingMonth}-01T12:00:00Z`).toLocaleDateString('es-DO', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const dayLabel =
    selectedDate === today
      ? 'Hoy'
      : new Date(`${selectedDate}T12:00:00-04:00`).toLocaleDateString('es-DO', {
          day: 'numeric',
          month: 'long',
          timeZone: 'America/Santo_Domingo',
        });

  function changeMonth(offset: number) {
    const date = new Date(`${viewingMonth}-01T12:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + offset);
    const next = date.toISOString().slice(0, 7);
    setViewingMonth(next);
    setSelectedDate(next === today.slice(0, 7) ? today : `${next}-01`);
  }

  function goToday() {
    setViewingMonth(today.slice(0, 7));
    setSelectedDate(today);
  }

  async function save(values: CreateTaskDto & { status: TaskStatus }) {
    const { status, ...createValues } = values;
    revalidateClientCacheKey('cobranza:tasks');
    const saved = editor
      ? await updateTask(editor.id, {
          ...createValues,
          status,
          assignedToId:
            createValues.assignedToId === editor.assignedToId
              ? undefined
              : createValues.assignedToId,
          category:
            createValues.category === getAgendaEventType(editor.category)
              ? editor.category
              : createValues.category,
        })
      : await createTask(createValues);
    const next = editor
      ? events.map((event) => (event.id === saved.id ? saved : event))
      : [...events, saved];
    setEvents(next);
    writeClientCache('cobranza:tasks', next, 30_000);
    if (saved.dueDate) {
      const date = getAgendaDate(saved.dueDate);
      setSelectedDate(date);
      setViewingMonth(date.slice(0, 7));
    }
  }

  async function remove() {
    if (!editor) return;
    await deleteTask(editor.id);
    revalidateClientCacheKey('cobranza:tasks');
    const next = events.filter((event) => event.id !== editor.id);
    setEvents(next);
    writeClientCache('cobranza:tasks', next, 30_000);
  }

  async function toggleCompleted(event: TaskItem) {
    if (togglingId) return;
    setTogglingId(event.id);
    const nextStatus: TaskStatus = event.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    try {
      revalidateClientCacheKey('cobranza:tasks');
      const updated = await updateTask(event.id, { status: nextStatus });
      const next = events.map((item) => (item.id === updated.id ? updated : item));
      setEvents(next);
      writeClientCache('cobranza:tasks', next, 30_000);
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
      {/* Left 5 cols: Monthly Calendar */}
      <section
        aria-label="Calendario mensual"
        className="min-w-0 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 xl:col-span-5"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-primary">
              Calendario
            </p>
            <h2 className="mt-0.5 text-[15px] font-bold capitalize tracking-tight text-text-primary">
              {monthLabel.replace(' de ', ' ')}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {selectedDate !== today ? (
              <button
                type="button"
                onClick={goToday}
                className="h-8 rounded-xl bg-primary-soft px-3 text-xs font-bold text-primary transition hover:bg-action-primary-hover hover:text-action-foreground"
              >
                Hoy
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Mes anterior"
              onClick={() => changeMonth(-1)}
              className="flex size-8 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary transition hover:text-text-primary"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Mes siguiente"
              onClick={() => changeMonth(1)}
              className="flex size-8 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary transition hover:text-text-primary"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mb-2 grid grid-cols-7 text-center text-xs font-bold uppercase tracking-wider text-text-muted">
          {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((date, index) => {
            if (!date) return <div aria-hidden="true" key={`blank-${index}`} />;
            const dayEvents = getAgendaDayEvents(events, date);
            const hasDayWithdrawal = withdrawalsByDate.has(date);
            const types = [
              ...new Set(dayEvents.map((event) => getAgendaEventType(event.category))),
            ];
            const isSelected = selectedDate === date;
            const isToday = date === today;
            return (
              <button
                key={date}
                type="button"
                aria-pressed={isSelected}
                aria-current={isToday ? 'date' : undefined}
                onClick={() => setSelectedDate(date)}
                className={cn(
                  'relative flex min-h-[46px] flex-col items-center justify-between rounded-xl py-1.5 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-border',
                  isSelected
                    ? 'bg-action-primary text-action-foreground shadow-action'
                    : isToday
                      ? 'bg-primary-soft text-primary ring-1 ring-primary/30'
                      : hasDayWithdrawal
                        ? 'bg-amber-400/15 text-text-primary ring-1 ring-amber-500/35 hover:bg-amber-400/25'
                        : 'bg-surface-subtle/60 text-text-primary hover:bg-surface-muted-ui',
                )}
              >
                <span className="tabular-nums">{Number(date.slice(-2))}</span>
                <span aria-hidden="true" className="flex h-1.5 items-center justify-center gap-1">
                  {hasDayWithdrawal && (
                    <span
                      className={cn(
                        'size-1.5 rounded-full',
                        isSelected ? 'bg-white' : 'bg-rose-500',
                      )}
                    />
                  )}
                  {types.slice(0, hasDayWithdrawal ? 2 : 3).map((type) => (
                    <span
                      key={type}
                      className={cn(
                        'size-1.5 rounded-full',
                        isSelected ? 'bg-white' : eventTypes[type].dot,
                      )}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1.5 border-t border-border-soft pt-3 text-xs font-medium text-text-secondary">
          {Object.entries(eventTypes).map(([key, type]) => (
            <span key={key} className="flex items-center gap-1.5">
              <span className={cn('size-2 rounded-full', type.dot)} />
              {type.label}
            </span>
          ))}
          {scheduledWithdrawals.length > 0 && (
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-rose-500" />
              Retiro inv.
            </span>
          )}
        </div>

        {scheduledWithdrawals.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-border-soft pt-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-text-primary">
                <CalendarClock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
                Retiros de inversionistas ({scheduledWithdrawals.length})
              </p>
              <Link
                href="/inversionistas"
                className="text-xs font-semibold text-primary hover:underline"
              >
                Ver todos
              </Link>
            </div>
            {scheduledWithdrawals.slice(0, 4).map((row) => (
              <button
                key={row.investmentId}
                type="button"
                onClick={() => {
                  setViewingMonth(row.timing.dateKey.slice(0, 7));
                  setSelectedDate(row.timing.dateKey);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-left text-xs transition hover:bg-amber-400/20"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-text-primary">{row.investor.name}</p>
                  <p className="text-[11px] text-text-secondary tabular-nums">
                    {row.timing.shortDateLabel} · {row.timing.countdownLabel}
                  </p>
                </div>
                <span className="shrink-0 font-extrabold text-amber-900 tabular-nums dark:text-amber-200">
                  {formatDop(row.amount, { decimals: 0 })}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Right 7 cols: Day Tasks & Events */}
      <section className="min-w-0 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 sm:p-6 xl:col-span-7">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border-soft pb-4">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-primary-soft text-primary">
              <CalendarDays className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
                Eventos para {dayLabel}
              </h2>
              <p className="text-xs text-text-secondary tabular-nums">
                {selectedEvents.length + selectedWithdrawals.length} programado(s) ·{' '}
                {pendingSelectedCount} pendiente(s)
              </p>
            </div>
          </div>
          {canManageCollections && (
            <button
              type="button"
              disabled={loading}
              onClick={() => setEditor(null)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-action-primary px-3.5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Nuevo evento
              <ShortcutBadge keys={['N']} tone="onPrimary" />
            </button>
          )}
        </div>

        <div className="space-y-2.5">
          {loading ? (
            <div role="status" className="space-y-3">
              <span className="sr-only">Cargando agenda...</span>
              {[0, 1, 2].map((row) => (
                <SkeletonBone key={row} className="h-16 rounded-2xl" />
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-2xl bg-state-danger-bg px-4 py-6 text-center text-sm text-state-danger"
            >
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-3 h-9 rounded-xl bg-action-primary px-4 text-xs font-bold text-action-foreground"
              >
                Reintentar
              </button>
            </div>
          ) : selectedEvents.length === 0 && selectedWithdrawals.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl bg-surface-subtle/70 px-4 py-12 text-center">
              <Clock className="h-7 w-7 text-text-muted" />
              <p className="text-sm font-bold text-text-primary">Día libre, sin eventos</p>
              <p className="text-xs text-text-secondary">
                Programa una visita, llamada o seguimiento para {dayLabel}.
              </p>
              {canManageCollections && (
                <button
                  type="button"
                  onClick={() => setEditor(null)}
                  className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-xl bg-action-primary px-4 text-xs font-bold text-action-foreground shadow-action"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agendar evento
                </button>
              )}
            </div>
          ) : (
            <>
              {selectedWithdrawals.map((row) => (
                <div
                  key={`withdrawal-${row.investmentId}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-amber-400/12 p-3.5"
                >
                  <Link
                    href={`/inversiones/${row.investmentId}`}
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/25 text-amber-900 dark:text-amber-200">
                      <Landmark className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold text-text-primary">
                          Retiro programado: {row.investor.name}
                        </p>
                        <span className="rounded-full bg-amber-400/25 px-2 py-0.5 text-[11px] font-bold text-amber-950 tabular-nums dark:text-amber-200">
                          {formatDop(row.amount, { decimals: 0 })}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-text-secondary">
                        Inversión #{formatInvestmentCode(row.investmentCode)} ·{' '}
                        {row.isFullWithdrawal ? 'Retiro total' : 'Retiro parcial'}
                        {row.notes ? ` · ${row.notes}` : ''}
                      </p>
                    </div>
                  </Link>
                  {canPayInterest && (
                    <Link
                      href={`/inversionistas/${row.investor.id}/pagar?investmentId=${row.investmentId}&mode=withdrawal&from=agenda`}
                      className="inline-flex h-8 shrink-0 items-center rounded-full bg-action-primary px-3.5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover"
                    >
                      Entregar
                    </Link>
                  )}
                </div>
              ))}
              {selectedEvents.map((event) => {
              const type = eventTypes[getAgendaEventType(event.category)];
              const Icon = type.icon;
              const person = event.client
                ? `${event.client.firstName} ${event.client.lastName}`
                : event.description;
              const completed = event.status === 'COMPLETED';
              return (
                <div
                  key={event.id}
                  className={cn(
                    'flex items-center gap-3 rounded-2xl border border-border-soft bg-surface-subtle/50 p-3.5 transition hover:border-border-strong-ui',
                    completed && 'opacity-65',
                  )}
                >
                  <button
                    type="button"
                    disabled={togglingId === event.id}
                    aria-label={completed ? 'Marcar como pendiente' : 'Marcar como completado'}
                    onClick={() => void toggleCompleted(event)}
                    className="flex size-8 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:text-primary"
                  >
                    {completed ? (
                      <CheckCircle2 className="h-5 w-5 text-primary" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditor(event)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none"
                  >
                    <span
                      className={cn(
                        'flex size-10 shrink-0 items-center justify-center rounded-xl',
                        type.tone,
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          'block truncate text-sm font-bold text-text-primary',
                          completed && 'line-through',
                        )}
                      >
                        {event.title}
                      </span>
                      {person ? (
                        <span className="mt-0.5 block truncate text-xs text-text-secondary">
                          {person}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-text-secondary tabular-nums">
                      <Clock className="h-3 w-3" />
                      {event.time || 'Sin hora'}
                    </span>
                  </button>
                </div>
              );
            })}
            </>
          )}
        </div>
      </section>

      {editor !== undefined && (
        <EventEditor
          event={editor}
          date={selectedDate}
          assignees={assignees}
          currentUserId={user?.id ?? ''}
          canDelete={canDeleteTasks}
          onClose={() => setEditor(undefined)}
          onSave={save}
          onDelete={remove}
        />
      )}
    </div>
  );
}
