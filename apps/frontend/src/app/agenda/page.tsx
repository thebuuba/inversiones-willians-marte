'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Banknote,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  House,
  Phone,
  Plus,
  UserRoundCheck,
  Users,
  X,
} from 'lucide-react';
import type { CreateTaskDto, TaskItem, TaskStatus } from '@inversiones/shared';
import { getTasks, createTask, updateTask, deleteTask } from '@/lib/api/tasks';
import { getUsers, type UserItem } from '@/lib/api/users';
import { useAuth } from '@/lib/auth-context';
import { formatDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import {
  buildAgendaMonth,
  getAgendaDate,
  getAgendaDayEvents,
  getAgendaEventType,
  type AgendaEventType,
} from '@/components/agenda/agenda.helpers';
import { CollectionFollowUpPanel } from '@/components/agenda/collection-follow-up';

const eventTypes = {
  cobro: {
    label: 'Cobro',
    icon: Banknote,
    tone: 'bg-state-success-bg text-state-success',
    dot: 'bg-state-success-dot',
  },
  visita: {
    label: 'Visita',
    icon: House,
    tone: 'bg-state-warning-bg text-state-warning',
    dot: 'bg-state-warning-dot',
  },
  llamada: {
    label: 'Llamada',
    icon: Phone,
    tone: 'bg-state-info-bg text-state-info',
    dot: 'bg-state-info-dot',
  },
  reunion: {
    label: 'Reunión',
    icon: Users,
    tone: 'bg-state-neutral-bg text-state-neutral',
    dot: 'bg-state-neutral-dot',
  },
};

const inputClass =
  'mt-1.5 h-11 w-full rounded-xl border border-border-strong-ui bg-card px-3 text-sm text-text-primary outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary-border';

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
  assignees: UserItem[];
  currentUserId: string;
  canDelete: boolean;
  onClose: () => void;
  onSave: (values: CreateTaskDto & { status: TaskStatus }) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const shouldReduceMotion = useReducedMotion();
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
    dialogRef.current?.showModal();
    dialogRef.current?.querySelector<HTMLInputElement>('input')?.focus();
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
    } as UserItem);
  }

  return (
    <motion.dialog
      ref={dialogRef}
      initial={{ opacity: shouldReduceMotion ? 1 : 0, scale: shouldReduceMotion ? 1 : 0.88 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={
        shouldReduceMotion
          ? { duration: 0 }
          : {
              scale: { type: 'spring', stiffness: 380, damping: 20, mass: 0.8 },
              opacity: { duration: 0.14 },
            }
      }
      aria-labelledby="agenda-editor-title"
      onCancel={(e) => {
        if (saving) e.preventDefault();
        else onClose();
      }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-[20px] border border-border-soft bg-card p-6 text-text-primary shadow-modal backdrop:bg-black/40"
    >
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 id="agenda-editor-title" className="text-xl font-bold">
          {event ? 'Editar evento' : 'Nuevo evento'}
        </h2>
        <button
          type="button"
          aria-label="Cerrar"
          disabled={saving}
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-semibold">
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
        <label className="block text-sm font-semibold">
          Persona o detalle
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
            placeholder="Nombre o detalles del evento"
          />
        </label>
        <label className="block text-sm font-semibold">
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
          <label className="block text-sm font-semibold">
            Fecha
            <input
              type="date"
              required
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block text-sm font-semibold">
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
          <label className="block text-sm font-semibold">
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
          <label className="block text-sm font-semibold">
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
            className="rounded-xl bg-state-danger-bg px-3 py-2 text-sm font-semibold text-state-danger"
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
              className="mr-auto h-10 px-2 text-sm font-semibold text-state-danger disabled:opacity-50"
            >
              Eliminar
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="h-10 rounded-xl border border-border-strong-ui px-4 text-sm font-semibold text-text-secondary disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-10 rounded-xl bg-text-primary px-5 text-sm font-semibold text-text-inverse disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar evento'}
          </button>
        </div>
      </form>
    </motion.dialog>
  );
}

export default function AgendaPage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<TaskItem[]>([]);
  const [selectedDate, setSelectedDate] = useState(getAgendaDate);
  const [viewingMonth, setViewingMonth] = useState(() => getAgendaDate().slice(0, 7));
  const [deskTab, setDeskTab] = useState<'cobranza' | 'agenda'>('cobranza');
  const [editor, setEditor] = useState<TaskItem | null | undefined>(undefined);
  const [assignees, setAssignees] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [collectionSummary, setCollectionSummary] = useState({ count: 0, totalOverdue: 0 });
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setEvents(await getTasks());
    } catch {
      setError('No se pudo cargar la agenda.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    let active = true;
    getUsers()
      .then((people) => {
        if (active) setAssignees(people);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user?.role]);

  const cells = buildAgendaMonth(`${viewingMonth}-01`);
  const selectedEvents = getAgendaDayEvents(events, selectedDate);
  const pendingSelectedCount = selectedEvents.filter((e) => e.status !== 'COMPLETED').length;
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
    setEvents((current) =>
      editor
        ? current.map((event) => (event.id === saved.id ? saved : event))
        : [...current, saved],
    );
    const date = getAgendaDate(saved.dueDate!);
    setSelectedDate(date);
    setViewingMonth(date.slice(0, 7));
    setDeskTab('agenda');
  }

  async function remove() {
    if (!editor) return;
    await deleteTask(editor.id);
    setEvents((current) => current.filter((event) => event.id !== editor.id));
  }

  async function toggleCompleted(event: TaskItem) {
    if (togglingId) return;
    setTogglingId(event.id);
    const nextStatus: TaskStatus = event.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    try {
      const updated = await updateTask(event.id, { status: nextStatus });
      setEvents((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } finally {
      setTogglingId(null);
    }
  }

  const handleCollectionSummary = useCallback((summary: { count: number; totalOverdue: number }) => {
    setCollectionSummary(summary);
  }, []);

  return (
    <div className="min-h-screen w-full space-y-4 bg-page px-4 pb-8 pt-2 font-sans text-text-primary sm:px-6">
      {/* 5 + 7 Daily Collection Desk */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* Left 5 cols: Lime Daily Pulse + Compact Interactive Calendar */}
        <div className="space-y-4 xl:col-span-5">
          {/* Lime Daily Pulse Banner */}
          <section className="iwm-cash-card-gradient rounded-[20px] p-5 text-white shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/80">
                  Mesa diaria de cobro y agenda
                </p>
                <h1 className="mt-1 text-[26px] font-bold leading-tight tracking-[-0.025em]">
                  {dayLabel}
                </h1>
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => setEditor(null)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-bold text-[#111315] transition hover:bg-white/90 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Nuevo evento
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-white/15 px-3.5 py-2.5 backdrop-blur-xs">
                <p className="text-[11px] font-medium text-white/80">Seguimientos urgentes</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums">
                  {collectionSummary.count} ·{' '}
                  <span className="text-sm font-semibold">
                    {formatDop(collectionSummary.totalOverdue)}
                  </span>
                </p>
              </div>
              <div className="rounded-2xl bg-white/15 px-3.5 py-2.5 backdrop-blur-xs">
                <p className="text-[11px] font-medium text-white/80">Eventos ({dayLabel})</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums">
                  {selectedEvents.length}{' '}
                  <span className="text-xs font-medium text-white/85">
                    ({pendingSelectedCount} pend.)
                  </span>
                </p>
              </div>
            </div>
          </section>

          {/* Compact Monthly Calendar */}
          <section
            aria-label="Calendario mensual"
            className="min-w-0 rounded-[20px] border border-border-soft bg-card p-5 shadow-card"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold capitalize">
                {monthLabel.replace(' de ', ' ')}
              </h2>
              <div className="flex items-center gap-1.5">
                {selectedDate !== today ? (
                  <button
                    type="button"
                    onClick={goToday}
                    className="h-8 rounded-lg bg-surface-subtle px-2.5 text-xs font-semibold text-text-secondary transition hover:text-text-primary"
                  >
                    Hoy
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label="Mes anterior"
                  onClick={() => changeMonth(-1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-subtle transition hover:bg-surface-muted-ui"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Mes siguiente"
                  onClick={() => changeMonth(1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-subtle transition hover:bg-surface-muted-ui"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mb-2 grid grid-cols-7 text-center text-[10px] font-bold uppercase tracking-wider text-text-muted">
              {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {cells.map((date, index) => {
                if (!date) return <div aria-hidden="true" key={`blank-${index}`} />;
                const dayEvents = getAgendaDayEvents(events, date);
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
                    aria-label={`${new Date(`${date}T12:00:00Z`).toLocaleDateString('es-DO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}, ${dayEvents.length} eventos`}
                    onClick={() => {
                      setSelectedDate(date);
                      setDeskTab('agenda');
                    }}
                    className={cn(
                      'relative flex min-h-[48px] flex-col items-center justify-between rounded-xl py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-border',
                      isSelected
                        ? 'bg-text-primary text-text-inverse shadow-card'
                        : isToday
                          ? 'border border-accent-lime bg-primary-soft/60 text-text-primary'
                          : 'bg-surface-subtle/70 text-text-primary hover:bg-surface-muted-ui',
                    )}
                  >
                    <span className="tabular-nums">{Number(date.slice(-2))}</span>
                    <span aria-hidden="true" className="flex h-1.5 items-center justify-center gap-1">
                      {types.slice(0, 3).map((type) => (
                        <span
                          key={type}
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            isSelected ? 'bg-accent-lime' : eventTypes[type].dot,
                          )}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1.5 border-t border-border-soft pt-3 text-[11px] text-text-secondary">
              {Object.entries(eventTypes).map(([key, type]) => (
                <span key={key} className="flex items-center gap-1.5">
                  <span className={cn('h-2 w-2 rounded-full', type.dot)} />
                  {type.label}
                </span>
              ))}
            </div>
          </section>
        </div>

        {/* Right 7 cols: Unified Action Queue (Prioridades de cobro + Agenda del día) */}
        <section className="min-w-0 rounded-[20px] border border-border-soft bg-card p-5 shadow-card sm:p-6 xl:col-span-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border-soft pb-4">
            <div className="inline-flex rounded-full bg-surface-subtle p-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={deskTab === 'cobranza'}
                onClick={() => setDeskTab('cobranza')}
                className={cn(
                  'inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-xs font-semibold transition',
                  deskTab === 'cobranza'
                    ? 'bg-text-primary text-text-inverse shadow-card'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                <UserRoundCheck className="h-3.5 w-3.5" />
                Prioridades de cobro
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                    deskTab === 'cobranza'
                      ? 'bg-white/20 text-text-inverse'
                      : 'bg-state-danger-bg text-state-danger',
                  )}
                >
                  {collectionSummary.count}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={deskTab === 'agenda'}
                onClick={() => setDeskTab('agenda')}
                className={cn(
                  'inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-xs font-semibold transition',
                  deskTab === 'agenda'
                    ? 'bg-text-primary text-text-inverse shadow-card'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Agenda · {dayLabel}
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                    deskTab === 'agenda'
                      ? 'bg-white/20 text-text-inverse'
                      : 'bg-surface-muted-ui text-text-secondary',
                  )}
                >
                  {selectedEvents.length}
                </span>
              </button>
            </div>

            {deskTab === 'agenda' ? (
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-surface-subtle px-3 text-xs font-semibold text-text-primary transition hover:bg-surface-muted-ui"
              >
                <Plus className="h-3.5 w-3.5" />
                Agendar en {dayLabel}
              </button>
            ) : null}
          </div>

          {/* Keep CollectionFollowUpPanel mounted (visually toggled) so its count stays live */}
          <div className={cn(deskTab !== 'cobranza' && 'hidden')}>
            <CollectionFollowUpPanel embedded onCountChange={handleCollectionSummary} />
          </div>

          {deskTab === 'agenda' ? (
            <div aria-labelledby="agenda-day-title">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 id="agenda-day-title" className="text-base font-bold">
                    Eventos para {dayLabel}
                  </h2>
                  <p className="text-xs text-text-secondary" aria-live="polite">
                    {selectedEvents.length} evento(s) programado(s)
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {loading ? (
                  <div role="status" className="space-y-3">
                    <span className="sr-only">Cargando agenda...</span>
                    {[0, 1, 2].map((row) => (
                      <div
                        className="h-16 animate-pulse rounded-xl bg-surface-muted-ui"
                        key={row}
                      />
                    ))}
                  </div>
                ) : error ? (
                  <div
                    role="alert"
                    className="rounded-xl bg-state-danger-bg px-4 py-6 text-center text-sm text-state-danger"
                  >
                    <p>{error}</p>
                    <button
                      type="button"
                      onClick={() => void load()}
                      className="mt-3 h-9 rounded-xl bg-text-primary px-4 font-semibold text-text-inverse"
                    >
                      Reintentar
                    </button>
                  </div>
                ) : selectedEvents.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-2xl bg-surface-subtle px-4 py-12 text-center">
                    <Clock className="h-7 w-7 text-text-muted" />
                    <p className="text-sm font-semibold">Día libre, sin eventos</p>
                    <p className="text-xs text-text-secondary">
                      Programa una visita, llamada o cobro para {dayLabel}.
                    </p>
                    <button
                      type="button"
                      onClick={() => setEditor(null)}
                      className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Nuevo evento
                    </button>
                  </div>
                ) : (
                  selectedEvents.map((event) => {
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
                          'flex items-center gap-3 rounded-2xl border border-border-soft bg-surface-subtle/60 p-3 transition hover:border-border-strong-ui',
                          completed && 'opacity-65',
                        )}
                      >
                        <button
                          type="button"
                          disabled={togglingId === event.id}
                          aria-label={
                            completed ? 'Marcar como pendiente' : 'Marcar como completado'
                          }
                          onClick={() => void toggleCompleted(event)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:text-primary"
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
                              'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                              type.tone,
                            )}
                          >
                            <Icon className="h-5 w-5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span
                              className={cn(
                                'block text-sm font-bold text-text-primary',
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
                          <span className="flex shrink-0 items-center gap-1 rounded-full bg-card px-2.5 py-1 text-[11px] font-medium text-text-secondary tabular-nums">
                            <Clock className="h-3 w-3" />
                            {event.time || 'Sin hora'}
                          </span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {editor !== undefined && (
        <EventEditor
          event={editor}
          date={selectedDate}
          assignees={assignees}
          currentUserId={user?.id ?? ''}
          canDelete={user?.role === 'ADMIN'}
          onClose={() => setEditor(undefined)}
          onSave={save}
          onDelete={remove}
        />
      )}
    </div>
  );
}
