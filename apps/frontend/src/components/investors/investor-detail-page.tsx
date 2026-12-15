'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { getInvestor } from '@/lib/api/investors';
import { getDocuments, createDocument, downloadDocument } from '@/lib/api/documents';
import {
  fetchClientCache,
  invalidateClientCache,
  readClientCache,
  writeClientCache,
} from '@/lib/client-cache';
import { appendDocumentUploadFiles } from '@/lib/document-image-processing';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { getInvestorOverview } from './investors-panel.helpers';
import { InvestorPaymentDialog } from './investor-payment-dialog';
import { Card } from '@/components/ui/card';
import { pageEntryHeaderClassName } from '@/lib/page-entry-animation';
import { investmentPaymentStatusVisuals } from '@/lib/investment-payment-status';
import type { InvestorItem, DocumentItem } from '@inversiones/shared';
import {
  ArrowLeft,
  Banknote,
  ChevronDown,
  Download,
  ExternalLink,
  Eye,
  File,
  Mail,
  Phone,
  Plus,
  Upload,
  UserRound,
} from 'lucide-react';

const fmt = (n: number | string) => <ScaledMoney value={Number(n)} decimals={2} />;
const fmtDate = (s: string | Date) =>
  new Date(s).toLocaleDateString('es-DO', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
const investmentTableColumns = 'grid-cols-6 gap-6';

const TABS = ['Resumen', 'Documentos', 'Datos personales'];

const statusVisuals: Record<string, { label: string; className: string }> = {
  ACTIVE: { label: 'Activo', className: 'bg-state-success-bg text-state-success' },
  PAUSED: { label: 'Pausado', className: 'bg-state-warning-bg text-state-warning' },
  WITHDRAWN: { label: 'Retirado', className: 'bg-state-danger-bg text-state-danger' },
};

function initialsOf(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase();
}

export function InvestorDetailPage({ investorId }: { investorId: string }) {
  const [tab, setTab] = useState(0);
  const [paymentInvestmentId, setPaymentInvestmentId] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [documentLoadError, setDocumentLoadError] = useState(false);
  const [documentAttempt, setDocumentAttempt] = useState(0);
  const [uploading, setUploading] = useState(false);
  const seededInvestor =
    readClientCache<InvestorItem>(`investor:${investorId}`)?.data ??
    readClientCache<InvestorItem[]>('investors')?.data.find((item) => item.id === investorId) ??
    null;
  const [data, setData] = useState<InvestorItem | null>(seededInvestor);
  const [loading, setLoading] = useState(!seededInvestor);
  const [documents, setDocuments] = useState<DocumentItem[]>(
    () => readClientCache<DocumentItem[]>(`investor-docs:${investorId}`)?.data ?? [],
  );
  const [documentsLoaded, setDocumentsLoaded] = useState(() =>
    Boolean(readClientCache<DocumentItem[]>(`investor-docs:${investorId}`)),
  );

  useEffect(() => {
    let cancelled = false;
    const cached = readClientCache<InvestorItem>(`investor:${investorId}`);
    const fromList = readClientCache<InvestorItem[]>('investors')?.data.find(
      (item) => item.id === investorId,
    );
    const immediate = cached?.data ?? fromList ?? null;

    queueMicrotask(() => {
      if (cancelled) return;
      setLoadError(false);
      if (immediate) {
        setData(immediate);
        setLoading(false);
      } else {
        setLoading(true);
      }
    });

    if (cached && !cached.stale) {
      return () => {
        cancelled = true;
      };
    }

    fetchClientCache(`investor:${investorId}`, () => getInvestor(investorId), 30_000)
      .then((investor) => {
        if (!cancelled) setData(investor);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true);
          if (!immediate) setData(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [investorId, loadAttempt]);

  useEffect(() => {
    if (tab !== 1 || documentsLoaded) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setDocumentLoadError(false);
    });
    fetchClientCache(
      `investor-docs:${investorId}`,
      () => getDocuments(undefined, investorId),
      30_000,
    )
      .then((docs) => {
        if (!cancelled) {
          setDocuments(docs ?? []);
          setDocumentsLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setDocumentLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [documentsLoaded, investorId, tab, documentAttempt]);

  const capital = Number(data?.totalCapital ?? data?.capital ?? 0);
  const rate = data ? getInvestorOverview([data]).rate : 0;
  const investments = data?.investments ?? [];

  if (loading) {
    return (
      <div
        role="status"
        aria-label="Cargando inversionista"
        className="min-h-screen w-full min-w-0 space-y-6 bg-page px-4 pb-10 pt-2 font-sans sm:px-6 xl:px-8"
      >
        <div className="mb-4 h-4 w-40 animate-pulse rounded-lg bg-surface-muted-ui" />
        <div className="h-12 w-64 max-w-full animate-pulse rounded-2xl bg-surface-muted-ui" />
        <div className="h-40 animate-pulse rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5" />
        <div className="h-64 animate-pulse rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center bg-page px-4 font-sans">
        <Card className="w-full max-w-md p-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <UserRound className="h-6 w-6" aria-hidden="true" />
          </span>
          <p
            role={loadError ? 'alert' : 'status'}
            className="mt-4 text-sm font-semibold text-text-primary"
          >
            {loadError ? 'No se pudo cargar el inversionista.' : 'Inversionista no encontrado.'}
          </p>
          {loadError && (
            <button
              type="button"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              className="mt-4 h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover"
            >
              Reintentar
            </button>
          )}
          <Link
            className="mt-4 inline-flex h-10 items-center rounded-xl border border-border-soft px-4 text-sm font-semibold text-text-primary transition hover:bg-surface-subtle"
            href="/inversionistas"
          >
            Volver a inversionistas
          </Link>
        </Card>
      </div>
    );
  }

  const activeInvestmentCount = investments.filter(
    (investment) => investment.status === 'ACTIVE',
  ).length;
  const pendingInvestments = investments.filter(
    (investment) => investment.status === 'ACTIVE' && (investment.pendingAmount ?? 0) > 0,
  );
  const pendingTotal = pendingInvestments.reduce(
    (sum, investment) => sum + (investment.pendingAmount ?? 0),
    0,
  );
  const pendingMonths = pendingInvestments.reduce(
    (sum, investment) => sum + (investment.pendingMonths ?? 0),
    0,
  );
  const monthlyReturn = Number(data.totalMonthlyReturn ?? data.monthlyPayment ?? 0);
  const gainsPaid = data.totalGainsPaid === undefined ? null : Number(data.totalGainsPaid);
  const status = statusVisuals[data.status] ?? {
    label: data.status,
    className: 'bg-surface-subtle text-text-secondary',
  };
  const statusDot =
    data.status === 'ACTIVE'
      ? 'bg-state-success-dot'
      : data.status === 'WITHDRAWN'
        ? 'bg-state-danger-dot'
        : 'bg-state-warning-dot';

  const personalFields = [
    { label: 'Nombres', value: data.name },
    { label: 'Cédula', value: data.cedula ?? '—' },
    { label: 'Fecha de nacimiento', value: data.birthDate ? fmtDate(data.birthDate) : '—' },
    { label: 'Nacionalidad', value: data.nationality ?? '—' },
    { label: 'Tipo', value: data.type ?? '—' },
    { label: 'Teléfono', value: data.phone ?? '—' },
    { label: 'Tel. alternativo', value: data.phone2 ?? '—' },
    { label: 'Correo', value: data.email ?? '—' },
    { label: 'Banco', value: data.bank ?? '—' },
  ];

  function exportStatement() {
    const rows = [
      ['Inversión', 'Capital', 'Interés mensual', 'Pagado', 'Pendiente', 'Próximo vencimiento'],
      ...investments.map((investment) => [
        investment.code,
        investment.capital,
        investment.monthlyPayment,
        investment.totalPaid ?? 0,
        investment.pendingAmount ?? 0,
        investment.nextDueDate ? fmtDate(investment.nextDueDate) : '',
      ]),
    ];
    const csv = rows
      .map((row) =>
        row
          .map(
            (value) =>
              `"${(/^[=+@-]/.test(String(value)) ? "'" : '') + String(value).replaceAll('"', '""')}"`,
          )
          .join(','),
      )
      .join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Estado_${data?.code ?? 'inversionista'}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setDocumentError(null);
    try {
      const fd = new FormData();
      await appendDocumentUploadFiles(fd, file);
      fd.append('name', file.name);
      fd.append('category', 'general');
      fd.append('investorId', investorId);
      await createDocument(fd);
      invalidateClientCache(`investor-docs:${investorId}`);
      const docs = await getDocuments(undefined, investorId);
      writeClientCache(`investor-docs:${investorId}`, docs ?? [], 30_000);
      setDocuments(docs ?? []);
      setDocumentsLoaded(true);
      setDocumentLoadError(false);
    } catch {
      setDocumentError('No se pudo subir el documento. Intenta de nuevo.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  return (
    <div className="min-h-screen w-full min-w-0 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      <header className={pageEntryHeaderClassName}>
        <nav
          aria-label="Ruta"
          className="mb-3 flex items-center gap-2 text-xs font-medium text-text-muted"
        >
          <Link
            className="inline-flex items-center gap-1.5 text-text-secondary transition hover:text-text-primary"
            href="/inversionistas"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Inversionistas
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-semibold text-text-primary tabular-nums">{data.code}</span>
        </nav>

        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            {data.photo ? (
              <div
                aria-label={data.name}
                className="h-12 w-12 shrink-0 rounded-full border border-border-soft bg-cover bg-center"
                role="img"
                style={{ backgroundImage: 'url(' + data.photo + ')' }}
              />
            ) : (
              <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">
                {initialsOf(data.name)}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="break-words text-2xl font-bold tracking-tight text-text-primary">
                  {data.name}
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${status.className}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${statusDot}`} aria-hidden="true" />
                  {status.label}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-text-muted">
                {data.cedula && <span className="tabular-nums">Cédula {data.cedula}</span>}
                {data.phone && (
                  <>
                    {data.cedula && <span aria-hidden="true">·</span>}
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Phone className="h-3 w-3" aria-hidden="true" /> {data.phone}
                    </span>
                  </>
                )}
                {data.email && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <Mail className="h-3 w-3" aria-hidden="true" />
                      <span className="truncate">{data.email}</span>
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Link
              href={`/inversionistas/pago?investorId=${investorId}`}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-soft bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
            >
              Mesa de pagos
              <ExternalLink className="h-3.5 w-3.5 text-text-muted" />
            </Link>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  Acciones
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={6}
                  className="z-50 min-w-56 overflow-hidden rounded-[20px] border border-border-soft bg-card p-1.5 text-text-primary shadow-modal"
                >
                  {investments.length === 1 && (
                    <>
                      <DropdownMenu.Item asChild>
                        <button
                          className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm font-semibold text-text-primary outline-none hover:bg-surface-subtle data-[highlighted]:bg-surface-subtle"
                          type="button"
                          onClick={(event) => {
                            event.currentTarget.focus();
                            setPaymentInvestmentId(investments[0].id);
                          }}
                        >
                          <Banknote className="h-4 w-4 text-primary" />
                          Registrar pago
                        </button>
                      </DropdownMenu.Item>
                      <DropdownMenu.Separator className="my-1 h-px bg-border-soft" />
                    </>
                  )}
                  <DropdownMenu.Item asChild>
                    <Link
                      className="flex cursor-pointer items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary data-[highlighted]:bg-surface-subtle data-[highlighted]:text-text-primary"
                      href={`/inversionistas/nuevo?sourceInvestorId=${investorId}`}
                    >
                      <Plus className="h-4 w-4" />
                      Nueva inversión
                    </Link>
                  </DropdownMenu.Item>
                  <DropdownMenu.Item asChild>
                    <Link
                      className="flex cursor-pointer items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary data-[highlighted]:bg-surface-subtle data-[highlighted]:text-text-primary"
                      href={`/inversionistas/pago?investorId=${investorId}`}
                    >
                      <ExternalLink className="h-4 w-4" />
                      Mesa de pagos
                    </Link>
                  </DropdownMenu.Item>
                  <DropdownMenu.Item asChild>
                    <button
                      onClick={exportStatement}
                      className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm font-medium text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary data-[highlighted]:bg-surface-subtle data-[highlighted]:text-text-primary"
                      type="button"
                    >
                      <Download className="h-4 w-4" />
                      Exportar
                    </button>
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </div>
      </header>

      {loadError && (
        <div
          role="alert"
          className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-panel bg-card p-5 text-sm text-state-danger shadow-card dark:ring-1 dark:ring-white/5"
        >
          <span>
            No se pudo actualizar el estado de cuenta. Se muestran los últimos datos disponibles.
          </span>
          <button
            type="button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            className="h-9 rounded-xl bg-primary px-4 text-xs font-semibold text-text-inverse transition hover:bg-primary-hover"
          >
            Reintentar
          </button>
        </div>
      )}
      <section
        aria-label="Resumen financiero del inversionista"
        className="mt-6 grid grid-cols-1 overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5 lg:grid-cols-12"
      >
        <div className="iwm-investor-hero-gradient relative flex flex-col justify-between gap-4 overflow-hidden px-6 py-5 text-white lg:col-span-4">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-16 size-44 rounded-full bg-white/10"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 right-10 size-44 rounded-full bg-white/10"
          />
          <div className="relative flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/75">
              Capital activo
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden="true" />
              {activeInvestmentCount} {activeInvestmentCount === 1 ? 'activa' : 'activas'}
            </span>
          </div>
          <div className="relative">
            <p className="break-words text-[28px] font-extrabold leading-none tracking-tight tabular-nums">
              <ScaledMoney value={capital} prefixClassName="text-white/75" />
            </p>
            <p className="mt-2 text-xs font-medium text-white/80 tabular-nums">
              Tasa ponderada {rate.toLocaleString('es-DO', { maximumFractionDigits: 2 })}% mensual
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-border-soft bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:col-span-8">
          <div className="flex min-w-0 flex-col justify-between gap-3 px-6 py-5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
              Interés pendiente
            </span>
            <div>
              <p
                className={`break-words text-[22px] font-bold leading-tight tracking-[-0.025em] tabular-nums ${
                  pendingTotal > 0 ? 'text-state-danger' : 'text-text-primary'
                }`}
              >
                <ScaledMoney value={pendingTotal} decimals={2} />
              </p>
              <p className="mt-1.5 text-xs font-medium text-text-muted tabular-nums">
                {pendingMonths > 0
                  ? `${pendingMonths} ${pendingMonths === 1 ? 'mensualidad por pagar' : 'mensualidades por pagar'}`
                  : 'Sin intereses vencidos'}
              </p>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-between gap-3 px-6 py-5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
              Retorno mensual
            </span>
            <div>
              <p className="break-words text-[22px] font-bold leading-tight tracking-[-0.025em] text-text-primary tabular-nums">
                <ScaledMoney value={monthlyReturn} decimals={2} />
              </p>
              <p className="mt-1.5 text-xs font-medium text-text-muted">
                Interés simple proyectado
              </p>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-between gap-3 px-6 py-5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
              Ganancias pagadas
            </span>
            <div>
              <p className="break-words text-[22px] font-bold leading-tight tracking-[-0.025em] text-text-primary tabular-nums">
                {gainsPaid === null ? '—' : <ScaledMoney value={gainsPaid} decimals={2} />}
              </p>
              <p className="mt-1.5 text-xs font-medium text-text-muted">Total pagado histórico</p>
            </div>
          </div>
        </div>
      </section>

      {/* Tabs directos sobre el lienzo + tabla limpia enfocada en los datos */}
      <div className="mt-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft">
          <nav
            aria-label="Secciones del inversionista"
            className="scrollbar-none -mb-px flex min-w-0 max-w-full items-center gap-5 overflow-x-auto sm:gap-7"
          >
            {TABS.map((t, i) => (
              <button
                key={t}
                type="button"
                aria-pressed={tab === i}
                onClick={() => setTab(i)}
                className={`relative shrink-0 border-b-2 pb-3 text-sm font-semibold transition ${
                  tab === i
                    ? 'border-primary text-text-primary'
                    : 'border-transparent text-text-muted hover:text-text-primary'
                }`}
              >
                {t}
                {i === 0 && investments.length > 0 && (
                  <span className="ml-1.5 text-xs font-medium text-text-muted tabular-nums">
                    {investments.length}
                  </span>
                )}
                {i === 1 && documents.length > 0 && (
                  <span className="ml-1.5 text-xs font-medium text-text-muted tabular-nums">
                    {documents.length}
                  </span>
                )}
              </button>
            ))}
          </nav>

          {tab === 1 && (
            <label className="mb-2 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2">
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Subiendo...' : 'Subir documento'}
              <input type="file" className="sr-only" disabled={uploading} onChange={handleUpload} />
            </label>
          )}
        </div>

        {documentError && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-sm font-medium text-state-danger"
          >
            {documentError}
          </p>
        )}

        <section className="mt-4 overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
          {tab === 0 && (
            <div>
              {investments.length === 0 ? (
                <div className="flex min-h-44 flex-col items-center justify-center gap-2 px-5 py-10 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-surface-subtle text-text-muted">
                    <Banknote className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="text-sm font-medium text-text-secondary">
                    Sin inversiones registradas.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <div
                    className={`grid min-w-[1000px] ${investmentTableColumns} items-center border-b border-border-soft px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted`}
                  >
                    <span>Código</span>
                    <span>Capital</span>
                    <span>Interés mensual</span>
                    <span>Próximo pago</span>
                    <span>Estado</span>
                    <span>Tasa</span>
                  </div>
                  <div className="divide-y divide-border-soft">
                    {investments.map((investment) => {
                      const paymentStatus = investment.paymentStatus ?? 'SCHEDULED';
                      const statusVisual =
                        investment.status === 'CLOSED'
                          ? {
                              label: 'Retirada',
                              className: 'bg-state-neutral-bg text-state-neutral',
                            }
                          : investmentPaymentStatusVisuals[paymentStatus];
                      const paymentDot =
                        investment.status === 'CLOSED'
                          ? 'bg-state-neutral-dot'
                          : paymentStatus === 'OVERDUE'
                            ? 'bg-state-danger-dot'
                            : paymentStatus === 'PENDING'
                              ? 'bg-state-warning-dot'
                              : paymentStatus === 'UPCOMING'
                                ? 'bg-state-info-dot'
                                : 'bg-state-success-dot';
                      return (
                        <Link
                          key={investment.id}
                          className={`grid min-h-16 min-w-[1000px] ${investmentTableColumns} items-center px-6 py-3.5 text-sm text-text-secondary transition hover:bg-surface-subtle/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary`}
                          href={`/inversiones/${investment.id}`}
                        >
                          <span className="font-semibold tabular-nums text-text-primary">
                            {investment.code}
                          </span>
                          <span className="font-semibold tabular-nums text-text-primary">
                            {fmt(investment.capital)}
                          </span>
                          <span className="font-semibold tabular-nums text-text-primary">
                            {fmt(investment.monthlyPayment)}
                          </span>
                          <span className="tabular-nums">
                            {investment.nextDueDate ? fmtDate(investment.nextDueDate) : '—'}
                          </span>
                          <span>
                            <span
                              className={`inline-flex min-h-7 min-w-[88px] items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusVisual.className}`}
                            >
                              <span
                                aria-hidden="true"
                                className={`size-1.5 shrink-0 rounded-full ${paymentDot}`}
                              />
                              {statusVisual.label}
                            </span>
                          </span>
                          <span className="tabular-nums">{investment.rate}% mensual</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
              {data.notes && (
                <div className="border-t border-border-soft bg-surface-subtle/40 px-6 py-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                    Notas del inversionista
                  </p>
                  <p className="mt-1 text-sm font-medium text-text-secondary">{data.notes}</p>
                </div>
              )}
            </div>
          )}

          {tab === 1 && (
            <div className="divide-y divide-border-soft">
              {documentLoadError ? (
                <div
                  role="alert"
                  className="flex min-h-44 flex-col items-center justify-center gap-3 px-5 py-10 text-center"
                >
                  <p className="text-sm text-state-danger">No se pudieron cargar los documentos.</p>
                  <button
                    type="button"
                    onClick={() => setDocumentAttempt((attempt) => attempt + 1)}
                    className="h-9 rounded-xl bg-primary px-4 text-xs font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover"
                  >
                    Reintentar
                  </button>
                </div>
              ) : !documentsLoaded ? (
                <div role="status" aria-label="Cargando documentos" className="space-y-3 p-5">
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="h-14 animate-pulse rounded-2xl bg-surface-subtle" />
                  ))}
                </div>
              ) : documents.length === 0 ? (
                <div className="flex min-h-44 flex-col items-center justify-center gap-2 px-5 py-10 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-surface-subtle text-text-muted">
                    <File className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="text-sm font-medium text-text-secondary">
                    Sin documentos adjuntos.
                  </p>
                </div>
              ) : (
                documents.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-3 px-6 py-4 transition hover:bg-surface-subtle/60"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary">
                        <File className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-text-primary">{d.name}</p>
                        <p className="text-xs font-medium text-text-muted tabular-nums">
                          {d.category} · Subido {fmtDate(d.createdAt)}
                        </p>
                      </div>
                    </div>
                    {d.fileUrl && (
                      <button
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-border-soft px-3 text-xs font-semibold text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
                        onClick={() => {
                          void downloadDocument(d.id, d.name).catch(() =>
                            setDocumentError('No se pudo abrir el documento. Intenta de nuevo.'),
                          );
                        }}
                        type="button"
                      >
                        <Eye className="h-4 w-4" />
                        Ver
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 2 && (
            <div className="grid grid-cols-1 divide-y divide-border-soft sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
              {personalFields.map((r) => (
                <div key={r.label} className="border-b border-border-soft px-6 py-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                    {r.label}
                  </p>
                  <p className="mt-1 break-words text-sm font-semibold text-text-primary tabular-nums">
                    {r.value}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {refreshError && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-panel bg-card p-5 text-sm font-medium text-state-danger shadow-card dark:ring-1 dark:ring-white/5"
        >
          <span>
            El pago se registró, pero no se pudo actualizar el saldo. Recarga el estado de cuenta.
          </span>
          <button
            type="button"
            onClick={() => {
              setRefreshError(false);
              setLoadAttempt((attempt) => attempt + 1);
            }}
            className="h-9 rounded-xl bg-primary px-4 text-xs font-semibold text-text-inverse transition hover:bg-primary-hover"
          >
            Reintentar
          </button>
        </div>
      )}

      <InvestorPaymentDialog
        investmentId={paymentInvestmentId}
        onClose={() => setPaymentInvestmentId(null)}
        onPaid={() => {
          setRefreshError(false);
          invalidateClientCache(`investor:${investorId}`);
          invalidateClientCache('investors');
          void getInvestor(investorId)
            .then((fresh) => {
              writeClientCache(`investor:${investorId}`, fresh, 30_000);
              setData(fresh);
            })
            .catch(() => setRefreshError(true));
        }}
      />
    </div>
  );
}
