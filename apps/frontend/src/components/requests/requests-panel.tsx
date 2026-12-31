'use client';

import { HeroSkeletonBone, SkeletonBone, TableRowSkeleton } from '@/components/ui/polymet-skeleton';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient, getClients } from '@/lib/api/clients';
import { invalidateCachePrefix, useClientCache } from '@/lib/use-client-cache';
import {
  buildClientPayloadFromRequest,
  buildNewLoanHrefFromRequest,
  findMatchingClient,
} from './request-to-loan.helpers';
import { invalidateAfterRequestMutation } from '@/lib/cache-invalidation';
import { writeClientCache } from '@/lib/client-cache';
import {
  CheckCircle2,
  ChevronRight,
  Clock3,
  Inbox,
  LayoutGrid,
  List,
  Plus,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { NewRequestModal } from '@/components/requests/new-request-modal';
import { RequestDetailDrawer } from '@/components/requests/request-detail-drawer';
import {
  addRequestPhoto,
  approveRequest,
  createRequest,
  getRequest,
  getRequests,
  rejectRequest,
  updateRequest,
} from '@/lib/api/requests';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { requestAmount, requestInitials, requestName } from '@/lib/request-display';
import { usePermissions } from '@/lib/use-permissions';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import type { Client, CreateRequestDto, LoanRequestItem } from '@inversiones/shared';
import { Badge } from '@/components/ui/badge';

type ViewMode = 'pipeline' | 'list';

const statusLabels: Record<string, string> = {
  PENDING: 'Pendiente',
  UNDER_REVIEW: 'En revisión',
  APPROVED: 'Aprobada',
  REJECTED: 'Rechazada',
};

function timeAgo(dateString: string): string {
  const diff = Date.now() - new Date(dateString).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Ahora';
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Hace ${hours} h`;
  return `Hace ${Math.floor(hours / 24)} d`;
}

function sumRequested(items: LoanRequestItem[]) {
  return items.reduce((sum, item) => sum + Number(item.amount ?? 0), 0);
}

export function RequestsPanel() {
  const router = useRouter();
  const { can } = usePermissions();
  const canCreateRequest = can('requests.create');
  const canDecide = can('requests.approve');
  const {
    data: cachedRequests,
    loading: cacheLoading,
    error: cacheError,
    retry: retryRequests,
  } = useClientCache(
    'requests:all',
    getRequests,
    300_000,
    'No se pudieron cargar las solicitudes.',
  );
  const [localRequests, setLocalRequests] = useState<{
    source: LoanRequestItem[] | null;
    items: LoanRequestItem[];
  } | null>(null);
  const requests =
    localRequests && localRequests.source === cachedRequests
      ? localRequests.items
      : (cachedRequests ?? []);
  const [search, setSearch] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [creatingLoan, setCreatingLoan] = useState(false);
  const [loanActionError, setLoanActionError] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('pipeline');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<LoanRequestItem | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const [selectedRequest, setSelectedRequest] = useState<LoanRequestItem | null>(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const hasData = cachedRequests !== null || requests.length > 0;
  const loaded = hasData;
  const loading = cacheLoading && !hasData;
  const error = actionError || cacheError;

  const setError = setActionError;
  const updateLocalRequests = useCallback(
    (updater: (current: LoanRequestItem[]) => LoanRequestItem[]) => {
      setLocalRequests((prev) => {
        const base =
          prev && prev.source === cachedRequests ? prev.items : (cachedRequests ?? []);
        const updatedList = updater(base);
        writeClientCache('requests:all', updatedList, 300_000);
        return { source: cachedRequests, items: updatedList };
      });
    },
    [cachedRequests],
  );

  const refresh = useCallback(async () => {
    invalidateAfterRequestMutation();
    setActionError('');
    try {
      const items = await getRequests();
      writeClientCache('requests:all', items, 300_000);
      setLocalRequests({ source: cachedRequests, items });
    } catch {
      setActionError('No se pudieron actualizar las solicitudes.');
    }
    setSelectedRequest(null);
    setLoanActionError('');
  }, [cachedRequests]);

  const query = search.trim().toLocaleLowerCase('es');
  const searched = requests
    .filter(
      (request) =>
        !query ||
        [request.firstName, request.lastName, request.identification, request.code].some((value) =>
          value?.toLocaleLowerCase('es').includes(query),
        ),
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const visibleList = searched.filter(
    (request) => statusFilter === 'ALL' || request.status === statusFilter,
  );

  const pendingItems = searched.filter(
    (r) => r.status === 'PENDING' || r.status === 'UNDER_REVIEW',
  );
  const approvedItems = searched.filter((r) => r.status === 'APPROVED');
  const rejectedItems = searched.filter((r) => r.status === 'REJECTED');

  async function handleCreate(dto: CreateRequestDto, photos: File[]) {
    const created = await createRequest(dto);
    const uploads = await Promise.allSettled(
      photos.map((photo) => addRequestPhoto(created.id, photo)),
    );
    const failed = uploads.filter((result) => result.status === 'rejected').length;
    await refresh();
    setModalOpen(false);
    if (failed) {
      setError(
        `La solicitud se creó, pero ${failed} foto${failed === 1 ? '' : 's'} no se pudo subir.`,
      );
    }
  }

  async function handleEdit(dto: CreateRequestDto, photos: File[]) {
    if (!editingRequest) return;
    const id = editingRequest.id;
    await updateRequest(id, dto);
    const uploads = await Promise.allSettled(photos.map((photo) => addRequestPhoto(id, photo)));
    const updated = await getRequest(id);
    updateLocalRequests((current) =>
      current.map((request) => (request.id === id ? updated : request)),
    );
    setSelectedRequest(updated);
    setLoanActionError('');
    setEditingRequest(null);
    setModalOpen(false);
    const failed = uploads.filter((result) => result.status === 'rejected').length;
    setError(
      failed
        ? `Los cambios se guardaron, pero ${failed} foto${failed === 1 ? '' : 's'} no se pudo subir.`
        : '',
    );
  }

  function openCreate() {
    setEditingRequest(null);
    setFormVersion((value) => value + 1);
    setModalOpen(true);
  }

  useShortcutAction('new', openCreate, { enabled: !modalOpen && !selectedRequest });

  function openEdit(request: LoanRequestItem) {
    setLoanActionError('');
    setEditingRequest(request);
    setFormVersion((value) => value + 1);
    setModalOpen(true);
  }

  async function changeStatus(action: 'approve' | 'reject', target = selectedRequest) {
    if (!target || busy || creatingLoan) return;
    setBusy(true);
    try {
      if (action === 'approve') await approveRequest(target.id);
      else await rejectRequest(target.id);
      await refresh();
    } catch {
      setError('No se pudo cambiar el estado de la solicitud.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddPhoto(file: File) {
    if (!selectedRequest) return;
    const id = selectedRequest.id;
    await addRequestPhoto(id, file);
    const updated = await getRequest(id);
    setSelectedRequest((current) => (current?.id === id ? updated : current));
    updateLocalRequests((current) =>
      current.map((request) => (request.id === updated.id ? updated : request)),
    );
  }

  async function handleCreateLoanFromRequest(target?: LoanRequestItem) {
    const item = target ?? selectedRequest;
    if (!item || creatingLoan || busy) return;
    setCreatingLoan(true);
    setLoanActionError('');
    try {
      let client: Client | undefined;
      if (item.identification?.trim()) {
        const res = await getClients(item.identification.trim(), 25);
        client = findMatchingClient(res.data, item);
      }
      if (!client && requestName(item) !== 'Sin nombre') {
        const res = await getClients(requestName(item), 25);
        client = findMatchingClient(res.data, item);
      }
      if (!client) {
        client = await createClient(buildClientPayloadFromRequest(item));
        invalidateCachePrefix('clients:');
      }
      router.push(buildNewLoanHrefFromRequest(client.id, item));
    } catch (error) {
      const apiError = error as {
        response?: { data?: { message?: unknown } };
        message?: unknown;
      } | null;
      const message = apiError?.response?.data?.message ?? apiError?.message;
      const detail = Array.isArray(message)
        ? message.filter((entry): entry is string => typeof entry === 'string').join(' ')
        : typeof message === 'string'
          ? message.trim()
          : '';
      setLoanActionError(
        detail
          ? `No se pudo preparar el cliente para registrar el préstamo: ${detail}`
          : 'No se pudo preparar el cliente para registrar el préstamo. Inténtalo de nuevo.',
      );
    } finally {
      setCreatingLoan(false);
    }
  }

  function openDetail(request: LoanRequestItem) {
    setLoanActionError('');
    setSelectedRequest(request);
  }

  const closeDetail = useCallback(() => {
    setSelectedRequest(null);
    setLoanActionError('');
  }, []);

  const columns = [
    {
      key: 'pending',
      title: 'Pendientes',
      medallion: 'bg-amber-400 text-amber-950 shadow-lg shadow-amber-400/25',
      avatar: 'bg-state-warning-bg text-state-warning',
      badge: 'bg-state-warning-bg text-state-warning',
      items: pendingItems,
      total: sumRequested(pendingItems),
      icon: Clock3,
    },
    {
      key: 'approved',
      title: 'Aprobadas',
      medallion: 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25',
      avatar: 'bg-state-success-bg text-state-success',
      badge: 'bg-primary-soft text-primary',
      items: approvedItems,
      total: sumRequested(approvedItems),
      icon: CheckCircle2,
    },
    {
      key: 'rejected',
      title: 'Rechazadas',
      medallion: 'bg-rose-500 text-white shadow-lg shadow-rose-500/25',
      avatar: 'bg-state-danger-bg text-state-danger',
      badge: 'bg-state-danger-bg text-state-danger',
      items: rejectedItems,
      total: sumRequested(rejectedItems),
      icon: XCircle,
    },
  ];

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 font-sans text-text-primary tabular-nums sm:px-6 xl:px-8">
      <header className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-1/3 size-40 translate-y-1/2 rounded-full bg-white/8"
        />
        <div className="relative flex flex-col justify-between gap-5 xl:flex-row xl:items-center">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight">Solicitudes</h1>
            <p className="mt-2 text-sm text-white/85">
              Evalúa, aprueba y da seguimiento a cada solicitud de préstamo.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {canCreateRequest && (
              <button
                className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-bold text-primary shadow-soft transition hover:bg-white/95 dark:text-brand-800"
                onClick={openCreate}
                type="button"
              >
                <Plus className="size-4" aria-hidden="true" />
                Nueva solicitud
                <ShortcutBadge keys={['N']} tone="soft" />
              </button>
            )}
          </div>
        </div>
        <div
          className="relative mt-6 grid grid-cols-2 gap-4 border-t border-white/15 pt-5 sm:grid-cols-4"
          aria-busy={loading}
        >
          {[
            { label: 'Pendientes', items: pendingItems, tone: 'text-white' },
            { label: 'Aprobadas', items: approvedItems, tone: 'text-emerald-200' },
            { label: 'Rechazadas', items: rejectedItems, tone: 'text-rose-200' },
          ].map((metric) => (
            <div key={metric.label} className="min-w-0 space-y-2">
              <p className="text-xs font-semibold text-white/85">{metric.label}</p>
              {loading ? (
                <div
                  className="space-y-2"
                  aria-label="Cargando indicador"
                >
                  <HeroSkeletonBone className="h-7 w-12 rounded-full" />
                  <HeroSkeletonBone className="h-4 w-24 rounded-full" />
                </div>
              ) : loaded ? (
                <>
                  <p className="text-2xl font-extrabold">{metric.items.length}</p>
                  <ScaledMoney
                    value={sumRequested(metric.items)}
                    className={'block break-words text-sm font-bold ' + metric.tone}
                  />
                </>
              ) : (
                <p className="text-sm font-semibold text-white/85">No disponible</p>
              )}
            </div>
          ))}
          <div className="min-w-0 space-y-2">
            <p className="text-xs font-semibold text-white/85">Total solicitado</p>
            {loading ? (
              <div className="space-y-2" aria-label="Cargando total">
                <HeroSkeletonBone className="h-7 w-28 rounded-full" />
                <HeroSkeletonBone className="h-4 w-24 rounded-full" />
              </div>
            ) : loaded ? (
              <>
                <ScaledMoney
                  value={sumRequested(searched)}
                  className="block break-words text-xl font-extrabold sm:text-2xl"
                />
                <p className="text-xs font-medium text-white/85">{searched.length} solicitudes</p>
              </>
            ) : (
              <p className="text-sm font-semibold text-white/85">No disponible</p>
            )}
          </div>
        </div>
      </header>

      <div className="rounded-panel bg-card p-3.5 shadow-card flex flex-wrap items-center gap-3 dark:ring-1 dark:ring-white/5">
        <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2.5 rounded-full bg-surface-subtle px-3.5 focus-within:ring-2 focus-within:ring-primary/30">
          <Search className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
          <input
            data-shortcut-search="true"
            aria-label="Buscar solicitudes"
            className="min-w-0 flex-1 bg-transparent text-sm text-text-primary outline-none placeholder:text-text-muted"
            placeholder="Buscar por nombre, código o cédula..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {search ? (
            <button
              type="button"
              aria-label="Limpiar búsqueda"
              onClick={() => setSearch('')}
              className="rounded-full p-1 text-text-muted hover:text-primary"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <ShortcutBadge keys={['/']} tone="input" className="hidden lg:inline-flex" />
          )}
        </label>
        {viewMode === 'list' && (
          <div
            role="group"
            aria-label="Filtrar solicitudes por estado"
            className="flex flex-wrap gap-1 rounded-full bg-surface-subtle p-1"
          >
            {[
              ['ALL', 'Todas'],
              ['PENDING', 'Pendientes'],
              ['UNDER_REVIEW', 'En revisión'],
              ['APPROVED', 'Aprobadas'],
              ['REJECTED', 'Rechazadas'],
            ].map(([status, label]) => (
              <button
                key={status}
                type="button"
                aria-pressed={statusFilter === status}
                onClick={() => setStatusFilter(status)}
                className={
                  'inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ' +
                  (statusFilter === status
                    ? 'bg-action-primary text-action-foreground shadow-action'
                    : 'text-text-muted hover:text-primary')
                }
              >
                {label}
                <span className="rounded-full px-1 text-[11px]">
                  {loaded
                    ? status === 'ALL'
                      ? searched.length
                      : searched.filter((item) => item.status === status).length
                    : '—'}
                </span>
              </button>
            ))}
          </div>
        )}
        <div
          role="group"
          aria-label="Vista de solicitudes"
          className="ml-auto inline-flex rounded-full bg-surface-subtle p-1"
        >
          <button
            type="button"
            onClick={() => setViewMode('pipeline')}
            aria-pressed={viewMode === 'pipeline'}
            className={
              'inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-xs transition ' +
              (viewMode === 'pipeline'
                ? 'bg-action-primary text-action-foreground font-bold shadow-action'
                : 'text-text-muted hover:text-primary font-semibold')
            }
          >
            <LayoutGrid className="size-4" aria-hidden="true" />
            Tablero
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-pressed={viewMode === 'list'}
            className={
              'inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-xs transition ' +
              (viewMode === 'list'
                ? 'bg-action-primary text-action-foreground font-bold shadow-action'
                : 'text-text-muted hover:text-primary font-semibold')
            }
          >
            <List className="size-4" aria-hidden="true" />
            Lista
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-state-danger-bg px-5 py-4 text-sm font-semibold text-state-danger"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void (hasData ? refresh() : retryRequests())}
            disabled={loading}
            className="rounded-full bg-action-primary px-4 py-2 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
          >
            Reintentar
          </button>
        </div>
      )}

      {loading ? (
        <div
          className={viewMode === 'pipeline' ? 'grid grid-cols-1 gap-5 xl:grid-cols-3' : 'grid grid-cols-1 gap-5'}
          role="status"
          aria-label="Cargando solicitudes"
          aria-busy="true"
        >
          {Array.from({ length: viewMode === 'pipeline' ? 3 : 1 }, (_, index) => (
            <div
              key={index}
              className="space-y-4 rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5"
            >
              <div className="flex items-center gap-3">
                <SkeletonBone className="size-11 rounded-full" />
                <SkeletonBone className="h-4 w-36 rounded-full" />
              </div>
              {viewMode === 'list' ? <TableRowSkeleton rows={6} /> : Array.from({ length: 2 }, (_, cardIndex) => (
                <div
                  key={cardIndex}
                  className="space-y-4 rounded-2xl border border-border-soft bg-card p-4"
                >
                  <SkeletonBone className="h-4 w-2/3 rounded-full" />
                  <SkeletonBone className="h-6 w-1/2 rounded-full" />
                  <SkeletonBone className="h-3 w-3/4 rounded-full" />
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : !loaded ? null : viewMode === 'pipeline' ? (
        <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-3">
          {columns.map((col) => {
            const Icon = col.icon;
            return (
              <section
                key={col.key}
                className="min-w-0 rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5"
              >
                <div className="mb-4 flex items-center gap-3 border-b border-border-soft pb-3.5">
                  <span
                    className={
                      'flex size-10 shrink-0 items-center justify-center rounded-full ' +
                      col.medallion
                    }
                  >
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <h2 className="text-sm font-bold text-text-primary">{col.title}</h2>
                    <span
                      className={'rounded-full px-2 py-0.5 text-[11px] font-semibold ' + col.badge}
                    >
                      {col.items.length}
                    </span>
                  </div>
                  <ScaledMoney
                    value={col.total}
                    className="shrink-0 text-right text-sm font-bold text-text-primary"
                  />
                </div>
                {col.items.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-soft bg-surface-subtle/50 px-4 py-12 text-center">
                    <Icon className="size-7 text-text-muted" aria-hidden="true" />
                    <p className="mt-3 text-sm font-semibold text-text-secondary">
                      Sin solicitudes aquí
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      {query
                        ? 'Prueba con otra búsqueda.'
                        : 'Las solicitudes de este estado aparecerán aquí.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {col.items.map((request) => (
                      <article
                        key={request.id}
                        className="group rounded-2xl border border-border-soft/80 bg-surface-subtle/50 p-3.5 transition hover:border-primary/40 hover:bg-card hover:shadow-soft focus-within:ring-2 focus-within:ring-primary/35"
                      >
                        <button
                          type="button"
                          onClick={() => openDetail(request)}
                          className="block w-full cursor-pointer rounded-xl text-left outline-none focus-visible:outline-none"
                          aria-label={'Ver solicitud de ' + requestName(request)}
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={
                                'flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ' +
                                col.avatar
                              }
                            >
                              {requestInitials(request)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold text-text-primary group-hover:text-primary">
                                {requestName(request)}
                              </p>
                              <p className="mt-1 text-[11px] text-text-muted">
                                {request.code} · {timeAgo(request.createdAt)}
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="text-sm font-extrabold tracking-tight text-text-primary tabular-nums">
                                {requestAmount(request)}
                              </p>
                            </div>
                          </div>
                          {(request.phone || request.reference) && (
                            <p className="mt-2 truncate text-xs font-medium text-text-secondary">
                              {[request.phone, request.reference].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          {request.description && (
                            <p className="mt-1.5 line-clamp-1 text-xs text-text-muted">
                              {request.description}
                            </p>
                          )}
                        </button>
                        {col.key === 'pending' && canDecide && (
                          <div className="mt-3 flex items-center gap-2 border-t border-border-soft/70 pt-2.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void changeStatus('approve', request)}
                              className="h-8 flex-1 rounded-full bg-action-primary px-3 text-xs font-bold text-action-foreground transition hover:bg-action-primary-hover disabled:opacity-50"
                            >
                              Aprobar
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void changeStatus('reject', request)}
                              className="h-8 flex-1 rounded-full bg-state-danger-bg px-3 text-xs font-semibold text-state-danger transition hover:bg-rose-500 hover:text-white disabled:opacity-50"
                            >
                              Rechazar
                            </button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : visibleList.length === 0 ? (
        <div className="flex flex-col items-center rounded-panel bg-card px-6 py-14 text-center shadow-card dark:ring-1 dark:ring-white/5">
          <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Inbox className="size-6" aria-hidden="true" />
          </span>
          <p className="mt-4 text-sm font-bold">Sin solicitudes para estos filtros</p>
          <p className="mt-2 text-xs text-text-muted">
            Prueba otra búsqueda o registra una nueva solicitud.
          </p>
          {canCreateRequest && (
            <button
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground shadow-action hover:bg-action-primary-hover"
              onClick={openCreate}
              type="button"
            >
              <Plus className="size-4" aria-hidden="true" />
              Nueva solicitud
              <ShortcutBadge keys={['N']} tone="onPrimary" />
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-border-soft overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
          {visibleList.map((request) => (
            <button
              key={request.id}
              type="button"
              onClick={() => openDetail(request)}
              className="group flex w-full flex-col gap-4 px-5 py-5 text-left transition hover:bg-surface-subtle/60 sm:flex-row sm:items-center"
              aria-label={'Ver solicitud ' + request.code + ' de ' + requestName(request)}
            >
              <span className="flex min-w-0 flex-1 items-center gap-3.5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">
                  {requestInitials(request)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold group-hover:text-primary">
                    {requestName(request)}
                  </span>
                  <span className="mt-1 block break-words text-xs text-text-muted">
                    {[request.code, request.identification, request.phone]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </span>
              <span className="flex flex-wrap items-center justify-between gap-3 sm:justify-end sm:gap-5">
                <span className="text-base font-extrabold tabular-nums">
                  {requestAmount(request)}
                </span>
                <Badge dot status={statusLabels[request.status] ?? request.status}>
                  {statusLabels[request.status] ?? request.status}
                </Badge>
                <span className="text-xs text-text-muted">
                  <span className="block">
                    {new Date(request.createdAt).toLocaleDateString('es-DO')}
                  </span>
                  <span className="mt-1 block text-[11px]">{timeAgo(request.createdAt)}</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-3 py-2 text-xs font-bold text-primary">
                  Ver <ChevronRight className="size-3.5" aria-hidden="true" />
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      <NewRequestModal
        key={(editingRequest?.id ?? 'new') + '-' + formVersion}
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingRequest(null);
        }}
        onSubmit={editingRequest ? handleEdit : handleCreate}
        request={editingRequest}
      />
      <RequestDetailDrawer
        isOpen={Boolean(selectedRequest) && !modalOpen}
        onApprove={() => void changeStatus('approve')}
        onClose={closeDetail}
        onReject={() => void changeStatus('reject')}
        onAddPhoto={handleAddPhoto}
        onEdit={canCreateRequest ? openEdit : undefined}
        canDecide={canDecide}
        busy={busy}
        onCreateLoan={() => void handleCreateLoanFromRequest()}
        creatingLoan={creatingLoan}
        loanActionError={loanActionError}
        request={selectedRequest}
      />
    </div>
  );
}
