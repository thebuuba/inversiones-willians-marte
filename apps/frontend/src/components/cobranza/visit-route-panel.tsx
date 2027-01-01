'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, MapPin, MessageCircle, Phone, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { todayInOffice } from '@/components/cash/cash-utils';
import { getClientContactLinks } from '@/components/clients/client-contact-links';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { actionMotionClass, roundActionClass, roundActionTones } from '@/components/ui/visual-system';
import { getClients, type ClientListItem } from '@/lib/api/clients';
import { getPortfolios, type PortfolioItem } from '@/lib/api/portfolios';
import { getUsers, type UserItem } from '@/lib/api/users';
import {
  addVisitRouteItem, deleteVisitRouteItem, generateVisitRoute, getVisitRoute, updateVisitRouteItem,
  type UpdateVisitRouteItemInput, type VisitRouteItem, type VisitRouteResponse, type VisitRouteStatus,
} from '@/lib/api/visit-routes';
import { useAuth } from '@/lib/auth-context';
import { toast } from '@/lib/toast';
import { useCacheRevalidationVersion } from '@/lib/use-client-cache';
import { usePermissions } from '@/lib/use-permissions';
import { cn } from '@/lib/utils';

const pillClass = `inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold ${actionMotionClass}`;
const primaryClass = `${pillClass} bg-action-primary text-action-foreground hover:bg-action-primary-hover disabled:opacity-50`;
const secondaryClass = `${pillClass} bg-surface-subtle text-text-primary hover:bg-primary-soft disabled:opacity-50`;
const fieldClass = 'h-11 min-w-0 rounded-xl border border-border-soft bg-card px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';
const statusLabels: Record<VisitRouteStatus, string> = {
  PENDING: 'Pendiente', COLLECTED: 'Cobrado', PROMISED: 'Promesa', NOT_HOME: 'No encontrado', SKIPPED: 'Omitido',
};
const statusClasses: Record<VisitRouteStatus, string> = {
  PENDING: 'bg-state-info-bg text-state-info',
  COLLECTED: 'bg-state-success-bg text-state-success',
  PROMISED: 'bg-state-warning-bg text-state-warning',
  NOT_HOME: 'bg-state-danger-bg text-state-danger',
  SKIPPED: 'bg-state-neutral-bg text-state-neutral',
};

function nextOfficeDay(date: string) {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

function IconHint({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="group relative inline-flex">
      {children}
      <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-text-primary px-2 py-1 text-xs text-card group-hover:block group-focus-within:block">
        {label}
      </span>
    </span>
  );
}

export function VisitRoutePanel() {
  const { user } = useAuth();
  const { isAdmin, can, role } = usePermissions();
  const isCollector = role === 'COLLECTOR';
  const canManage = !isCollector && (isAdmin || can('users.manage') || can('collections.manage'));
  // Remount the scope when permissions or identity change so a prior manager route is never retained.
  return user ? <VisitRouteScope key={`${user.id}:${canManage}`} userId={user.id} canManage={canManage} /> : null;
}

function VisitRouteScope({ userId, canManage }: { userId: string; canManage: boolean }) {
  const [date, setDate] = useState(todayInOffice);
  const [collectorId, setCollectorId] = useState('');
  const [staff, setStaff] = useState<UserItem[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(canManage);
  const [directoryError, setDirectoryError] = useState('');
  const [directoryAttempt, setDirectoryAttempt] = useState(0);
  const [portfolios, setPortfolios] = useState<PortfolioItem[]>([]);
  const [portfolioError, setPortfolioError] = useState('');
  const today = todayInOffice();
  const tomorrow = nextOfficeDay(today);
  const version = useCacheRevalidationVersion(['users', 'portfolios']);

  useEffect(() => {
    if (!canManage) return;
    let active = true;
    void getUsers().then((users) => {
      if (!active) return;
      const collectors = users.filter((entry) => entry.active && entry.role === 'COLLECTOR');
      const choices = collectors.length ? collectors : users.filter((entry) => entry.active && entry.role !== 'ADMIN');
      setStaff(choices);
      setCollectorId((previous) => choices.some((entry) => entry.id === previous) ? previous : choices[0]?.id ?? '');
      setDirectoryError('');
    }).catch(() => {
      if (active) setDirectoryError('No pudimos cargar los cobradores.');
    }).finally(() => {
      if (active) setDirectoryLoading(false);
    });
    void getPortfolios().then((items) => {
      if (active) { setPortfolios(items); setPortfolioError(''); }
    }).catch(() => {
      if (active) setPortfolioError('No pudimos cargar las carteras. Puedes generar la ruta sin filtro.');
    });
    return () => { active = false; };
  }, [canManage, directoryAttempt, version]);

  const effectiveCollectorId = canManage ? collectorId : userId;
  const ownRoute = effectiveCollectorId === userId;

  return (
    <section aria-label="Ruta de visitas" className="space-y-6">
      <div className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="flex items-center gap-2 text-[15px] font-bold text-text-primary">
            <MapPin aria-hidden="true" className="size-5 text-primary" />
            {!canManage || ownRoute ? date === today ? 'Mi ruta de hoy' : 'Mi ruta de visitas' : 'Ruta de visitas'}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {canManage ? (
              <label className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-text-secondary">
                Cobrador
                <select aria-label="Seleccionar cobrador" className={cn(fieldClass, 'max-w-full sm:max-w-64')} value={collectorId} onChange={(event) => setCollectorId(event.target.value)} disabled={directoryLoading || !staff.length}>
                  {!staff.length ? <option value="">{directoryLoading ? 'Cargando cobradores…' : 'Sin cobradores activos'}</option> : null}
                  {staff.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                </select>
              </label>
            ) : null}
            <button type="button" aria-pressed={date === today} className={cn(secondaryClass, date === today && 'bg-primary-soft text-primary')} onClick={() => setDate(today)}>Hoy</button>
            <button type="button" aria-pressed={date === tomorrow} className={cn(secondaryClass, date === tomorrow && 'bg-primary-soft text-primary')} onClick={() => setDate(tomorrow)}>Mañana</button>
            <label className="sr-only" htmlFor="visit-route-date">Fecha de la ruta</label>
            <input id="visit-route-date" type="date" value={date} className={cn(fieldClass, 'tabular-nums')} onChange={(event) => { if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value)) setDate(event.target.value); }} />
          </div>
        </div>
        {directoryError ? <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-state-danger">{directoryError}<button type="button" className={secondaryClass} onClick={() => setDirectoryAttempt((attempt) => attempt + 1)}>Reintentar</button></div> : null}
        {portfolioError ? <div role="status" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-state-warning">{portfolioError}<button type="button" className={secondaryClass} onClick={() => setDirectoryAttempt((attempt) => attempt + 1)}>Reintentar carteras</button></div> : null}
      </div>
      {effectiveCollectorId ? (
        <RouteWorkspace key={`${effectiveCollectorId}:${date}`} collectorId={effectiveCollectorId} routeDate={date} canManage={canManage} portfolios={portfolios} />
      ) : directoryLoading ? <div role="status" className="rounded-panel bg-card p-5 shadow-card"><span className="sr-only">Cargando ruta…</span><SkeletonBone className="h-20 w-full rounded-xl" /></div> : <p className="rounded-panel bg-card p-5 text-sm text-text-muted shadow-card">No hay personal activo disponible para asignar una ruta.</p>}
    </section>
  );
}

function RouteWorkspace({ collectorId, routeDate, canManage, portfolios }: { collectorId: string; routeDate: string; canManage: boolean; portfolios: PortfolioItem[] }) {
  const [route, setRoute] = useState<VisitRouteResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [portfolioId, setPortfolioId] = useState('');
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [clients, setClients] = useState<ClientListItem[]>([]);
  const [clientLoading, setClientLoading] = useState(false);
  const [clientError, setClientError] = useState('');
  const [clientAttempt, setClientAttempt] = useState(0);
  const [selectedClient, setSelectedClient] = useState<ClientListItem | null>(null);
  const [note, setNote] = useState('');
  const mounted = useRef(false);
  const mutationLock = useRef(false);
  const requestGeneration = useRef(0);
  const version = useCacheRevalidationVersion(`visit-routes:${collectorId}:${routeDate}`);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; requestGeneration.current += 1; };
  }, []);

  useEffect(() => {
    if (busy) return;
    const generation = ++requestGeneration.current;
    let active = true;
    void getVisitRoute({ collectorId, date: routeDate }).then((result) => {
      if (!active || generation !== requestGeneration.current) return;
      setRoute(result);
      setError('');
    }).catch(() => {
      if (active && generation === requestGeneration.current) setError('No pudimos actualizar la ruta. Reintenta para ver los datos actuales.');
    }).finally(() => {
      if (active && generation === requestGeneration.current) setLoading(false);
    });
    return () => { active = false; };
  }, [collectorId, routeDate, version, attempt, busy]);

  useEffect(() => {
    if (!adding) return;
    let active = true;
    const timer = setTimeout(() => {
      setClientLoading(true);
      setClientError('');
      void getClients(search.trim(), 20).then((result) => {
        if (active) setClients(result.data);
      }).catch(() => {
        if (active) { setClients([]); setClientError('No pudimos buscar los clientes.'); }
      }).finally(() => { if (active) setClientLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [adding, search, clientAttempt]);

  async function mutate(label: string, operation: () => Promise<unknown>, successMessage: string): Promise<boolean> {
    if (mutationLock.current) return false;
    mutationLock.current = true;
    requestGeneration.current += 1;
    setBusy(label);
    try {
      await operation();
      if (mounted.current) toast.success(successMessage);
      return true;
    } catch {
      if (mounted.current) toast.error('No se pudo guardar el cambio. Actualizaremos la ruta para comprobar su estado.');
      return false;
    } finally {
      mutationLock.current = false;
      if (mounted.current) { setBusy(null); setAttempt((value) => value + 1); }
    }
  }

  const items = route ? [...route.items].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)) : [];
  const disabled = Boolean(busy);
  const canEdit = canManage || route?.collectorId === collectorId;

  async function moveStop(index: number, direction: -1 | 1) {
    const neighbor = index + direction;
    if (!canManage || neighbor < 0 || neighbor >= items.length) return;
    const ordered = [...items];
    [ordered[index], ordered[neighbor]] = [ordered[neighbor], ordered[index]];
    // Normalize tied sort orders too; a swap alone cannot order equal values reliably.
    await mutate(items[index].id, async () => {
      for (let position = 0; position < ordered.length; position += 1) {
        if (ordered[position].sortOrder !== position + 1) await updateVisitRouteItem(ordered[position].id, { sortOrder: position + 1 });
      }
    }, 'Orden de visitas actualizado.');
  }

  return (
    <div className="space-y-6" aria-busy={loading || disabled}>
      {canManage ? (
        <div className="space-y-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-0 flex-1 flex-col gap-2 text-[13px] font-semibold text-text-secondary">
              Cartera (opcional)
              <select className={fieldClass} value={portfolios.some((entry) => entry.id === portfolioId) ? portfolioId : ''} onChange={(event) => setPortfolioId(event.target.value)} disabled={disabled}>
                <option value="">Todas las carteras</option>
                {portfolios.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select>
            </label>
            <button type="button" className={primaryClass} disabled={disabled} onClick={() => void mutate('generate', () => generateVisitRoute({ collectorId, routeDate, portfolioId: portfolios.some((entry) => entry.id === portfolioId) ? portfolioId : null }), 'Ruta generada.')}>
              <RefreshCw aria-hidden="true" className="size-4" />{busy === 'generate' ? 'Generando…' : 'Generar ruta automática'}
            </button>
            <button type="button" className={secondaryClass} aria-expanded={adding} disabled={disabled} onClick={() => { if (!adding) setClientLoading(true); setAdding((value) => !value); }}><Plus aria-hidden="true" className="size-4" />Agregar cliente</button>
          </div>
          {adding ? (
            <form className="space-y-3 border-t border-border-soft pt-4" onSubmit={(event) => {
              event.preventDefault();
              if (!selectedClient) return;
              void mutate('add', () => addVisitRouteItem({ collectorId, routeDate, clientId: selectedClient.id, note: note.trim() || null }), 'Cliente agregado a la ruta.').then((saved) => {
                if (saved && mounted.current) { setSelectedClient(null); setNote(''); setSearch(''); setAdding(false); }
              });
            }}>
              <label className="flex flex-col gap-2 text-[13px] font-semibold text-text-secondary">Buscar cliente<input autoFocus className={fieldClass} placeholder="Nombre, documento o teléfono" value={search} onChange={(event) => { setSearch(event.target.value); setSelectedClient(null); setClients([]); setClientLoading(true); }} disabled={disabled} /></label>
              {selectedClient ? <p className="text-sm font-semibold text-primary">{selectedClient.firstName} {selectedClient.lastName}</p> : clientLoading ? <p role="status" className="text-sm text-text-muted">Buscando clientes…</p> : clientError ? <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-state-danger">{clientError}<button type="button" className={secondaryClass} onClick={() => setClientAttempt((value) => value + 1)}>Reintentar búsqueda</button></div> : (
                <ul aria-label="Resultados de clientes" className="max-h-52 space-y-1 overflow-y-auto">
                  {clients.map((client) => <li key={client.id}><button type="button" disabled={disabled} className={cn('flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm hover:bg-primary-soft', actionMotionClass)} onClick={() => setSelectedClient(client)}><span>{client.firstName} {client.lastName}</span><span className="text-xs text-text-muted tabular-nums">#{client.id}</span></button></li>)}
                  {!clients.length ? <li className="py-2 text-sm text-text-muted">Sin coincidencias.</li> : null}
                </ul>
              )}
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex min-w-0 flex-1 flex-col gap-2 text-[13px] font-semibold text-text-secondary">Nota de oficina (opcional)<input className={fieldClass} value={note} placeholder="Pasar tarde" onChange={(event) => setNote(event.target.value)} disabled={disabled} /></label>
                <button type="submit" className={primaryClass} disabled={disabled || !selectedClient}>{busy === 'add' ? 'Agregando…' : 'Agregar a la ruta'}</button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}
      {error ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-state-danger-bg p-5 text-sm text-state-danger"><span>{error}{route ? ' Se muestra la última ruta cargada.' : ''}</span><button type="button" disabled={disabled} className={secondaryClass} onClick={() => setAttempt((value) => value + 1)}>Reintentar</button></div> : null}
      {loading ? <div role="status" className="space-y-3 rounded-panel bg-card p-5 shadow-card"><span className="sr-only">Cargando ruta…</span><SkeletonBone className="h-10 w-2/3 rounded-xl" /><SkeletonBone className="h-24 w-full rounded-xl" /></div> : route ? (
        <>
          <div className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
            <p className="text-sm font-semibold text-text-primary tabular-nums">{route.summary.completed} de {route.summary.total} visitados <span className="text-text-muted">·</span> Por cobrar <ScaledMoney value={route.summary.totalDue} decimals={2} /></p>
            <progress aria-label="Progreso de visitas" className="mt-3 h-2 w-full overflow-hidden rounded-full accent-action-primary" value={route.summary.completed} max={Math.max(1, route.summary.total)} />
            {canManage ? <p className="mt-2 text-xs text-text-muted">{route.collectorName}</p> : null}
          </div>
          {items.length ? <ol className="space-y-4">{items.map((item, index) => (
            <RouteStop key={item.id} item={item} index={index} last={index === items.length - 1} canManage={canManage} canEdit={canEdit} disabled={disabled} busy={busy === item.id}
              onSave={(input) => mutate(item.id, () => updateVisitRouteItem(item.id, input), 'Resultado de visita guardado.')}
              onMove={(direction) => void moveStop(index, direction)}
              onDelete={() => mutate(item.id, () => deleteVisitRouteItem(item.id), 'Visita eliminada.')} />
          ))}</ol> : <div className="rounded-panel bg-card p-8 text-center shadow-card dark:ring-1 dark:ring-white/5"><MapPin aria-hidden="true" className="mx-auto mb-3 size-7 text-text-muted" /><h3 className="text-[15px] font-bold text-text-primary">Sin visitas para esta fecha</h3><p className="mt-2 text-sm text-text-muted">{canManage ? 'Genera una ruta automática o agrega un cliente.' : 'Las visitas asignadas aparecerán aquí.'}</p></div>}
        </>
      ) : null}
    </div>
  );
}

function RouteStop({ item, index, last, canManage, canEdit, disabled, busy, onSave, onMove, onDelete }: {
  item: VisitRouteItem; index: number; last: boolean; canManage: boolean; canEdit: boolean; disabled: boolean; busy: boolean;
  onSave: (input: UpdateVisitRouteItemInput) => Promise<boolean>; onMove: (direction: -1 | 1) => void; onDelete: () => Promise<boolean>;
}) {
  const [draftStatus, setDraftStatus] = useState<VisitRouteStatus | undefined>();
  const [draftNote, setDraftNote] = useState<string | undefined>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const contacts = getClientContactLinks(item.phone);
  const dirty = draftStatus !== undefined || draftNote !== undefined;
  return (
    <li className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary tabular-nums">{index + 1}</span>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href={`/clientes/${item.clientId}`} prefetch={false} className={cn('rounded text-[15px] font-bold text-text-primary hover:text-primary', actionMotionClass)}>{item.clientName}</Link>
            <span className={cn('rounded-full px-3 py-1 text-xs font-semibold', statusClasses[item.status])}>{statusLabels[item.status]}</span>
          </div>
          <div className="space-y-1 text-sm text-text-secondary">
            <p>{item.address || 'Sin dirección registrada'}</p>
            {item.workplace ? <p>Trabajo: {item.workplace}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-text-secondary tabular-nums">
            {item.loanId ? <Link href={`/prestamos/${item.loanId}`} prefetch={false} className={cn('rounded font-semibold text-primary', actionMotionClass)}>Préstamo {item.loanNumber == null ? 'Ver detalle' : `#${item.loanNumber}`}</Link> : <span>Sin préstamo vinculado</span>}
            <span>Balance <ScaledMoney value={item.balance} decimals={2} /></span>
            <span className={item.overdueAmount > 0 ? 'font-semibold text-state-danger' : undefined}>{item.overdueAmount > 0 ? 'En atraso' : 'Próxima cuota'} <ScaledMoney value={item.overdueAmount > 0 ? item.overdueAmount : item.nextDueAmount} decimals={2} /></span>
            {item.daysOverdue > 0 ? <span className="text-state-danger">{item.daysOverdue} días de atraso</span> : null}
            {item.nextDueDate ? <span>Vence {item.nextDueDate.slice(0, 10)}</span> : null}
          </div>
          {item.note ? <p className="whitespace-pre-wrap rounded-xl bg-state-warning-bg px-3 py-2 text-sm text-state-warning"><span className="font-semibold">Oficina:</span> {item.note}</p> : null}
          {item.outcomeNote ? <p className="whitespace-pre-wrap text-sm text-text-secondary"><span className="font-semibold">Resultado:</span> {item.outcomeNote}</p> : null}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {item.loanId ? <Link href={`/prestamos/${item.loanId}`} prefetch={false} className={primaryClass}>Cobrar</Link> : null}
        {contacts.callHref ? <IconHint label="Llamar"><a aria-label={`Llamar a ${item.clientName}`} href={contacts.callHref} className={cn(roundActionClass, roundActionTones.call)}><Phone aria-hidden="true" className="size-4" /></a></IconHint> : null}
        {contacts.whatsAppHref ? <IconHint label="WhatsApp"><a aria-label={`WhatsApp de ${item.clientName}`} href={contacts.whatsAppHref} target="_blank" rel="noopener noreferrer" className={cn(roundActionClass, roundActionTones.message)}><MessageCircle aria-hidden="true" className="size-4" /></a></IconHint> : null}
        {canManage ? <>
          <IconHint label="Subir visita"><button type="button" aria-label={`Subir visita de ${item.clientName}`} disabled={disabled || index === 0} className={cn(roundActionClass, roundActionTones.edit, 'disabled:opacity-40')} onClick={() => onMove(-1)}><ArrowUp aria-hidden="true" className="size-4" /></button></IconHint>
          <IconHint label="Bajar visita"><button type="button" aria-label={`Bajar visita de ${item.clientName}`} disabled={disabled || last} className={cn(roundActionClass, roundActionTones.edit, 'disabled:opacity-40')} onClick={() => onMove(1)}><ArrowDown aria-hidden="true" className="size-4" /></button></IconHint>
          <IconHint label="Eliminar visita"><button type="button" aria-label={`Eliminar visita de ${item.clientName}`} disabled={disabled} aria-expanded={confirmDelete} className={cn(roundActionClass, roundActionTones.delete)} onClick={() => setConfirmDelete((value) => !value)}><Trash2 aria-hidden="true" className="size-4" /></button></IconHint>
        </> : null}
      </div>
      {canManage && confirmDelete ? <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-state-danger-bg p-3 text-sm text-state-danger"><span>¿Eliminar esta visita de la ruta?</span><button type="button" className={cn(pillClass, 'bg-state-danger text-text-inverse')} disabled={disabled} onClick={() => void onDelete()}>Eliminar visita</button><button type="button" className={secondaryClass} disabled={disabled} onClick={() => setConfirmDelete(false)}>Cancelar</button></div> : null}
      {canEdit ? <form className="mt-4 flex flex-wrap items-end gap-3 border-t border-border-soft pt-4" onSubmit={(event) => {
        event.preventDefault();
        void onSave({ status: draftStatus ?? item.status, outcomeNote: (draftNote ?? item.outcomeNote ?? '').trim() || null }).then((saved) => { if (saved) { setDraftStatus(undefined); setDraftNote(undefined); } });
      }}>
        <label className="flex flex-col gap-2 text-xs font-semibold text-text-secondary">Resultado de visita<select className={fieldClass} value={draftStatus ?? item.status} onChange={(event) => setDraftStatus(event.target.value as VisitRouteStatus)} disabled={disabled}>{(Object.keys(statusLabels) as VisitRouteStatus[]).map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}</select></label>
        <label className="flex min-w-0 flex-1 flex-col gap-2 text-xs font-semibold text-text-secondary">Nota del cobrador (opcional)<input className={fieldClass} value={draftNote ?? item.outcomeNote ?? ''} placeholder="Resultado de la visita" onChange={(event) => setDraftNote(event.target.value)} disabled={disabled} /></label>
        <button type="submit" className={secondaryClass} disabled={disabled || !dirty}>{busy ? 'Guardando…' : 'Guardar resultado'}</button>
      </form> : null}
    </li>
  );
}
