'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { getInvestor } from '@/lib/api/investors';
import { getDocuments, createDocument, downloadDocument } from '@/lib/api/documents';
import { appendDocumentUploadFiles } from '@/lib/document-image-processing';
import { formatDop } from '@/lib/currency';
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
  CircleCheck,
  Download,
  Eye,
  File,
  Plus,
  TrendingUp,
  Percent,
  Phone,
  Mail,
  Upload,
  UserRound,
} from 'lucide-react';

const fmt = (n: number | string) => formatDop(n, { space: true, decimals: 2 });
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
  ACTIVE: { label: 'Activo', className: 'bg-primary-soft text-primary' },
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
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [data, setData] = useState<InvestorItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setLoading(true);
    });
    Promise.all([
      getInvestor(investorId),
      getDocuments(undefined, investorId).catch(() => {
        if (!cancelled) setDocumentError('No se pudieron cargar los documentos.');
        return [] as DocumentItem[];
      }),
    ])
      .then(([investor, docs]) => {
        if (!cancelled) {
          setData(investor);
          setDocuments(docs);
        }
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [investorId]);

  const capital = data?.capital ?? 0;
  const rate = data ? getInvestorOverview([data]).rate : 0;
  const investments = data?.investments ?? [];

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-page px-4 pb-10 pt-2 font-sans sm:px-6">
        <div className="mb-4 h-4 w-40 animate-pulse rounded-lg bg-surface-muted-ui" />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="space-y-4 xl:col-span-8">
            <div className="h-40 animate-pulse rounded-[20px] border border-border-soft bg-card" />
            <div className="grid gap-4 md:grid-cols-2">
              <div className="h-48 animate-pulse rounded-[20px] border border-border-soft bg-card" />
              <div className="h-48 animate-pulse rounded-[20px] border border-border-soft bg-card" />
            </div>
          </div>
          <div className="h-72 animate-pulse rounded-[20px] border border-border-soft bg-card xl:col-span-4" />
        </div>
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
          <p className="mt-4 text-sm font-semibold text-text-primary">Inversionista no encontrado.</p>
          <Link
            className="mt-4 inline-flex h-10 items-center rounded-xl bg-text-primary px-4 text-sm font-semibold text-text-inverse hover:opacity-90"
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

  const microKpis = [
    {
      label: 'Rendimiento mensual',
      value: fmt(monthlyReturn),
      detail: 'Interés mensual proyectado',
      icon: TrendingUp,
      iconClass: 'bg-primary-soft text-primary',
    },
    {
      label: 'Tasa ponderada',
      value: `${rate.toLocaleString('es-DO', { maximumFractionDigits: 2 })}%`,
      detail: 'Interés simple mensual',
      icon: Percent,
      iconClass: 'bg-state-info-bg text-state-info',
    },
    {
      label: 'Ganancias pagadas',
      value: gainsPaid === null ? '—' : fmt(gainsPaid),
      detail: 'Total recibido por el inversionista',
      icon: CircleCheck,
      iconClass: 'bg-state-success-bg text-state-success',
    },
  ];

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
      const docs = await getDocuments(undefined, investorId);
      setDocuments(docs ?? []);
    } catch {
      setDocumentError('No se pudo subir el documento. Intenta de nuevo.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  return (
    <div className="min-h-screen w-full bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6">
      <Link
        className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:text-primary-hover"
        href="/inversionistas"
      >
        <ArrowLeft className="h-4 w-4" />
        Volver a inversionistas
      </Link>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <section
            className={`${pageEntryHeaderClassName} overflow-hidden rounded-[20px] border border-border-soft bg-card p-5 shadow-card sm:p-6`}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-4">
                {data.photo ? (
                  <div
                    aria-label={data.name}
                    className="h-16 w-16 shrink-0 rounded-2xl border-2 border-border-soft bg-cover bg-center"
                    role="img"
                    style={{ backgroundImage: 'url(' + data.photo + ')' }}
                  />
                ) : (
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-lg font-bold text-primary tabular-nums">
                    {initialsOf(data.name)}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="truncate text-[26px] font-bold leading-tight tracking-[-0.02em] text-text-primary">
                      {data.name}
                    </h1>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${status.className}`}
                    >
                      {status.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm font-medium text-text-muted tabular-nums">
                    {data.code}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-text-secondary">
                    {data.cedula && <span className="tabular-nums">Cédula {data.cedula}</span>}
                    {data.phone && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" /> {data.phone}
                      </span>
                    )}
                    {data.email && (
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="truncate">{data.email}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="flex min-h-[188px] flex-col justify-between gap-4 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-text-muted">
                  <Banknote className="h-4 w-4 text-primary" aria-hidden="true" />
                  Capital total
                </span>
                <span className="rounded-full bg-primary-soft px-2.5 py-1 text-[11.5px] font-semibold text-primary tabular-nums">
                  {activeInvestmentCount}{' '}
                  {activeInvestmentCount === 1 ? 'activa' : 'activas'}
                </span>
              </div>
              <div>
                <p className="text-[34px] font-bold leading-none tracking-[-0.03em] text-text-primary tabular-nums">
                  {fmt(capital)}
                </p>
                <p className="mt-2 text-sm font-medium text-text-secondary">
                  Balance invertido por el inversionista
                </p>
              </div>
            </Card>

            <div className="overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card">
              {microKpis.map((kpi, index) => {
                const Icon = kpi.icon;
                return (
                  <div
                    key={kpi.label}
                    className={`flex items-center justify-between gap-2.5 px-4 py-3.5 ${index > 0 ? 'border-t border-border-soft' : ''}`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${kpi.iconClass}`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold leading-snug text-text-primary">
                          {kpi.label}
                        </p>
                        <p className="truncate text-[11px] font-medium text-text-muted">
                          {kpi.detail}
                        </p>
                      </div>
                    </div>
                    <p className="shrink-0 text-sm font-bold text-text-primary tabular-nums">
                      {kpi.value}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="space-y-4 xl:col-span-4">
          <section className="iwm-cash-card-gradient overflow-hidden rounded-[20px] p-5 text-white shadow-card sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/80">
                  Resumen del inversionista
                </p>
                <p className="mt-1 text-[15px] font-semibold tracking-[-0.01em]">
                  Capital activo y retorno
                </p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
                <TrendingUp className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="min-w-0 rounded-2xl bg-white/15 px-3 py-2.5">
                <p className="text-[11px] font-medium text-white/80">Capital activo</p>
                <p className="mt-1 truncate text-[15px] font-bold leading-tight tabular-nums">
                  {fmt(capital)}
                </p>
              </div>
              <div className="min-w-0 rounded-2xl bg-white/15 px-3 py-2.5">
                <p className="text-[11px] font-medium text-white/80">Retorno mensual</p>
                <p className="mt-1 truncate text-[15px] font-bold leading-tight tabular-nums">
                  {fmt(monthlyReturn)}
                </p>
              </div>
            </div>

            <div className="mt-2.5 rounded-2xl bg-white/15 px-3.5 py-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-medium text-white/80">Interés pendiente</p>
                <p className="text-sm font-bold tabular-nums">{fmt(pendingTotal)}</p>
              </div>
              <p className="mt-0.5 text-[11px] font-medium text-white/75">
                {pendingMonths > 0
                  ? `${pendingMonths} ${pendingMonths === 1 ? 'mensualidad' : 'mensualidades'} por pagar`
                  : 'Sin intereses vencidos'}
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2">
              <span className="rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-semibold">
                Tasa {data.rate}% mensual
              </span>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-bold text-[#111315] transition hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-primary"
                  >
                    Acciones
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    align="end"
                    sideOffset={6}
                    className="z-50 min-w-56 overflow-hidden rounded-2xl border border-border-soft bg-card p-1.5 text-text-primary shadow-modal"
                  >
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
                    <DropdownMenu.Item asChild>
                      <Link
                        className="flex cursor-pointer items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary data-[highlighted]:bg-surface-subtle data-[highlighted]:text-text-primary"
                        href={`/inversionistas/nuevo?sourceInvestorId=${investorId}`}
                      >
                        <Plus className="h-4 w-4" />
                        Nueva inversión
                      </Link>
                    </DropdownMenu.Item>
                    {investments.length === 1 && (
                      <>
                        <DropdownMenu.Separator className="my-1 h-px bg-border-soft" />
                        <DropdownMenu.Item asChild>
                          <button
                            className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm font-medium text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary data-[highlighted]:bg-surface-subtle data-[highlighted]:text-text-primary"
                            type="button"
                            onClick={(event) => {
                              event.currentTarget.focus();
                              setPaymentInvestmentId(investments[0].id);
                            }}
                          >
                            <Banknote className="h-4 w-4" />
                            Registrar pago
                          </button>
                        </DropdownMenu.Item>
                      </>
                    )}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </div>
          </section>
        </div>
      </div>

      <nav
        aria-label="Secciones del inversionista"
        className="scrollbar-none mt-6 flex items-center gap-2 overflow-x-auto"
      >
        {TABS.map((t, i) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === i}
            onClick={() => setTab(i)}
            className={`min-h-10 shrink-0 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === i
                ? 'bg-text-primary text-text-inverse shadow-card'
                : 'border border-border-soft bg-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
            }`}
          >
            {t}
            {i === 1 && documents.length > 0 && (
              <span className="ml-2 text-xs opacity-70 tabular-nums">{documents.length}</span>
            )}
          </button>
        ))}
      </nav>

      {tab === 0 && (
        <div className="mt-4 space-y-4">
          <section className="overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft px-5 py-4">
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
                  Inversiones del inversionista
                </h2>
                <p className="mt-0.5 text-xs font-medium text-text-muted">
                  Capital, rendimiento y vencimientos de cada inversión
                </p>
              </div>
              <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary tabular-nums">
                {investments.length} {investments.length === 1 ? 'inversión' : 'inversiones'}
              </span>
            </div>
            {investments.length === 0 ? (
              <div className="flex min-h-40 flex-col items-center justify-center gap-2 px-5 py-10 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-surface-subtle text-text-muted">
                  <Banknote className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="text-sm font-medium text-text-secondary">Sin inversiones registradas.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div
                  className={`grid min-w-[1000px] ${investmentTableColumns} items-center bg-surface-subtle px-6 py-3 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-text-muted`}
                >
                  <span>Código</span>
                  <span>Capital</span>
                  <span>Interés mensual</span>
                  <span>Próximo pago</span>
                  <span>Estado</span>
                  <span>Tasa</span>
                </div>
                {investments.map((investment) => {
                  const paymentStatus = investment.paymentStatus ?? 'SCHEDULED';
                  const statusVisual = investmentPaymentStatusVisuals[paymentStatus];
                  return (
                    <Link
                      key={investment.id}
                      className={`grid min-h-16 min-w-[1000px] ${investmentTableColumns} items-center border-t border-border-soft px-6 py-3 text-sm text-text-secondary transition hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary`}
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
                          className={`inline-flex min-h-7 min-w-[88px] items-center justify-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusVisual.className}`}
                        >
                          {statusVisual.label}
                        </span>
                      </span>
                      <span className="tabular-nums">{investment.rate}% mensual</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
          {data.notes && (
            <section className="rounded-[20px] border border-border-soft bg-primary-soft p-5 shadow-card">
              <p className="mb-1 text-[11.5px] font-semibold uppercase tracking-[0.1em] text-primary">
                Notas
              </p>
              <p className="text-sm font-medium text-text-secondary">{data.notes}</p>
            </section>
          )}
        </div>
      )}

      {documentError && (
        <p
          role="alert"
          className="mb-4 rounded-2xl border border-state-danger/30 bg-state-danger-bg p-4 text-sm font-medium text-state-danger"
        >
          {documentError}
        </p>
      )}

      {tab === 1 && (
        <div className="mt-4 space-y-3">
          <div className="flex justify-end">
            <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-text-primary px-4 text-sm font-semibold text-text-inverse hover:opacity-90">
              <Upload className="h-4 w-4" />
              {uploading ? 'Subiendo...' : 'Subir documento'}
              <input
                type="file"
                className="hidden"
                disabled={uploading}
                onChange={handleUpload}
              />
            </label>
          </div>
          {documents.length === 0 ? (
            <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-[20px] border border-dashed border-border-strong-ui bg-card px-5 py-10 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-surface-subtle text-text-muted">
                <File className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="text-sm font-medium text-text-secondary">Sin documentos adjuntos.</p>
            </div>
          ) : (
            documents.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-3 rounded-[20px] border border-border-soft bg-card px-5 py-4 shadow-card transition hover:bg-surface-subtle"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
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
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-border-soft px-3 text-sm font-semibold text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
                    onClick={() => downloadDocument(d.id, d.name)}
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
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {personalFields.map((r) => (
            <div
              key={r.label}
              className="rounded-[20px] border border-border-soft bg-card px-5 py-4 shadow-card"
            >
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                {r.label}
              </p>
              <p className="mt-1 text-sm font-semibold text-text-primary">{r.value}</p>
            </div>
          ))}
        </div>
      )}

      {refreshError && (
        <p role="alert" className="mt-4 text-sm font-medium text-state-danger">
          El pago se registró, pero no se pudo actualizar el saldo. Recarga el estado de cuenta.
        </p>
      )}

      <InvestorPaymentDialog
        investmentId={paymentInvestmentId}
        onClose={() => setPaymentInvestmentId(null)}
        onPaid={() => {
          setRefreshError(false);
          void getInvestor(investorId)
            .then(setData)
            .catch(() => setRefreshError(true));
        }}
      />
    </div>
  );
}
