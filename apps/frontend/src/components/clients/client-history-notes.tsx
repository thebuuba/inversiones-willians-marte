'use client';

import { useMemo, useState } from 'react';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { TableRowSkeleton } from '@/components/ui/polymet-skeleton';
import { api } from '@/lib/api';
import { updateClient } from '@/lib/api/clients';
import { useAuth } from '@/lib/auth-context';
import { useClientCache } from '@/lib/use-client-cache';
import { buildClientProfileGroups } from './client-detail.helpers';
import { getClientContactLinks } from './client-contact-links';
import { parseClientNotes, type ClientNote } from './client-notes';
import type { ApiResponse, ClientDetail } from '@inversiones/shared';
import {
  FileText,
  HandCoins,
  Landmark,
  Pencil,
  Phone,
  StickyNote,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';

export const fmtDate = (s: string | Date) =>
  new Date(s).toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' });

const fmtLong = (s: string | Date) =>
  new Date(s).toLocaleDateString('es-DO', { dateStyle: 'long' });

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-state-danger-bg p-4 text-xs font-semibold text-state-danger"
    >
      {message}
      <button
        type="button"
        className="h-9 rounded-full bg-card px-3 text-text-primary shadow-soft"
        onClick={retry}
      >
        Reintentar
      </button>
    </div>
  );
}

interface ClientHistoryEntryRaw {
  id: string;
  type: string;
  title: string;
  detail?: string;
  amount?: number;
  author: string;
  createdAt: string;
}

const historyVisuals: Record<string, { icon: typeof FileText; className: string }> = {
  Pago: {
    icon: HandCoins,
    className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  Nota: {
    icon: StickyNote,
    className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  },
  Préstamo: {
    icon: Landmark,
    className: 'bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300',
  },
  Documento: {
    icon: FileText,
    className: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  },
  Cliente: {
    icon: UserRound,
    className: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  },
};

const defaultHistoryVisual = {
  icon: UserRound,
  className: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
};

export function ClientHistoryTab({ clientId }: { clientId: number }) {
  const {
    data: events,
    loading,
    error,
    retry,
  } = useClientCache(
    `client-history:${clientId}`,
    async () =>
      (await api.get<ApiResponse<ClientHistoryEntryRaw[]>>(`/audit/client/${clientId}/history`))
        .data.data,
    30_000,
    'No se pudo cargar el historial.',
  );
  const [visibleCount, setVisibleCount] = useState(8);
  const visibleEvents = (events ?? []).slice(0, visibleCount);

  return (
    <div className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
      {error && (
        <div className="mb-4">
          <LoadError message={error} retry={retry} />
        </div>
      )}
      {loading && !events ? (
        <div
          aria-label="Cargando historial"
          role="status"
          className="h-40 overflow-hidden rounded-2xl bg-card"
        >
          <TableRowSkeleton rows={2} />
        </div>
      ) : events?.length ? (
        <>
          <ol>
            {visibleEvents.map((event, index) => {
              const visual = historyVisuals[event.type] ?? defaultHistoryVisual;
              const Icon = visual.icon;
              return (
                <li
                  key={`${event.id}-${index}`}
                  className="relative flex gap-4 pb-6 last:pb-0 [overflow-wrap:anywhere]"
                >
                  {index < visibleEvents.length - 1 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-10 bottom-0 left-5 border-l border-dashed border-border-soft"
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className={`flex size-10 shrink-0 items-center justify-center rounded-full ${visual.className}`}
                  >
                    <Icon className="size-[18px]" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 pt-0.5 sm:flex-row sm:items-start sm:gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-text-primary">
                        {event.title}
                        {event.amount != null ? (
                          <ScaledMoney
                            value={Number(event.amount)}
                            decimals={2}
                            className="ml-2 font-bold text-primary"
                          />
                        ) : null}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-text-muted">
                        {[event.detail, event.author].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <time
                      dateTime={event.createdAt}
                      className="shrink-0 text-xs font-medium text-text-muted tabular-nums"
                    >
                      {fmtDate(event.createdAt)}
                    </time>
                  </div>
                </li>
              );
            })}
          </ol>
          {events.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((n) => n + 8)}
              className="mt-5 h-10 w-full rounded-full bg-surface-subtle text-sm font-semibold text-text-primary transition hover:bg-surface-muted-ui"
            >
              Ver más actividad
            </button>
          )}
        </>
      ) : !error ? (
        <p className="py-8 text-center text-sm text-text-secondary">
          Sin actividad registrada para este cliente.
        </p>
      ) : null}
    </div>
  );
}

const noteCardTones = [
  'bg-sky-50 dark:bg-sky-500/10',
  'bg-amber-50 dark:bg-amber-500/10',
  'bg-violet-50 dark:bg-violet-500/10',
  'bg-emerald-50 dark:bg-emerald-500/10',
];

export function ClientNotesBody({
  client,
  onNotesChange,
}: {
  client: ClientDetail;
  onNotesChange: (notes: string) => void;
}) {
  const { user } = useAuth();
  const notes = useMemo(() => parseClientNotes(client.notes), [client.notes]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  function edit(note: ClientNote) {
    setError('');
    setDraft(note.text);
    setEditingId(note.id);
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft('');
    setError('');
  }

  async function persistNotes(updated: ClientNote[]) {
    if (saving) return;
    setSaving(true);
    setError('');
    const serialized = JSON.stringify(updated);
    try {
      await updateClient(client.id, { notes: serialized });
      onNotesChange(serialized);
      setEditingId(null);
      setDraft('');
    } catch {
      setError('No se pudieron guardar los cambios. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  function saveNote() {
    const text = draft.trim();
    if (!text) return;
    if (editingId == null) {
      const id = Math.max(0, ...notes.map((note) => note.id)) + 1;
      void persistNotes([
        ...notes,
        { id, text, author: user?.name ?? 'Sistema', date: fmtLong(new Date()) },
      ]);
    } else {
      void persistNotes(notes.map((note) => (note.id === editingId ? { ...note, text } : note)));
    }
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[20rem_1fr]">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          saveNote();
        }}
        className="space-y-3 rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5"
      >
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="client-new-note"
            className="text-sm font-bold text-text-primary"
          >
            {editingId != null ? 'Editar nota' : 'Nueva nota'}
          </label>
          {editingId != null ? (
            <button
              type="button"
              onClick={cancelEdit}
              className="text-xs font-semibold text-text-muted hover:text-text-primary"
            >
              Cancelar
            </button>
          ) : null}
        </div>
        {error && (
          <p role="alert" className="text-xs font-medium text-state-danger">
            {error}
          </p>
        )}
        <textarea
          id="client-new-note"
          aria-label="Nota interna"
          placeholder="Escribe algo sobre el cliente…"
          value={draft}
          disabled={saving}
          onChange={(event) => setDraft(event.target.value)}
          className="min-h-28 w-full resize-none rounded-2xl border border-border-soft bg-surface-subtle/50 px-3 py-2.5 text-sm text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary focus:bg-card focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={saving || !draft.trim()}
          className="inline-flex h-10 w-full items-center justify-center rounded-full bg-action-primary text-sm font-semibold text-action-foreground shadow-sm shadow-emerald-500/20 transition hover:bg-action-primary-hover disabled:opacity-50"
        >
          {saving
            ? 'Guardando…'
            : editingId != null
              ? 'Guardar cambios'
              : 'Guardar nota'}
        </button>
      </form>

      {!notes.length ? (
        <div className="rounded-panel bg-card p-8 text-center text-sm text-text-muted shadow-card dark:ring-1 dark:ring-white/5">
          Sin notas registradas. Escribe la primera a la izquierda.
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {notes.map((note, index) => (
            <li
              key={note.id}
              className={`group flex min-h-36 flex-col justify-between gap-4 rounded-panel p-5 shadow-card transition-transform duration-200 hover:-translate-y-0.5 hover:-rotate-1 motion-reduce:transform-none [overflow-wrap:anywhere] ${noteCardTones[index % noteCardTones.length]}`}
            >
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-text-primary text-pretty">
                {note.text}
              </p>
              <div className="flex items-center justify-between gap-2 text-xs text-text-muted">
                <span className="min-w-0 truncate">
                  <span className="font-bold text-text-primary">{note.author}</span>
                  {note.date ? ` · ${note.date}` : ''}
                </span>
                <div className="flex shrink-0 items-center gap-0.5">
                  {confirmingId === note.id ? (
                    <>
                      <span className="font-semibold text-state-danger">¿Eliminar?</span>
                      <button
                        type="button"
                        aria-label="Confirmar eliminación"
                        disabled={saving}
                        onClick={() => {
                          setConfirmingId(null);
                          void persistNotes(notes.filter((item) => item.id !== note.id));
                        }}
                        className="rounded-full px-2 py-1 text-[11px] font-bold text-state-danger transition hover:bg-state-danger-bg disabled:opacity-50"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        aria-label="Cancelar eliminación"
                        onClick={() => setConfirmingId(null)}
                        className="rounded-full p-1 text-text-muted transition hover:bg-card hover:text-text-primary"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        aria-label="Editar nota"
                        disabled={saving}
                        onClick={() => edit(note)}
                        className="rounded-full p-2 text-text-muted transition hover:bg-card hover:text-primary disabled:opacity-50"
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Eliminar nota"
                        disabled={saving}
                        onClick={() => setConfirmingId(note.id)}
                        className="rounded-full p-2 text-text-muted transition hover:bg-state-danger-bg hover:text-state-danger disabled:opacity-50"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase() || '?';
}

function isFilledItem(item: { value: string }): boolean {
  const value = item.value.trim();
  return value.length > 0 && value !== '—';
}

export function ClientInfoGrid({ clientData }: { clientData: ClientDetail }) {
  const originalGroups = buildClientProfileGroups(clientData);
  const identity = originalGroups.find((group) => group.title === 'Identificación y contacto');
  const personal = originalGroups.find((group) => group.title === 'Datos personales');
  const work = originalGroups.find((group) => group.title === 'Información laboral');

  const groups = [
    {
      title: 'Datos personales',
      items: [
        { label: 'Nombres', value: clientData.firstName?.trim() || '—' },
        { label: 'Apellidos', value: clientData.lastName?.trim() || '—' },
        ...(identity?.items.filter((item) => item.label === 'Cédula') ?? []),
        ...(personal?.items.filter((item) => item.label === 'Fecha de nacimiento') ?? []),
        ...(personal?.items.filter((item) => item.label === 'Estado civil') ?? []),
      ],
    },
    {
      title: 'Contacto',
      items: (
        identity?.items.filter((item) =>
          ['Teléfono', 'Correo electrónico', 'Dirección'].includes(item.label),
        ) ?? []
      ).map((item) =>
        item.label === 'Correo electrónico' ? { ...item, label: 'Correo' } : item,
      ),
    },
    {
      title: 'Trabajo e ingresos',
      items: work
        ? work.items
            .filter((item) =>
              ['Ocupación', 'Lugar de trabajo', 'Ingreso mensual'].includes(item.label),
            )
            .map((item) =>
              item.label === 'Lugar de trabajo' ? { ...item, label: 'Negocio o empresa' } : item,
            )
        : [
            { label: 'Ocupación', value: '—' },
            { label: 'Negocio o empresa', value: '—' },
            { label: 'Ingreso mensual', value: '—' },
          ],
    },
  ];
  const topMarkers = ['bg-violet-500', 'bg-sky-500', 'bg-amber-500'];

  const contacts: Array<{ name: string; role: string; phone: string | null }> = [];
  if (clientData.guarantorName?.trim()) {
    contacts.push({
      name: clientData.guarantorName.trim(),
      role: ['Garante', clientData.guarantorRelation?.trim()].filter(Boolean).join(' · '),
      phone: clientData.guarantorPhone ?? null,
    });
  }
  if (clientData.referenceName?.trim()) {
    contacts.push({
      name: clientData.referenceName.trim(),
      role: 'Referencia personal',
      phone: clientData.referencePhone ?? null,
    });
  }

  const extraBaseItems = [
    ...(identity?.items.filter((item) =>
      ['Tel. alternativo', 'Ciudad / Provincia', 'Cliente desde'].includes(item.label),
    ) ?? []),
    ...(personal?.items.filter(
      (item) => !['Estado civil', 'Fecha de nacimiento'].includes(item.label),
    ) ?? []),
    ...(work?.items.filter((item) => ['Tipo de ingreso', 'Antigüedad'].includes(item.label)) ?? []),
  ];
  const extraGroups = [
    { title: 'Información adicional', items: extraBaseItems.filter(isFilledItem) },
    ...originalGroups
      .filter(
        (group) =>
          ![
            'Identificación y contacto',
            'Datos personales',
            'Información laboral',
            'Garante y referencia',
          ].includes(group.title),
      )
      .map((group) => ({ ...group, items: group.items.filter(isFilledItem) })),
  ].filter((group) => group.items.length > 0);
  const extraMarkers = ['bg-teal-500', 'bg-rose-500'];

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 lg:grid-cols-3">
        {groups.map((group, index) => (
          <section
            key={group.title}
            className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-text-primary">
              <span
                aria-hidden="true"
                className={`h-5 w-1.5 rounded-full ${topMarkers[index % topMarkers.length]}`}
              />
              {group.title}
            </h2>
            <dl className="mt-4 grid gap-3.5">
              {group.items.map((item) => (
                <div key={item.label} className="min-w-0 [overflow-wrap:anywhere]">
                  <dt className="text-xs font-medium text-text-muted">{item.label}</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-text-primary">{item.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>

      <section className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
        <h3 className="text-base font-bold tracking-tight text-text-primary">
          Garantes y referencias
        </h3>
        {contacts.length > 0 ? (
          <ul className="mt-4 grid gap-3 md:grid-cols-3">
            {contacts.map((contact, index) => {
              const telHref = getClientContactLinks(contact.phone).callHref;
              return (
                <li
                  key={`${contact.name}-${index}`}
                  className="flex items-center gap-3 rounded-2xl bg-surface-subtle p-3"
                >
                  <span
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-500 text-xs font-bold text-white"
                  >
                    {getInitials(contact.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-text-primary">
                      {contact.name}
                    </span>
                    <span className="block truncate text-xs text-text-muted">{contact.role}</span>
                  </div>
                  {telHref ? (
                    <a
                      href={telHref}
                      aria-label={`Llamar a ${contact.name}`}
                      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-text-primary shadow-soft transition-colors hover:bg-action-primary hover:text-action-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Phone className="size-4" aria-hidden="true" />
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-text-muted">Sin garantes ni referencias registradas.</p>
        )}
      </section>

      {extraGroups.map((group, index) => (
        <section
          key={group.title}
          className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-text-primary">
            <span
              aria-hidden="true"
              className={`h-5 w-1.5 rounded-full ${extraMarkers[index % extraMarkers.length]}`}
            />
            {group.title}
          </h2>
          <dl className="mt-4 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {group.items.map((item) => (
              <div key={item.label} className="min-w-0 [overflow-wrap:anywhere]">
                <dt className="text-xs font-medium text-text-muted">{item.label}</dt>
                <dd className="mt-0.5 text-sm font-semibold text-text-primary">{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
