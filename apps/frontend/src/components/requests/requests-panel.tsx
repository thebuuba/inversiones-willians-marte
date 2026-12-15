'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  fetchClientCache,
  invalidateClientCache,
  readClientCache,
  writeClientCache,
} from '@/lib/client-cache';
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
import { formatDop } from '@/lib/currency';
import { requestAmount, requestInitials, requestName } from '@/lib/request-display';
import { useAuth } from '@/lib/auth-context';
import type { CreateRequestDto, LoanRequestItem } from '@inversiones/shared';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';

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
  const { user } = useAuth();
  const cachedRequests = readClientCache<LoanRequestItem[]>('requests:all');
  const [requests, setRequests] = useState<LoanRequestItem[]>(cachedRequests?.data ?? []);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!cachedRequests);
  const [busy, setBusy] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('pipeline');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<LoanRequestItem | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const [selectedRequest, setSelectedRequest] = useState<LoanRequestItem | null>(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loaded, setLoaded] = useState(Boolean(cachedRequests));

  useEffect(() => {
    let active = true;
    const cached = readClientCache<LoanRequestItem[]>('requests:all');
    if (cached && !cached.stale) {
      return;
    }
    fetchClientCache('requests:all', getRequests, 30_000)
      .then((items) => {
        if (!active) return;
        setRequests(items);
        setLoaded(true);
      })
      .catch(() => {
        if (active && !cached) setError('No se pudieron cargar las solicitudes.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    invalidateClientCache('requests:all');
    invalidateClientCache('sidebar-requests-count');
    setError('');
    try {
      const items = await getRequests();
      writeClientCache('requests:all', items, 30_000);
      setRequests(items);
      setLoaded(true);
    } catch {
      setError('No se pudieron actualizar las solicitudes.');
    } finally {
      setLoading(false);
    }
    setSelectedRequest(null);
  }, []);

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
    setRequests((current) => current.map((request) => (request.id === id ? updated : request)));
    setSelectedRequest(updated);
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

  function openEdit(request: LoanRequestItem) {
    setEditingRequest(request);
    setFormVersion((value) => value + 1);
    setModalOpen(true);
  }

  async function changeStatus(action: 'approve' | 'reject', target = selectedRequest) {
    if (!target || busy) return;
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
    setRequests((current) =>
      current.map((request) => (request.id === updated.id ? updated : request)),
    );
  }

  const canDecide = user?.role === 'ADMIN' || user?.role === 'COLLECTOR';
  const decidedCount = approvedItems.length + rejectedItems.length;
  const approvalRate =
    decidedCount > 0 ? Math.round((approvedItems.length / decidedCount) * 100) : 0;

  const columns = [
    {
      key: 'pending',
      title: 'Pendientes de decisión',
      dot: 'bg-chart-outflow',
      badge: 'bg-state-warning-bg text-state-warning',
      items: pendingItems,
      total: sumRequested(pendingItems),
      icon: Clock3,
    },
    {
      key: 'approved',
      title: 'Aprobadas',
      dot: 'bg-accent-lime',
      badge: 'bg-primary-soft text-primary',
      items: approvedItems,
      total: sumRequested(approvedItems),
      icon: CheckCircle2,
    },
    {
      key: 'rejected',
      title: 'Rechazadas',
      dot: 'bg-state-danger',
      badge: 'bg-state-danger-bg text-state-danger',
      items: rejectedItems,
      total: sumRequested(rejectedItems),
      icon: XCircle,
    },
  ];

  return (
    <div className="min-h-screen w-full space-y-4 bg-page px-4 pb-10 pt-2 font-sans text-text-primary tabular-nums sm:px-6">
      {/* Compact Header with Inline Pipeline Pills + View Switcher */}
      <header className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-bold tracking-[-0.02em] text-text-primary sm:text-[24px]">
              Solicitudes
            </h1>
            {loaded && !error && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-state-warning-bg px-2.5 py-0.5 text-xs font-semibold text-state-warning">
                  {pendingItems.length} pendientes
                </span>
                <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">
                  {approvalRate}% aprobación
                </span>
                <span className="rounded-full border border-border-soft bg-card px-2.5 py-0.5 text-xs font-medium text-text-secondary">
                  {requests.length} total
                </span>
              </div>
            )}
          </div>
          <p className="mt-0.5 text-xs font-medium text-text-secondary">
            Pipeline de evaluación y aprobación de nuevos préstamos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border-soft bg-card p-1 shadow-soft">
            <button
              type="button"
              onClick={() => setViewMode('pipeline')}
              aria-pressed={viewMode === 'pipeline'}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                viewMode === 'pipeline'
                  ? 'bg-text-primary text-text-inverse'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              Pipeline
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                viewMode === 'list'
                  ? 'bg-text-primary text-text-inverse'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              Lista
            </button>
          </div>

          <button
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse transition hover:opacity-90"
            onClick={openCreate}
            type="button"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nueva solicitud
          </button>
        </div>
      </header>

      {/* Unified Search + Filter Toolbar */}
      <Card className="p-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <label className="flex h-10 flex-1 items-center gap-2.5 rounded-xl border border-border-soft bg-surface-subtle px-3.5 focus-within:border-border-strong-ui focus-within:bg-card lg:max-w-[420px]">
            <Search className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
            <input
              aria-label="Buscar solicitudes"
              className="min-w-0 flex-1 bg-transparent text-sm font-medium text-text-primary outline-none placeholder:text-text-muted"
              placeholder="Buscar por nombre, código o cédula..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setSearch('')}
                className="text-text-muted hover:text-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </label>

          {viewMode === 'list' ? (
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
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                    statusFilter === status
                      ? 'bg-text-primary text-text-inverse'
                      : 'text-text-secondary hover:bg-card hover:text-text-primary'
                  }`}
                >
                  {label}
                  <span className="rounded-full bg-current/10 px-1.5 text-[10.5px]">
                    {status === 'ALL'
                      ? searched.length
                      : searched.filter((r) => r.status === status).length}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4 text-xs text-text-secondary">
              <span>
                En evaluación:{' '}
                <strong className="font-bold text-text-primary">
                  {formatDop(sumRequested(pendingItems), { decimals: 0 })}
                </strong>
              </span>
              <span>
                Aprobado:{' '}
                <strong className="font-bold text-primary">
                  {formatDop(sumRequested(approvedItems), { decimals: 0 })}
                </strong>
              </span>
            </div>
          )}
        </div>
      </Card>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-state-danger/30 bg-state-danger-bg px-5 py-3 text-xs font-semibold text-state-danger"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="rounded-lg bg-state-danger px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            Reintentar
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3" aria-busy="true">
          {Array.from({ length: 3 }, (_, idx) => (
            <div
              key={idx}
              className="h-[420px] animate-pulse rounded-[20px] border border-border-soft bg-card"
            />
          ))}
        </div>
      ) : !loaded ? null : viewMode === 'pipeline' ? (
        /* Kanban Pipeline Board */
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
          {columns.map((col) => {
            const Icon = col.icon;
            return (
              <section
                key={col.key}
                className="flex flex-col rounded-[20px] border border-border-soft bg-card/65 p-3.5 shadow-soft"
              >
                <div className="mb-3 flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${col.dot}`} />
                    <h2 className="text-sm font-bold text-text-primary">{col.title}</h2>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${col.badge}`}>
                      {col.items.length}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-text-muted">
                    {formatDop(col.total, { decimals: 0 })}
                  </span>
                </div>

                {col.items.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong-ui bg-surface-subtle/50 px-4 py-10 text-center">
                    <Icon className="h-6 w-6 text-text-muted" aria-hidden="true" />
                    <p className="mt-2 text-xs font-medium text-text-muted">Sin solicitudes aquí</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {col.items.map((request) => (
                      <article
                        key={request.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedRequest(request)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedRequest(request);
                          }
                        }}
                        className="group cursor-pointer rounded-2xl border border-border-soft bg-card p-4 shadow-card transition hover:border-border-strong-ui hover:-translate-y-0.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-xs font-bold text-text-primary">
                              {requestInitials(request)}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-text-primary group-hover:text-primary">
                                {requestName(request)}
                              </p>
                              <p className="text-[11px] text-text-muted">
                                {request.code} · {timeAgo(request.createdAt)}
                              </p>
                            </div>
                          </div>
                        </div>

                        <p className="mt-3 text-lg font-bold tracking-[-0.02em] text-text-primary">
                          {requestAmount(request)}
                        </p>

                        {request.description && (
                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-text-secondary">
                            {request.description}
                          </p>
                        )}

                        {col.key === 'pending' && canDecide && (
                          <div className="mt-3.5 flex gap-2 border-t border-border-soft pt-3">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={(e) => {
                                e.stopPropagation();
                                void changeStatus('approve', request);
                              }}
                              className="h-8 flex-1 rounded-lg bg-primary text-xs font-semibold text-text-inverse transition hover:bg-primary-hover disabled:opacity-50"
                            >
                              Aprobar
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={(e) => {
                                e.stopPropagation();
                                void changeStatus('reject', request);
                              }}
                              className="h-8 flex-1 rounded-lg border border-border-soft bg-surface-subtle text-xs font-semibold text-text-secondary transition hover:border-state-danger/30 hover:bg-state-danger-bg hover:text-state-danger disabled:opacity-50"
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
        <Card className="flex flex-col items-center px-6 py-14 text-center">
          <Inbox className="h-9 w-9 text-text-muted" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-text-primary">
            Sin solicitudes para estos filtros
          </p>
          <button
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse"
            onClick={openCreate}
            type="button"
          >
            <Plus className="h-3.5 w-3.5" />
            Nueva solicitud
          </button>
        </Card>
      ) : (
        /* Clean List View */
        <Card className="divide-y divide-border-soft overflow-hidden">
          {visibleList.map((request) => (
            <article
              key={request.id}
              onClick={() => setSelectedRequest(request)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setSelectedRequest(request);
                }
              }}
              role="button"
              tabIndex={0}
              className="flex flex-col items-stretch justify-between gap-3 px-5 py-4 transition hover:bg-surface-subtle/60 sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-xs font-bold text-text-primary">
                  {requestInitials(request)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-text-primary">{requestName(request)}</h2>
                    <span className="text-xs text-text-muted">{request.code}</span>
                    <Badge className="px-2.5 py-0.5 text-[11px]" status={statusLabels[request.status] ?? request.status}>
                      {statusLabels[request.status] ?? request.status}
                    </Badge>
                  </div>
                  <p className="mt-1 truncate text-xs text-text-secondary">
                    {request.description || 'Sin descripción adicional'} · {timeAgo(request.createdAt)}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
                <p className="text-sm font-bold text-text-primary">{requestAmount(request)}</p>
                <ChevronRight className="h-4 w-4 text-text-muted" />
              </div>
            </article>
          ))}
        </Card>
      )}

      <NewRequestModal
        key={`${editingRequest?.id ?? 'new'}-${formVersion}`}
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingRequest(null);
        }}
        onSubmit={editingRequest ? handleEdit : handleCreate}
        request={editingRequest}
      />
      <RequestDetailDrawer
        isOpen={Boolean(selectedRequest)}
        onApprove={() => void changeStatus('approve')}
        onClose={() => setSelectedRequest(null)}
        onReject={() => void changeStatus('reject')}
        onAddPhoto={handleAddPhoto}
        onEdit={openEdit}
        canDecide={canDecide}
        busy={busy}
        request={selectedRequest}
      />
    </div>
  );
}
