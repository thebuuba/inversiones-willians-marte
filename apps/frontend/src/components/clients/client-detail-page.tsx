'use client';

import { PunctualityRing, getPunctualityMeta } from '@/components/ui/punctuality-ring';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import Link from 'next/link';
import Image from 'next/image';
import QRCode from 'qrcode';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { getClient, updateClient, deleteClient } from '@/lib/api/clients';
import {
  getDocuments,
  createDocument,
  createDocumentCaptureSession,
  closeDocumentCaptureSession,
  deleteDocument,
  renameDocument,
  downloadDocument,
  viewDocument,
} from '@/lib/api/documents';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { appendDocumentUploadFiles } from '@/lib/document-image-processing';
import { formatDop } from '@/lib/currency';
import { getLoanStatusBadgeClass } from '@/lib/loan-status-visuals';
import { buildMobileCaptureUrl } from '@/lib/mobile-capture-url';
import {
  getClientLoanStats,
  getLoanCollectionStatus,
} from '@/components/loans/loan-detail.helpers';
import { deleteLoan } from '@/lib/api/loans';
import { InteractionModal } from '@/components/loans/collection-management-panel';
import { invalidateCachePrefix, useClientCache } from '@/lib/use-client-cache';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import { parseClientNotes, type ClientNote } from './client-notes';
import {
  buildClientProfileGroups,
  formatClientCedula,
  formatClientPhone,
  formatFileSizeCompact,
  getClientPrimaryPortfolio,
  getLoanBalanceCaption,
  isRenewalEligible,
} from './client-detail.helpers';
import type { ClientDetail, LoanSummary, DocumentItem, ApiResponse } from '@inversiones/shared';
import {
  ArrowLeft,
  Banknote,
  Check,
  CircleAlert,
  CircleCheck,
  CreditCard,
  Download,
  Eye,
  FileText,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  PhoneCall,
  Plus,
  QrCode,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react';

const tabs = ['Préstamos', 'Documentos', 'Notas', 'Historial', 'Perfil'] as const;
type ClientTab = (typeof tabs)[number];

const fmt = (n: number | string) => formatDop(n, { space: true });
const fmtDate = (s: string | Date) =>
  new Date(s).toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' });
const fmtLong = (s: string | Date) =>
  new Date(s).toLocaleDateString('es-DO', { dateStyle: 'long' });

function formatWaPhone(phone: string | null | undefined) {
  const digits = phone?.replace(/\D/g, '') ?? '';
  if (digits.length < 10) return null;
  return digits.length === 10 ? `1${digits}` : digits;
}

function getInitials(firstName: string, lastName: string) {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase() || 'CL';
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${active ? 'bg-state-success-bg text-state-success' : 'bg-state-neutral-bg text-state-neutral'}`}>
      <span className={`size-1.5 rounded-full ${active ? 'bg-state-success-dot' : 'bg-state-neutral-dot'}`} />
      {active ? 'Activo' : 'Inactivo'}
    </span>
  );
}

function LoanStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex min-h-6 w-fit items-center justify-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${getLoanStatusBadgeClass(status)}`}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {status === 'Pagado' ? 'Terminado' : status}
    </span>
  );
}

type Installment = NonNullable<LoanSummary['schedule']>[number];

function isUnpaid(row: Installment) {
  return row.status !== 'PAID' && row.status !== 'CANCELLED';
}

function isOpen(loan: LoanSummary) {
  return (loan.status === 'ACTIVE' || loan.status === 'OVERDUE') && Number(loan.balance) > 0;
}

function loanLabel(loan: LoanSummary) {
  if (loan.status === 'PAID') return 'Pagado';
  if (loan.status === 'RESTRUCTURED') return 'Reestructurado';
  if (loan.status === 'WRITTEN_OFF') return 'Castigado';
  const label = getLoanCollectionStatus(loan);
  return loan.status === 'OVERDUE' && label !== 'Vencido' ? 'Atrasado' : label;
}

function isLate(loan: LoanSummary) {
  return ['Atrasado', 'Vencido'].includes(loanLabel(loan));
}

// Match the client list's scoring rules, using calendar dates for installments.
function punctualityScore(loans: LoanSummary[]) {
  if (!loans.length) return null;
  if (loans.every((loan) => loan.status === 'PAID')) return 95;
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const open = loans.filter(isOpen);
  const lateCount = open.filter(isLate).length;
  let days = 0;
  for (const loan of open) {
    for (const row of loan.schedule ?? []) {
      if (!isUnpaid(row)) continue;
      const due = Date.parse(row.dueDate.slice(0, 10));
      if (Number.isFinite(due)) days = Math.max(days, (today - due) / 86_400_000);
    }
  }
  return Math.max(20, 94 - days * 2 - (lateCount > 1 ? 8 : 0) - (lateCount && !days ? 15 : 0));
}

function scheduleDate(date: string) {
  return fmtDate(date.slice(0, 10) + 'T12:00:00');
}

function InstallmentPreview({ loan }: { loan: LoanSummary }) {
  const rows = loan.schedule ?? [];
  if (!rows.length) return <p className="mt-5 text-xs text-text-muted">Sin cuotas programadas.</p>;
  const next = rows.findIndex(isUnpaid);
  const start = Math.max(0, Math.min(rows.length - 4, next < 0 ? rows.length : next - 1));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return (
    <div className="mt-5 border-t border-border-soft pt-3">
      <ul aria-label={`Cuotas del préstamo P-${loan.loanNumber}`} className="divide-y divide-border-soft/70">
        {rows.slice(start, start + 4).map((row, index) => {
          const number = start + index + 1;
          const paid = row.status === 'PAID';
          const overdue =
            isOpen(loan) &&
            isUnpaid(row) &&
            (row.status === 'OVERDUE' || new Date(row.dueDate.slice(0, 10) + 'T00:00:00') < today);
          const label = paid
            ? 'Pagada'
            : row.status === 'CANCELLED'
              ? 'Cancelada'
              : overdue
                ? row.status === 'PARTIAL'
                  ? 'Parcial vencida'
                  : 'Vencida'
                : row.status === 'PARTIAL'
                  ? 'Parcial'
                  : 'Pendiente';
          return (
            <li
              key={number}
              className={`flex items-center justify-between gap-3 py-2.5 text-sm ${overdue ? '-mx-2.5 rounded-xl bg-rose-500/6 px-2.5' : ''}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${paid ? 'bg-emerald-500 text-white' : overdue ? 'bg-rose-500/15 text-state-danger' : start + index === next ? 'bg-primary-soft text-primary' : 'bg-surface-subtle text-text-muted'}`}
                >
                  {paid ? <Check aria-hidden="true" className="size-3.5" /> : number}
                </span>
                <span className="text-[13px] font-medium text-text-primary tabular-nums">
                  {scheduleDate(row.dueDate)}
                </span>
                <span className="hidden text-[11px] text-text-muted sm:inline">Cuota {number}</span>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <ScaledMoney
                  value={Number(row.amount)}
                  decimals={2}
                  className="text-[13px] font-bold text-text-primary"
                />
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${paid ? 'bg-state-success-bg text-state-success' : overdue ? 'bg-state-danger-bg text-state-danger' : row.status === 'PARTIAL' ? 'bg-state-warning-bg text-state-warning' : start + index === next ? 'bg-primary-soft text-primary' : 'bg-surface-subtle text-text-muted'}`}
                >
                  {label}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {rows.length > 4 ? (
        <Link href={`/prestamos/${loan.id}`} className="mt-2 inline-flex text-xs font-semibold text-primary hover:underline">
          Ver las {rows.length} cuotas →
        </Link>
      ) : null}
    </div>
  );
}

function LoanTableRow({
  loan,
  onDelete,
  onError,
  onContact,
  clientPunctualityScore,
}: {
  loan: LoanSummary;
  onDelete: (loanId: string) => void;
  onError: (msg: string) => void;
  onContact: () => void;
  clientPunctualityScore: number | null;
}) {
  const router = useRouter();
  const statusLabel = loanLabel(loan);
  const frequency =
    loan.paymentFreq === 'MONTHLY'
      ? 'Mensual'
      : loan.paymentFreq === 'BIWEEKLY'
        ? 'Quincenal'
        : loan.paymentFreq === 'WEEKLY'
          ? 'Semanal'
          : loan.paymentFreq === 'DAILY'
            ? 'Diario'
            : loan.paymentFreq;
  const paidInstallments = loan.schedule?.filter((row) => row.status === 'PAID').length ?? 0;
  const totalAmountNum = Number(loan.totalAmount || 0);
  const balanceNum = Number(loan.balance || 0);
  const progressPct =
    totalAmountNum > 0
      ? Math.max(
          0,
          Math.min(100, Math.round(((totalAmountNum - balanceNum) / totalAmountNum) * 100)),
        )
      : loan.status === 'PAID'
        ? 100
        : 0;
  const collectible = isOpen(loan);
  const balanceCaption = getLoanBalanceCaption(loan);
  const punctualityMeta = getPunctualityMeta(clientPunctualityScore);
  const renewalEligible = isRenewalEligible({
    isOpen: collectible,
    isLate: isLate(loan),
    progressPct,
    punctualityScore: clientPunctualityScore,
  });
  const [deletingLoan, setDeletingLoan] = useState(false);

  const handleDelete = async () => {
    if (
      !window.confirm(`¿Eliminar préstamo #${loan.loanNumber}? Esta acción no se puede deshacer.`)
    )
      return;
    setDeletingLoan(true);
    try {
      await deleteLoan(loan.id);
      onDelete(loan.id);
    } catch {
      setDeletingLoan(false);
      onError('No se pudo eliminar el préstamo. Inténtalo de nuevo.');
    }
  };

  return (
    <div
      aria-label={`Abrir préstamo #${loan.loanNumber}`}
      className="cursor-pointer p-6 transition hover:bg-surface-subtle/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('a, button, [role="menuitem"]')) return;
        router.push(`/prestamos/${loan.id}`);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
        router.push(`/prestamos/${loan.id}`);
      }}
      role="link"
      tabIndex={0}
      title="Clic para abrir el préstamo"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-base font-extrabold text-text-primary">
              P-{loan.loanNumber}
            </h2>
            <LoanStatusBadge status={statusLabel} />
          </div>
          <p className="mt-1 text-xs text-text-muted tabular-nums [overflow-wrap:anywhere]">
            {frequency} · {loan.term} {loan.term === 1 ? 'cuota' : 'cuotas'} · {Number(loan.interestRate)}% ·{' '}
            {loan.portfolio?.name || 'General'}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          <div className="text-right">
            {balanceCaption ? (
              <p className="text-[11px] text-text-muted tabular-nums">
                {balanceCaption.label} {fmt(balanceCaption.referenceAmount)}
              </p>
            ) : null}
            <ScaledMoney
              value={Number(loan.balance)}
              decimals={2}
              className="text-[22px] font-extrabold leading-none tracking-tight text-text-primary"
            />
          </div>
          {collectible ? (
            <Link
              href={`/prestamos/cobrar?loanId=${loan.id}`}
              className="inline-flex h-9 items-center rounded-full bg-primary-soft px-4 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
            >
              Cobrar
            </Link>
          ) : null}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label={`Opciones del préstamo #${loan.loanNumber}`}
                className="flex size-9 items-center justify-center rounded-full bg-surface-subtle/70 text-text-muted transition hover:bg-surface-subtle hover:text-text-primary"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={4}
                className="z-50 min-w-44 overflow-hidden rounded-[20px] border border-border-soft bg-card p-1.5 shadow-modal"
              >
                <DropdownMenu.Item asChild>
                  <Link
                    href={`/prestamos/${loan.id}`}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Abrir detalle
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item asChild>
                  <Link
                    href={`/prestamos/cobrar?loanId=${loan.id}`}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    Registrar cobro
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item asChild>
                  <Link
                    href={`/prestamos/${loan.id}/editar`}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar préstamo
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="mx-2 my-1 border-t border-border-soft" />
                <DropdownMenu.Item
                  disabled={deletingLoan}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-state-danger outline-none hover:bg-state-danger-bg"
                  onSelect={(event) => {
                    event.preventDefault();
                    if (deletingLoan) return;
                    void handleDelete();
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {deletingLoan ? 'Eliminando...' : 'Eliminar'}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>
      <div className="mt-5 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-text-secondary tabular-nums">
            {paidInstallments} de {loan.term} {loan.term === 1 ? 'cuota pagada' : 'cuotas pagadas'}
          </span>
          <span className="text-xs font-bold text-text-primary tabular-nums">{progressPct}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
      {renewalEligible ? (
        <p className="mt-4 rounded-2xl bg-violet-500/8 px-3.5 py-2.5 text-xs font-medium text-violet-800 dark:bg-violet-500/15 dark:text-violet-200">
          Elegible para renovación: lleva {progressPct}% pagado y puntualidad{' '}
          {punctualityMeta.grade}.
        </p>
      ) : collectible && isLate(loan) ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-state-warning">
          <span className="inline-flex items-center gap-2">
            <CircleAlert className="size-4 shrink-0" />
            Contacta al cliente para acordar el pago del saldo vencido.
          </span>
          <button
            type="button"
            onClick={onContact}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-card px-3.5 font-bold shadow-soft transition hover:bg-primary hover:text-text-inverse"
          >
            <PhoneCall className="size-3.5" /> Contactar
          </button>
        </div>
      ) : null}
      <InstallmentPreview loan={loan} />
    </div>
  );
}

function ClientLoansTab({
  clientId,
  loans,
  onDeleteLoan,
  onError,
  onContact,
  clientPunctualityScore,
}: {
  clientId: number;
  loans: LoanSummary[];
  onDeleteLoan: (loanId: string) => void;
  onError: (msg: string) => void;
  onContact: () => void;
  clientPunctualityScore: number | null;
}) {
  return (
    <div>
      {loans.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <Banknote className="h-8 w-8 text-text-muted" />
          <p className="mt-3 text-sm font-semibold text-text-primary">Sin préstamos registrados</p>
          <p className="mt-1 text-xs text-text-secondary">
            Crea el primer préstamo de este cliente para iniciar su historial.
          </p>
          <Link
            href={`/prestamos/nuevo?cliente=${clientId}`}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-text-inverse"
          >
            <Plus className="h-3.5 w-3.5" />
            Crear préstamo
          </Link>
        </div>
      ) : (
        <div className="divide-y divide-border-soft">
          {loans.map((loan) => (
            <LoanTableRow
              key={loan.id}
              loan={loan}
              onDelete={onDeleteLoan}
              onError={onError}
              onContact={onContact}
              clientPunctualityScore={clientPunctualityScore}
            />
          ))}
        </div>
      )}
    </div>
  );
}

const documentTypeLabels: Record<string, string> = {
  cedula: 'Cédula',
  recibo: 'Recibo',
  acto_notarial: 'Acto notarial',
  otro: 'Otro',
  general: 'General',
};

const processingStatusLabels: Record<
  string,
  { label: string; className: string; icon: typeof CircleCheck }
> = {
  processed: {
    label: 'Procesado',
    className: 'bg-state-success-bg text-state-success',
    icon: CircleCheck,
  },
  needs_review: {
    label: 'Revisar',
    className: 'bg-state-warning-bg text-state-warning',
    icon: CircleAlert,
  },
  failed: {
    label: 'Fallo',
    className: 'bg-state-danger-bg text-state-danger',
    icon: CircleAlert,
  },
  not_applicable: {
    label: 'No aplica',
    className: 'bg-state-neutral-bg text-text-muted',
    icon: CircleAlert,
  },
  pending: {
    label: 'Pendiente',
    className: 'bg-state-info-bg text-state-info',
    icon: CircleAlert,
  },
};

function DocumentCard({
  doc,
  onDelete,
  onRename,
}: {
  doc: DocumentItem;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => Promise<void>;
}) {
  const typeKey = doc.documentType ?? doc.category ?? 'otro';
  const iconClass =
    typeKey === 'cedula' || doc.mimeType?.startsWith('image/')
      ? 'bg-blue-500/10 text-state-info'
      : typeKey === 'acto_notarial' || doc.mimeType === 'application/pdf'
        ? 'bg-rose-500/10 text-state-danger'
        : 'bg-primary-soft text-primary';
  const status = doc.processingStatus ? processingStatusLabels[doc.processingStatus] : null;
  const StatusIcon = status?.icon;
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(doc.name);
  const [savingName, setSavingName] = useState(false);
  const [renameError, setRenameError] = useState('');
  const [fileError, setFileError] = useState('');

  async function openDocument() {
    setFileError('');
    try {
      await viewDocument(doc.id);
    } catch {
      setFileError(
        'El archivo no está disponible. Puedes eliminar este registro y subirlo otra vez.',
      );
    }
  }

  async function saveDocument() {
    setFileError('');
    try {
      await downloadDocument(doc.id, doc.name);
    } catch {
      setFileError(
        'El archivo no está disponible. Puedes eliminar este registro y subirlo otra vez.',
      );
    }
  }

  async function saveName() {
    const name = draftName.trim();
    if (!name || name === doc.name) {
      setDraftName(doc.name);
      setEditing(false);
      return;
    }
    setSavingName(true);
    setRenameError('');
    try {
      await onRename(doc.id, name);
      setEditing(false);
    } catch {
      setRenameError('No se pudo cambiar el nombre.');
    } finally {
      setSavingName(false);
    }
  }

  return (
    <div
      className={`flex min-w-0 cursor-pointer flex-col justify-between gap-3 rounded-2xl p-3 transition hover:brightness-95 ${iconClass}`}
      onClick={() => {
        if (doc.fileUrl) void openDocument();
      }}
    >
      <div className="min-w-0 space-y-2">
        <div
          className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${iconClass}`}
        >
          <FileText className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          {editing ? (
            <div
              className="flex min-w-0 flex-wrap items-center gap-1"
              onClick={(event) => event.stopPropagation()}
            >
              <input
                aria-label="Nuevo nombre del documento"
                autoFocus
                className="h-9 w-full min-w-0 rounded-xl border border-primary bg-card px-3 text-sm font-semibold text-text-primary outline-none ring-2 ring-primary-soft"
                disabled={savingName}
                maxLength={160}
                onChange={(event) => setDraftName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void saveName();
                  if (event.key === 'Escape') {
                    setDraftName(doc.name);
                    setEditing(false);
                    setRenameError('');
                  }
                }}
                value={draftName}
              />
              <button
                aria-label="Guardar nombre"
                className="grid size-9 place-items-center rounded-full bg-primary text-text-inverse transition hover:opacity-90 disabled:opacity-50"
                disabled={savingName || !draftName.trim()}
                onClick={() => void saveName()}
                type="button"
              >
                {savingName ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
              </button>
              <button
                aria-label="Cancelar cambio de nombre"
                className="grid size-9 place-items-center rounded-full border border-border-strong-ui text-text-muted transition hover:bg-surface-subtle"
                disabled={savingName}
                onClick={() => {
                  setDraftName(doc.name);
                  setEditing(false);
                  setRenameError('');
                }}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <p
              title={doc.name}
              className="line-clamp-2 text-xs font-bold text-text-primary [overflow-wrap:anywhere]"
            >
              {doc.name}
            </p>
          )}
          {renameError ? (
            <p className="mt-1 text-xs font-semibold text-state-danger">{renameError}</p>
          ) : null}
          {fileError ? (
            <p className="mt-1 text-xs font-semibold text-state-danger">{fileError}</p>
          ) : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">
              {documentTypeLabels[typeKey] ?? typeKey}
            </span>
            {status && StatusIcon ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.className}`}
              >
                <StatusIcon className="h-3 w-3" />
                {status.label}
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-[10px] text-text-muted tabular-nums">
            {[formatFileSizeCompact(doc.fileSize), fmtDate(doc.createdAt)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between text-text-muted">
        {!editing ? (
          <button
            aria-label={`Cambiar nombre de ${doc.name}`}
            className="rounded-full p-1.5 transition hover:bg-surface-muted-ui hover:text-text-primary"
            onClick={(event) => {
              event.stopPropagation();
              setDraftName(doc.name);
              setEditing(true);
              setRenameError('');
            }}
            type="button"
          >
            <Pencil className="h-4 w-4" />
          </button>
        ) : null}
        {doc.fileUrl && (
          <button
            aria-label={`Ver ${doc.name}`}
            className="rounded-full p-1.5 transition hover:bg-surface-muted-ui hover:text-text-primary"
            onClick={(e) => {
              e.stopPropagation();
              void openDocument();
            }}
            type="button"
          >
            <Eye className="h-4 w-4" />
          </button>
        )}
        {doc.fileUrl && (
          <button
            aria-label={`Descargar ${doc.name}`}
            className="rounded-full p-1.5 transition hover:bg-surface-muted-ui hover:text-text-primary"
            onClick={(e) => {
              e.stopPropagation();
              void saveDocument();
            }}
            type="button"
          >
            <Download className="h-4 w-4" />
          </button>
        )}
        <button
          aria-label={`Eliminar ${doc.name}`}
          className="rounded-full p-1.5 transition hover:bg-state-danger-bg hover:text-state-danger"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(doc.id);
          }}
          type="button"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function UploadModal({
  open,
  clientId,
  documentsCount,
  onClose,
  onUpload,
  uploading,
}: {
  open: boolean;
  clientId: number;
  documentsCount: number;
  onClose: () => void;
  onUpload: (file: File, name: string) => Promise<boolean>;
  uploading: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [captureUrl, setCaptureUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [captureToken, setCaptureToken] = useState('');
  const [captureLimitLabel, setCaptureLimitLabel] = useState('');
  const [creatingCaptureSession, setCreatingCaptureSession] = useState(false);
  const [captureError, setCaptureError] = useState('');
  const [captureInitialCount, setCaptureInitialCount] = useState<number | null>(null);
  const captureReceived =
    open &&
    Boolean(qrDataUrl) &&
    captureInitialCount != null &&
    documentsCount > captureInitialCount;

  const resetForm = useCallback(() => {
    setFile(null);
    setName('');
    setCaptureUrl('');
    setQrDataUrl('');
    setCaptureToken('');
    setCaptureLimitLabel('');
    setCaptureError('');
    setCaptureInitialCount(null);
  }, []);

  const closeModal = useCallback(() => {
    if (captureToken) {
      closeDocumentCaptureSession(captureToken).catch((error) => {
        console.error('Error al cerrar sesion de captura movil:', error);
      });
    }
    resetForm();
    onClose();
  }, [captureToken, onClose, resetForm]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) {
      setFile(f);
      setName(f.name.replace(/\.[^/.]+$/, ''));
    }
  }

  async function handleSubmit() {
    if (!file) return;
    if (await onUpload(file, name || file.name)) closeModal();
    else
      setCaptureError(
        'No se pudo subir el archivo. Verifica que no exceda 10 MB e inténtalo de nuevo.',
      );
  }

  async function handleCreateCaptureSession() {
    setCreatingCaptureSession(true);
    setCaptureError('');
    try {
      if (captureToken) {
        await closeDocumentCaptureSession(captureToken).catch((error) => {
          console.error('Error al cerrar sesion de captura movil anterior:', error);
        });
      }
      const session = await createDocumentCaptureSession(clientId);
      const nextCaptureUrl = await buildMobileCaptureUrl(
        `/captura-documento/${encodeURIComponent(session.token)}`,
      );
      const nextQrDataUrl = await QRCode.toDataURL(nextCaptureUrl, {
        margin: 1,
        width: 240,
        color: { dark: '#0B756B' },
      });
      setCaptureUrl(nextCaptureUrl);
      setQrDataUrl(nextQrDataUrl);
      setCaptureToken(session.token);
      setCaptureLimitLabel(
        session.maxUploads
          ? `${session.uploadCount ?? 0}/${session.maxUploads} documentos permitidos`
          : '',
      );
      setCaptureInitialCount(documentsCount);
    } catch (error) {
      console.error('Error al crear sesion de captura movil:', error);
      setCaptureError('No se pudo generar el QR. Intenta de nuevo.');
    } finally {
      setCreatingCaptureSession(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={closeModal}
    >
      <div
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[20px] border border-border-soft bg-card p-6 shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-text-primary">Subir documento</h3>
            <p className="mt-0.5 text-xs text-text-secondary">
              Selecciona un archivo o captura desde tu teléfono con QR.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={closeModal}
            className="flex size-9 items-center justify-center rounded-full bg-surface-subtle text-text-secondary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 rounded-2xl border border-primary-border bg-primary-soft p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-text-primary">Capturar con teléfono</p>
              <p className="mt-0.5 text-xs text-text-secondary">
                Genera un QR para tomar la foto desde el celular.
              </p>
            </div>
            <button
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-text-inverse transition hover:opacity-90 disabled:opacity-50"
              disabled={creatingCaptureSession}
              onClick={handleCreateCaptureSession}
              title="Generar QR de captura"
              type="button"
            >
              {creatingCaptureSession ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <QrCode className="h-4 w-4" />
              )}
            </button>
          </div>

          {qrDataUrl ? (
            <div className="mt-3 flex flex-col items-center rounded-xl bg-card p-4 text-center">
              <Image
                alt="QR para capturar documento con el teléfono"
                className="h-44 w-44"
                height={176}
                src={qrDataUrl}
                unoptimized
                width={176}
              />
              <p className="mt-3 text-xs font-medium text-text-secondary">
                {captureReceived
                  ? 'Documento recibido. Puedes subir otro desde el teléfono.'
                  : 'Escanea este QR con el teléfono.'}
              </p>
              {captureLimitLabel ? (
                <p className="mt-1 text-xs font-medium text-text-muted">{captureLimitLabel}</p>
              ) : null}
              <p className="mt-1 break-all text-[11px] text-text-muted">{captureUrl}</p>
            </div>
          ) : null}

          {captureError ? (
            <p className="mt-3 text-xs font-semibold text-state-danger">{captureError}</p>
          ) : null}
        </div>

        <div className="mb-4">
          <label className="mb-1.5 block text-xs font-semibold text-text-secondary">Archivo</label>
          <label className="flex h-24 cursor-pointer items-center justify-center rounded-2xl border-2 border-dashed border-border-strong-ui bg-surface-subtle px-4 text-center text-xs text-text-secondary transition hover:border-primary hover:bg-primary-soft/40">
            {file ? (
              <span className="font-semibold text-text-primary">{file.name}</span>
            ) : (
              <span>Haz clic para seleccionar un archivo (máx. 10 MB)</span>
            )}
            <input
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
              className="hidden"
              onChange={handleFileChange}
              type="file"
            />
          </label>
        </div>

        <div className="mb-5">
          <label className="mb-1.5 block text-xs font-semibold text-text-secondary">
            Nombre <span className="text-text-muted">(opcional)</span>
          </label>
          <input
            className="h-10 w-full rounded-xl border border-border-soft bg-surface-subtle px-3.5 text-sm text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary focus:ring-2 focus:ring-primary-soft"
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre del documento"
            value={name}
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            className="h-9 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
            disabled={uploading}
            onClick={closeModal}
            type="button"
          >
            Cancelar
          </button>
          <button
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-semibold text-text-inverse transition hover:opacity-90 disabled:opacity-50"
            disabled={!file || uploading}
            onClick={handleSubmit}
            type="button"
          >
            {uploading ? 'Subiendo...' : 'Subir'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ClientDocumentsTab({ clientId, onCountChange }: {
  clientId: number;
  onCountChange: (count: number | null) => void;
}) {
  const {
    data,
    loading,
    error,
    retry: refreshDocuments,
  } = useClientCache(
    `client-documents:${clientId}`,
    () => getDocuments(clientId),
    30_000,
    'No se pudieron cargar los documentos.',
  );
  const documents = data ?? [];
  useEffect(() => {
    onCountChange(data?.length ?? null);
  }, [data, onCountChange]);
  const [actionError, setActionError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    if (!showModal || loading) return;
    const timeout = window.setTimeout(refreshDocuments, 3000);
    return () => window.clearTimeout(timeout);
  }, [loading, refreshDocuments, showModal]);

  async function handleUpload(file: File, name: string) {
    setActionError('');
    setUploading(true);
    try {
      const fd = new FormData();
      await appendDocumentUploadFiles(fd, file);
      fd.append('name', name);
      fd.append('clientId', String(clientId));
      await createDocument(fd);
      refreshDocuments();
      return true;
    } catch {
      return false;
    } finally {
      setUploading(false);
    }
  }

  function handleDelete(id: string) {
    if (!window.confirm('¿Eliminar este documento?')) return;
    setActionError('');
    deleteDocument(id)
      .then(refreshDocuments)
      .catch(() => setActionError('No se pudo eliminar el documento.'));
  }

  async function handleRename(id: string, name: string) {
    await renameDocument(id, name);
    refreshDocuments();
  }

  return (
    <div className="space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-bold text-text-primary">Documentos del cliente</h2>
        <button
          aria-label="Subir documento"
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
          onClick={() => setShowModal(true)}
          type="button"
        >
          <Upload className="size-4" /> Subir documento
        </button>
      </div>
      {actionError && (
        <p role="alert" className="mb-3 text-xs text-state-danger">
          {actionError}
        </p>
      )}
      {error && <LoadError message={error} retry={refreshDocuments} />}
      <UploadModal
        open={showModal}
        clientId={clientId}
        documentsCount={documents.length}
        onClose={() => setShowModal(false)}
        onUpload={handleUpload}
        uploading={uploading}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {loading && !data ? (
          <div
            aria-label="Cargando documentos"
            role="status"
            className="col-span-full h-32 animate-pulse rounded-2xl bg-surface-subtle"
          />
        ) : !data ? null : documents.length === 0 ? (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="col-span-full rounded-2xl border-2 border-dashed border-primary-border bg-primary-soft/40 px-3 py-6 text-center transition hover:border-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-primary"
          >
            <Upload className="mx-auto h-7 w-7 text-primary" />
            <span className="mt-2 block text-sm font-bold text-primary">
              Subir primer documento
            </span>
            <span className="mt-1 block text-xs text-text-secondary">
              Sube la cédula, pagarés o fotos desde el celular con QR.
            </span>
          </button>
        ) : (
          documents.map((doc) => (
            <DocumentCard key={doc.id} doc={doc} onDelete={handleDelete} onRename={handleRename} />
          ))
        )}
      </div>
    </div>
  );
}

function LoadError({ message, retry }: { message: string; retry: () => void }) {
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

const historyDots: Record<string, string> = {
  Pago: 'bg-state-success-dot',
  Cliente: 'bg-state-info-dot',
  Préstamo: 'bg-primary',
  Nota: 'bg-state-warning-dot',
  Documento: 'bg-state-neutral-dot',
};

function ClientHistoryTab({ clientId }: { clientId: number }) {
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
          className="h-40 animate-pulse rounded-2xl bg-surface-subtle"
        />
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

function ClientNotesBody({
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
              <span className="text-[11px]">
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

function ClientInfoGrid({ clientData }: { clientData: ClientDetail }) {
  const groups = buildClientProfileGroups(clientData);

  return (
    <div className="divide-y divide-border-soft px-5 sm:px-6">
      {groups.map((group) => (
        <section key={group.title} className="py-5">
          <h2 className="text-[15px] font-bold tracking-tight text-text-primary">{group.title}</h2>
          <dl className="mt-3 grid grid-cols-1 gap-x-5 sm:grid-cols-2 lg:grid-cols-3">
            {group.items.map((item) => (
              <div
                key={item.label}
                className="min-w-0 border-b border-border-soft py-3 [overflow-wrap:anywhere]"
              >
                <dt className="text-xs text-text-muted">{item.label}</dt>
                <dd className="mt-1 text-sm font-semibold text-text-primary">{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

export function ClientDetailPage({ clientId }: { clientId: number }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<ClientTab>('Préstamos');
  const cachedInitialClient = readClientCache<ClientDetail>(`client:${clientId}`);
  const [clientData, setClientData] = useState<ClientDetail | null>(
    cachedInitialClient?.data ?? null,
  );
  const [loading, setLoading] = useState(!cachedInitialClient);
  const [attempt, setAttempt] = useState(0);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [actionError, setActionError] = useState('');
  const deletingClientRef = useRef(false);
  const [documentCounts, setDocumentCounts] = useState<{
    clientId: number;
    count: number | null;
  } | null>(null);
  const updateDocumentsCount = useCallback(
    (count: number | null) => setDocumentCounts({ clientId, count }),
    [clientId],
  );

  useEffect(() => {
    let cancelled = false;
    const cached = readClientCache<ClientDetail>(`client:${clientId}`);
    queueMicrotask(() => {
      if (!cancelled) {
        if (cached) {
          setClientData(cached.data);
          setLoading(false);
        } else {
          setLoading(true);
        }
      }
    });
    if (cached && !cached.stale) {
      return () => {
        cancelled = true;
      };
    }
    fetchClientCache(`client:${clientId}`, () => getClient(clientId), 30_000)
      .then((data) => {
        if (!cancelled) setClientData(data);
      })
      .catch(() => {
        if (!cancelled && !cached) setClientData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, attempt]);

  if (loading || (clientData && clientData.id !== clientId)) {
    return (
      <div aria-label="Cargando cliente" role="status" className="min-h-screen w-full animate-pulse space-y-6 bg-page px-4 pb-10 pt-2 sm:px-6 xl:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="h-5 w-24 rounded-full bg-surface-muted-ui" />
          <div className="h-10 w-64 rounded-full bg-surface-muted-ui" />
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(320px,1fr)]">
          <div className="h-48 rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5" />
          <div className="h-48 rounded-panel bg-primary-soft shadow-card dark:ring-1 dark:ring-white/5" />
        </div>
        <div className="h-80 rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5" />
      </div>
    );
  }

  if (!clientData) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center bg-page px-4 text-center font-sans">
        <UserRound className="h-10 w-10 text-text-muted" />
        <p className="mt-3 text-base font-bold text-text-primary">No se pudo cargar el cliente</p>
        <p className="mt-1 text-xs text-text-secondary">
          Es posible que el registro haya sido eliminado o no tengas permisos para verlo.
        </p>
        <button
          type="button"
          className="mt-3 h-9 rounded-full bg-card px-4 text-sm font-bold text-primary shadow-soft"
          onClick={() => {
            setLoading(true);
            setAttempt((value) => value + 1);
          }}
        >
          Reintentar
        </button>
        <Link
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-xs font-semibold text-text-inverse"
          href="/clientes"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a clientes
        </Link>
      </div>
    );
  }

  const fullName = `${clientData.firstName} ${clientData.lastName}`.trim();
  const collectibleLoans = clientData.loans.filter(isOpen);
  const activeLoans = collectibleLoans.length;
  const { totalPaid, totalBalance } = getClientLoanStats(clientData.loans);
  const totalContract = totalPaid + totalBalance;
  const recoveryPct =
    totalContract > 0
      ? Math.max(0, Math.min(100, Math.round((totalPaid / totalContract) * 100)))
      : 0;
  const paidLoansCount = clientData.loans.filter((loan) => loan.status === 'PAID').length;
  const clientPunctualityScore = punctualityScore(clientData.loans);
  const punctualityMeta = getPunctualityMeta(clientPunctualityScore);
  const since = new Date(clientData.createdAt)
    .toLocaleDateString('es-DO', { month: 'short', year: 'numeric' })
    .replace(' de ', ' ');
  const refreshHistory = () => {
    invalidateCachePrefix(`client-history:${clientId}`);
    setHistoryVersion((value) => value + 1);
  };
  const firstActiveLoan = collectibleLoans[0];
  const waPhone = formatWaPhone(clientData.phone);
  const primaryPortfolio = getClientPrimaryPortfolio(clientData.loans);
  const notesCount = parseClientNotes(clientData.notes).length;
  const documentsCount = documentCounts?.clientId === clientData.id ? documentCounts.count : null;

  const handleDeleteLoan = (loanId: string) => {
    refreshHistory();
    invalidateCachePrefix('clients:');
    invalidateCachePrefix('client:');
    setClientData((current) =>
      current ? { ...current, loans: current.loans.filter((l) => l.id !== loanId) } : current,
    );
  };

  const handleDeleteClient = async () => {
    if (deletingClientRef.current) return;
    if (
      !window.confirm('¿Estás seguro de eliminar este cliente? Esta acción no se puede deshacer.')
    )
      return;
    deletingClientRef.current = true;
    setDeleting(true);
    setActionError('');
    try {
      await deleteClient(clientId);
      invalidateCachePrefix('clients:');
      invalidateCachePrefix('client:');
      router.push('/clientes');
    } catch {
      setDeleting(false);
      setActionError('No se pudo eliminar el cliente. Inténtalo de nuevo.');
    } finally {
      deletingClientRef.current = false;
    }
  };

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 font-sans text-text-primary tabular-nums sm:px-6 xl:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/clientes" className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted transition hover:text-primary">
          <ArrowLeft className="size-3.5" /> Clientes
        </Link>
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          {waPhone && (
            <a
              href={`https://wa.me/${waPhone}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
            >
              <MessageCircle className="size-4" /> WhatsApp
            </a>
          )}
          <Link
            href={`/prestamos/nuevo?cliente=${clientId}`}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-card px-4 text-text-primary shadow-soft transition hover:text-primary dark:ring-1 dark:ring-white/5"
          >
            <Plus className="size-4" /> Préstamo
          </Link>
          <Link
            href={
              firstActiveLoan
                ? `/prestamos/cobrar?loanId=${firstActiveLoan.id}`
                : `/prestamos/nuevo?cliente=${clientId}`
            }
            className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
          >
            <Banknote className="size-4" /> Registrar cobro
          </Link>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label="Más acciones"
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-card text-text-secondary shadow-soft transition hover:text-primary dark:ring-1 dark:ring-white/5"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={6}
                className="z-50 min-w-48 overflow-hidden rounded-[20px] border border-border-soft bg-card p-1.5 shadow-modal"
              >
                <DropdownMenu.Item asChild>
                  <Link
                    href={`/clientes/${clientId}/editar`}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar cliente
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                  onSelect={() => setContactOpen(true)}
                >
                  <PhoneCall className="h-3.5 w-3.5" />
                  Contactar cliente
                </DropdownMenu.Item>
                {firstActiveLoan && (
                  <DropdownMenu.Item asChild>
                    <Link
                      href={`/prestamos/${firstActiveLoan.id}/editar`}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Editar préstamo
                    </Link>
                  </DropdownMenu.Item>
                )}
                <DropdownMenu.Separator className="mx-2 my-1 border-t border-border-soft" />
                <DropdownMenu.Item
                  disabled={deleting}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-state-danger outline-none hover:bg-state-danger-bg"
                  onSelect={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (deleting) return;
                    void handleDeleteClient();
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {deleting ? 'Eliminando...' : 'Eliminar cliente'}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>

      {actionError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
        >
          <span>{actionError}</span>
          <button type="button" aria-label="Cerrar error" onClick={() => setActionError('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(320px,1fr)]">
        <section aria-label="Identidad y puntualidad" className="flex min-w-0 flex-col justify-between gap-5 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              {clientData.photo ? (
                <div
                  aria-label={fullName}
                  className="size-14 shrink-0 rounded-[20px] bg-primary-soft bg-cover bg-center"
                  role="img"
                  style={{ backgroundImage: `url(${clientData.photo})` }}
                />
              ) : (
                <div className="flex size-14 shrink-0 items-center justify-center rounded-[20px] bg-primary-soft text-lg font-extrabold text-primary">
                  {getInitials(clientData.firstName, clientData.lastName)}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-text-primary [overflow-wrap:anywhere]">{fullName}</h1>
                  <StatusBadge active={clientData.active} />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
                  {!clientData.identification?.trim() && !clientData.phone?.trim() ? (
                    <Link href={`/clientes/${clientId}/editar`} className="font-medium text-primary hover:underline">
                      Completar teléfono o cédula →
                    </Link>
                  ) : (
                    <>
                      {clientData.identification?.trim() ? <span className="tabular-nums">{formatClientCedula(clientData.identification)}</span> : null}
                      {clientData.phone?.trim() ? (
                        <a href={`tel:${clientData.phone}`} className="font-medium tabular-nums hover:text-primary">{formatClientPhone(clientData.phone)}</a>
                      ) : null}
                      {clientData.city?.trim() || clientData.address?.trim() ? (
                        <span className="max-w-full truncate sm:max-w-56" title={clientData.city?.trim() || clientData.address?.trim()}>{clientData.city?.trim() || clientData.address?.trim()}</span>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-surface-subtle/75 px-3.5 py-2.5">
              <PunctualityRing score={clientPunctualityScore} size="md" appearance="polymet" />
              <div>
                <p className="text-[11px] font-medium text-text-muted">Puntualidad</p>
                <p className="text-xs font-extrabold text-text-primary tabular-nums">
                  {clientPunctualityScore != null ? `${clientPunctualityScore} · ` : ''}{punctualityMeta.label}
                </p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 border-t border-border-soft pt-4 text-xs sm:grid-cols-3">
            <div className="min-w-0">
              <span className="text-text-muted">Cartera</span>
              <span className="mt-0.5 block font-bold text-text-primary [overflow-wrap:anywhere]">{primaryPortfolio}</span>
            </div>
            <div>
              <span className="text-text-muted">Cliente desde</span>
              <span className="mt-0.5 block font-bold capitalize text-text-primary">{since}</span>
            </div>
            <div>
              <span className="text-text-muted">Acción rápida</span>
              <button type="button" onClick={() => setContactOpen(true)} className="mt-0.5 inline-flex items-center gap-1.5 font-bold text-primary hover:underline">
                <PhoneCall className="size-3.5" /> Contactar cliente
              </button>
            </div>
          </div>
        </section>
        <section aria-label="Resumen financiero del cliente" className="iwm-liquidity-gradient relative flex min-w-0 flex-col justify-between overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
            <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-12 size-40 rounded-full bg-white/8" />
            <div aria-hidden="true" className="pointer-events-none absolute bottom-0 right-5 flex items-end gap-2 opacity-35">
              <div className="h-8 w-4 rounded-t-lg bg-white/15" />
              <div className="h-12 w-4 rounded-t-lg bg-white/15" />
              <div className="h-16 w-4 rounded-t-lg bg-white/15" />
              <div className="h-24 w-4 rounded-t-lg bg-white/15" />
            </div>
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs text-white/75">
              <span>Saldo pendiente</span>
              <span className="tabular-nums">
                {activeLoans} {activeLoans === 1 ? 'préstamo activo' : 'préstamos activos'}
                {paidLoansCount > 0 ? ` · ${paidLoansCount} ${paidLoansCount === 1 ? 'saldado' : 'saldados'}` : ''}
              </span>
            </div>
            <div className="relative z-10 my-3">
              <ScaledMoney
                value={totalBalance}
                decimals={Number.isInteger(totalBalance) ? 0 : 2}
                className="block text-[32px] font-extrabold leading-none tracking-tight text-white"
                prefixClassName="text-white/75"
              />
            </div>
            <div className="relative z-10 space-y-2 border-t border-white/15 pt-3 text-xs">
              <div className="flex items-baseline justify-between gap-3">
                <div>
                  <span className="text-white/70">Pagado</span>
                  <ScaledMoney value={totalPaid} decimals={0} className="ml-1 font-bold text-emerald-200" prefixClassName="text-emerald-200/75" />
                </div>
                <span className="font-bold text-white tabular-nums">{recoveryPct}% recuperado</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full bg-emerald-200" style={{ width: `${Math.max(recoveryPct, totalContract > 0 ? 4 : 0)}%` }} />
              </div>
            </div>
        </section>
      </div>

      <section aria-label="Expediente del cliente" className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft px-6 py-4">
          <div role="group" aria-label="Secciones del cliente" className="inline-flex flex-wrap items-center gap-1 rounded-full bg-surface-subtle/90 p-1">
            {tabs.map((tab) => {
              const count =
                tab === 'Préstamos' ? clientData.loans.length
                  : tab === 'Documentos' ? documentsCount
                    : tab === 'Notas' ? notesCount
                      : null;
              return (
                <button
                  type="button"
                  key={tab}
                  aria-pressed={activeTab === tab}
                  onClick={() => setActiveTab(tab)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition ${activeTab === tab ? 'bg-card text-text-primary shadow-soft' : 'text-text-secondary hover:text-text-primary'}`}
                >
                  {tab}
                  {count != null ? (
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${activeTab === tab ? 'bg-primary-soft text-primary' : 'bg-surface-muted-ui text-text-muted'}`}>
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {activeTab === 'Préstamos' ? (
            <span className="text-xs font-medium text-text-muted tabular-nums">{activeLoans} {activeLoans === 1 ? 'préstamo activo' : 'préstamos activos'}</span>
          ) : activeTab === 'Perfil' ? (
            <Link href={`/clientes/${clientId}/editar`} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse">
              <Pencil className="size-3.5" /> Editar perfil
            </Link>
          ) : activeTab === 'Documentos' ? (
            <span className="text-xs font-medium text-text-muted">Bóveda digital · QR disponible</span>
          ) : activeTab === 'Notas' ? (
            <span className="text-xs font-medium text-text-muted">Visible solo para el equipo</span>
          ) : null}
        </div>
        {activeTab === 'Préstamos' ? (
          <ClientLoansTab
            clientId={clientData.id}
            loans={clientData.loans}
            onDeleteLoan={handleDeleteLoan}
            onError={setActionError}
            onContact={() => setContactOpen(true)}
            clientPunctualityScore={clientPunctualityScore}
          />
        ) : null}
        <div hidden={activeTab !== 'Documentos'}>
          <ClientDocumentsTab key={`docs-${clientData.id}`} clientId={clientData.id} onCountChange={updateDocumentsCount} />
        </div>
        <div hidden={activeTab !== 'Notas'}>
          <ClientNotesBody
            key={`notes-${clientData.id}`}
            client={clientData}
            onNotesChange={(notes) => {
              invalidateCachePrefix('client:');
              invalidateCachePrefix('clients:');
              refreshHistory();
              setClientData((current) => (current ? { ...current, notes } : current));
            }}
          />
        </div>
        {activeTab === 'Historial' ? <ClientHistoryTab key={historyVersion} clientId={clientData.id} /> : null}
        {activeTab === 'Perfil' ? <ClientInfoGrid clientData={clientData} /> : null}
      </section>

      {contactOpen ? (
        <InteractionModal
          altPhone={clientData.altPhone}
          clientId={clientData.id}
          clientName={fullName}
          phone={clientData.phone}
          onClose={() => setContactOpen(false)}
          onSaved={refreshHistory}
        />
      ) : null}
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
