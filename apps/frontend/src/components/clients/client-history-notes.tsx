'use client';

import { useMemo, useState } from 'react';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { TableRowSkeleton } from '@/components/ui/polymet-skeleton';
import { api } from '@/lib/api';
import { updateClient } from '@/lib/api/clients';
import { useAuth } from '@/lib/auth-context';
import { useClientCache } from '@/lib/use-client-cache';
import { buildClientProfileGroups } from './client-detail.helpers';
import { parseClientNotes, type ClientNote } from './client-notes';
import type { ApiResponse, ClientDetail } from '@inversiones/shared';
import { FileText, Pencil, Plus, Trash2, X } from 'lucide-react';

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

const historyDots: Record<string, string> = {
  Pago: 'bg-state-success-dot',
  Cliente: 'bg-state-info-dot',
  Préstamo: 'bg-primary',
  Nota: 'bg-state-warning-dot',
  Documento: 'bg-state-neutral-dot',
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
  return (
    <div className="p-6">
      {error && <LoadError message={error} retry={retry} />}
      {loading && !events ? (
        <div
          aria-label="Cargando historial"
          role="status"
          className="h-40 overflow-hidden rounded-2xl bg-card"
        >
          <TableRowSkeleton rows={2} />
        </div>
      ) : events?.length ? (
        <ol className="ml-1 space-y-6 border-l border-border-soft pl-6">
          {events.map((event, index) => (
            <li
              key={`${event.id}-${index}`}
              className="relative text-xs text-text-secondary [overflow-wrap:anywhere]"
            >
              <span
                className={`absolute -left-[29.5px] top-1 size-2.5 rounded-full ring-4 ring-card ${historyDots[event.type] ?? 'bg-state-neutral-dot'}`}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  {event.type}{' '}
                  {event.amount != null && (
                    <ScaledMoney
                      value={Number(event.amount)}
                      decimals={2}
                      className="ml-2 font-bold text-primary"
                    />
                  )}
                </span>
                <time dateTime={event.createdAt}>{fmtDate(event.createdAt)}</time>
              </div>
              <h3 className="mt-1 text-sm font-bold text-text-primary">{event.title}</h3>
              {event.detail && <p className="mt-1">{event.detail}</p>}
              <p className="mt-1 text-text-muted">{event.author}</p>
            </li>
          ))}
        </ol>
      ) : (
        !error && (
          <p className="py-8 text-center text-sm text-text-secondary">
            Sin actividad registrada para este cliente.
          </p>
        )
      )}
    </div>
  );
}

export function ClientNotesBody({
  client,
  onNotesChange,
}: {
  client: ClientDetail;
  onNotesChange: (notes: string) => void;
}) {
  const { user } = useAuth();
  const notes = useMemo(() => parseClientNotes(client.notes), [client.notes]);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function edit(note?: ClientNote) {
    setError('');
    setDraft(note?.text ?? '');
    setEditing(note?.id ?? 'new');
  }

  async function persistNotes(updated: ClientNote[]) {
    if (saving) return;
    setSaving(true);
    setError('');
    const serialized = JSON.stringify(updated);
    try {
      await updateClient(client.id, { notes: serialized });
      onNotesChange(serialized);
      setEditing(null);
      setDraft('');
    } catch {
      setError('No se pudieron guardar los cambios. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  function saveNote() {
    const text = draft.trim();
    if (!text || editing == null) return;
    if (editing === 'new') {
      const id = Math.max(0, ...notes.map((note) => note.id)) + 1;
      void persistNotes([
        ...notes,
        { id, text, author: user?.name ?? 'Sistema', date: fmtLong(new Date()) },
      ]);
    } else {
      void persistNotes(notes.map((note) => (note.id === editing ? { ...note, text } : note)));
    }
  }

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-bold text-text-primary">Notas internas</h2>
        <button
          type="button"
          disabled={saving || typeof editing === 'number'}
          aria-expanded={editing === 'new'}
          aria-label={editing === 'new' ? 'Cancelar nota' : 'Nueva nota'}
          onClick={() => (editing === 'new' ? setEditing(null) : edit())}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-soft px-4 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse disabled:opacity-50"
        >
          {editing === 'new' ? <X className="size-4" /> : <Plus className="size-4" />}
          {editing === 'new' ? 'Cancelar nota' : 'Nueva nota'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-state-danger">
          {error}
        </p>
      )}
      {editing != null && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            saveNote();
          }}
        >
          <textarea
            autoFocus
            aria-label="Nota interna"
            placeholder="Escribe una nota…"
            value={draft}
            disabled={saving}
            onChange={(event) => setDraft(event.target.value)}
            className="min-h-24 w-full rounded-xl border border-border-strong-ui bg-surface-subtle p-3 text-sm focus:border-primary"
          />
          <div className="mt-2 flex justify-end gap-2 text-xs font-bold">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setEditing(null);
                setError('');
              }}
              className="h-9 rounded-full border border-border-soft px-3 text-text-secondary transition hover:bg-surface-subtle disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              disabled={saving || !draft.trim()}
              className="h-9 rounded-full bg-primary px-3 text-text-inverse transition hover:bg-primary-hover disabled:opacity-50"
            >
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
      {!notes.length && editing == null && (
        <p className="text-xs text-text-muted">Sin notas registradas. Usa + para agregar una.</p>
      )}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {notes.map((note) => (
          <article
            key={note.id}
            className="rounded-2xl border border-amber-400/25 bg-amber-400/10 p-3.5 [overflow-wrap:anywhere]"
          >
            <div className="flex items-start gap-2">
              <FileText className="mt-0.5 size-4 shrink-0 text-state-warning" />
              <p className="min-w-0 whitespace-pre-wrap text-[13px] font-medium leading-relaxed">
                {note.text}
              </p>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-text-secondary">
              <span className="text-xs">
                {[note.author, note.date].filter(Boolean).join(' · ')}
              </span>
              <div className="flex shrink-0">
                <button
                  type="button"
                  aria-label="Editar nota"
                  disabled={saving || editing != null}
                  className="rounded-full p-2 hover:bg-card hover:text-primary disabled:opacity-50"
                  onClick={() => edit(note)}
                >
                  <Pencil className="size-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Eliminar nota"
                  disabled={saving || editing != null}
                  className="rounded-full p-2 hover:bg-state-danger-bg hover:text-state-danger disabled:opacity-50"
                  onClick={() => {
                    if (window.confirm('¿Eliminar esta nota?'))
                      void persistNotes(notes.filter((item) => item.id !== note.id));
                  }}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function ClientInfoGrid({ clientData }: { clientData: ClientDetail }) {
  const originalGroups = buildClientProfileGroups(clientData);
  const identity = originalGroups.find((group) => group.title === 'Identificación y contacto');
  const personal = originalGroups.find((group) => group.title === 'Datos personales');
  const work = originalGroups.find((group) => group.title === 'Información laboral');
  const groups = [
    { title: 'Datos personales', items: [
      { label: 'Nombres', value: clientData.firstName },
      { label: 'Apellidos', value: clientData.lastName },
      ...(identity?.items.filter((item) => item.label === 'Cédula') ?? []),
      ...(personal?.items.filter((item) => ['Estado civil', 'Fecha de nacimiento'].includes(item.label)) ?? []),
    ] },
    { title: 'Contacto', items: identity?.items.filter((item) => ['Teléfono', 'Correo electrónico', 'Dirección'].includes(item.label)) ?? [] },
    { title: 'Trabajo e ingresos', items: work?.items.filter((item) => ['Ocupación', 'Lugar de trabajo', 'Ingreso mensual'].includes(item.label)) ?? [
      { label: 'Ocupación', value: '—' },
      { label: 'Lugar de trabajo', value: '—' },
      { label: 'Ingreso mensual', value: '—' },
    ] },
    { title: 'Información adicional', items: [
      ...(identity?.items.filter((item) => ['Tel. alternativo', 'Ciudad / Provincia', 'Cliente desde'].includes(item.label)) ?? []),
      ...(personal?.items.filter((item) => !['Estado civil', 'Fecha de nacimiento'].includes(item.label)) ?? []),
      ...(work?.items.filter((item) => ['Tipo de ingreso', 'Antigüedad'].includes(item.label)) ?? []),
    ] },
    ...originalGroups.filter((group) => !['Identificación y contacto', 'Datos personales', 'Información laboral'].includes(group.title)),
  ];
  const markers = ['bg-violet-500', 'bg-primary', 'bg-amber-500'];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-3">
      {groups.map((group, index) => (
        <section key={group.title} className={`rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 ${index > 2 ? 'lg:col-span-3' : ''}`}>
          <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-text-primary">
            <span aria-hidden="true" className={`h-5 w-1.5 rounded-full ${markers[index % markers.length]}`} />
            {group.title}
          </h2>
          <dl className={`mt-4 grid gap-3.5 ${index > 2 ? 'sm:grid-cols-2 lg:grid-cols-3' : ''}`}>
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
