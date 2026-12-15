'use client';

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
  getNextInstallmentAmount,
} from '@/components/loans/loan-detail.helpers';
import { deleteLoan } from '@/lib/api/loans';
import { InteractionModal } from '@/components/loans/collection-management-panel';
import { invalidateCachePrefix } from '@/lib/use-client-cache';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import {
  countClientNotes,
  formatClientNotesPreview,
  parseClientNotes,
  type ClientNote,
} from './client-notes';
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
  History,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  Phone,
  PhoneCall,
  Plus,
  QrCode,
  ScrollText,
  StickyNote,
  Trash2,
  TrendingUp,
  Upload,
  UserRound,
  X,
} from 'lucide-react';

type ClientTab =
  | 'Préstamos'
  | 'Información'
  | 'Documentos'
  | 'Historial'
  | 'Estado de Cuenta'
  | 'Notas';

const tabs: { label: ClientTab; icon: typeof UserRound }[] = [
  { label: 'Préstamos', icon: TrendingUp },
  { label: 'Información', icon: UserRound },
  { label: 'Documentos', icon: FileText },
  { label: 'Historial', icon: History },
  { label: 'Estado de Cuenta', icon: ScrollText },
  { label: 'Notas', icon: StickyNote },
];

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

function buildInfoCards(clientData: ClientDetail) {
  return [
    { label: 'Cédula', value: clientData.identification ?? '—' },
    { label: 'Teléfono', value: clientData.phone ?? '—' },
    { label: 'Tel. alternativo', value: clientData.altPhone ?? '—' },
    { label: 'Correo electrónico', value: clientData.email ?? '—' },
    { label: 'Dirección', value: clientData.address ?? '—' },
    { label: 'Género', value: clientData.gender ?? '—' },
    { label: 'Estado civil', value: clientData.maritalStatus ?? '—' },
    { label: 'Nacionalidad', value: clientData.nationality ?? '—' },
    {
      label: 'Fecha de nacimiento',
      value: clientData.birthDate ? fmtLong(clientData.birthDate) : '—',
    },
    {
      label: 'Dependientes',
      value: clientData.dependents != null ? String(clientData.dependents) : '—',
    },
    { label: 'Cliente desde', value: fmtLong(clientData.createdAt) },
    { label: 'Notas', value: formatClientNotesPreview(clientData.notes) },
  ];
}

interface HistoryEvent {
  type: string;
  amount?: string;
  title: string;
  detail?: string;
  author: string;
  date: string;
}

function StatusBadge({ active }: { active: boolean }) {
  return active ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary">
      <span className="h-1.5 w-1.5 rounded-full bg-accent-lime" />
      Activo
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-state-neutral-bg px-2.5 py-0.5 text-[11px] font-semibold text-text-muted">
      <span className="h-1.5 w-1.5 rounded-full bg-state-neutral-dot" />
      Inactivo
    </span>
  );
}

function LoanStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex min-h-6 w-fit items-center justify-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${getLoanStatusBadgeClass(status)}`}
    >
      {status === 'Pagado' ? 'Terminado' : status}
    </span>
  );
}

const loanTableColumns =
  'grid-cols-[54px_minmax(98px,0.95fr)_minmax(98px,0.9fr)_minmax(124px,1.15fr)_minmax(96px,0.9fr)_minmax(98px,0.95fr)_92px_104px]';

function LoanTableRow({
  loan,
  onDelete,
  onError,
}: {
  loan: LoanSummary;
  onDelete: (loanId: string) => void;
  onError: (msg: string) => void;
}) {
  const router = useRouter();
  const statusLabel = getLoanCollectionStatus(loan);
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
  const nextDueDate = loan.schedule?.find((row) => row.status !== 'PAID')?.dueDate;
  const nextInstallmentAmount = getNextInstallmentAmount(
    loan.schedule ?? [],
    loan.totalAmount,
    loan.term,
  );
  const totalAmountNum = Number(loan.totalAmount || 0);
  const balanceNum = Number(loan.balance || 0);
  const progressPct =
    totalAmountNum > 0
      ? Math.max(0, Math.min(100, Math.round(((totalAmountNum - balanceNum) / totalAmountNum) * 100)))
      : loan.status === 'PAID'
        ? 100
        : 0;
  const collectible = loan.status === 'ACTIVE' && balanceNum > 0;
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
      className={`grid min-w-[820px] cursor-pointer ${loanTableColumns} items-center gap-2.5 border-t border-border-soft px-4 py-3.5 text-sm text-text-secondary transition hover:bg-surface-subtle/80 focus-visible:bg-surface-subtle sm:px-5`}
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
      <span className="font-bold text-text-primary tabular-nums">#{loan.loanNumber}</span>

      <div>
        <span className="block font-semibold text-text-primary tabular-nums">
          {fmt(nextInstallmentAmount)}
        </span>
        <span className="text-[11px] text-text-muted">{frequency}</span>
      </div>

      <span className="text-xs font-medium text-text-secondary tabular-nums">
        {fmtDate(nextDueDate ?? loan.endDate ?? loan.startDate)}
      </span>

      <div className="min-w-0 pr-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-text-primary tabular-nums">
            {paidInstallments}/{loan.term} cuotas
          </span>
          <span className="font-medium text-text-muted tabular-nums">{progressPct}%</span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted-ui">
          <div
            className="h-full rounded-full bg-accent-lime"
            style={{ width: `${Math.max(progressPct, progressPct > 0 ? 4 : 0)}%` }}
          />
        </div>
      </div>

      <span className="font-medium text-text-secondary tabular-nums">{fmt(loan.principal)}</span>

      <span className="font-bold text-text-primary tabular-nums">{fmt(loan.balance)}</span>

      <span>
        <LoanStatusBadge status={statusLabel} />
      </span>

      <div className="flex items-center justify-end gap-1.5">
        {collectible ? (
          <Link
            href={`/prestamos/cobrar?loanId=${loan.id}`}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary-soft px-2.5 text-xs font-semibold text-primary transition hover:opacity-90"
          >
            Cobrar
          </Link>
        ) : null}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              aria-label={`Opciones del préstamo #${loan.loanNumber}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-soft bg-card text-text-muted transition hover:bg-surface-subtle hover:text-text-primary"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={4}
              className="z-50 min-w-44 overflow-hidden rounded-2xl border border-border-soft bg-card p-1.5 shadow-elevated"
            >
              <DropdownMenu.Item asChild>
                <Link
                  href={`/prestamos/${loan.id}`}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Abrir detalle
                </Link>
              </DropdownMenu.Item>
              <DropdownMenu.Item asChild>
                <Link
                  href={`/prestamos/cobrar?loanId=${loan.id}`}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  Registrar cobro
                </Link>
              </DropdownMenu.Item>
              <DropdownMenu.Item asChild>
                <Link
                  href={`/prestamos/${loan.id}/editar`}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary"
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
  );
}

function ClientLoansTab({
  clientId,
  loans,
  onDeleteLoan,
  onError,
}: {
  clientId: number;
  loans: LoanSummary[];
  onDeleteLoan: (loanId: string) => void;
  onError: (msg: string) => void;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft px-5 py-4">
        <div>
          <h3 className="text-sm font-bold text-text-primary">Préstamos del cliente</h3>
          <p className="mt-0.5 text-xs text-text-secondary">
            Haz clic en cualquier fila para abrir el calendario de cuotas y pagos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-surface-subtle px-3 py-1 text-xs font-semibold text-text-secondary tabular-nums">
            {loans.length} {loans.length === 1 ? 'préstamo' : 'préstamos'}
          </span>
          <Link
            href={`/prestamos/nuevo?cliente=${clientId}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-text-primary px-3 text-xs font-semibold text-text-inverse transition hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            Nuevo préstamo
          </Link>
        </div>
      </div>

      {loans.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-5 py-14 text-center">
          <Banknote className="h-8 w-8 text-text-muted" />
          <p className="mt-3 text-sm font-semibold text-text-primary">Sin préstamos registrados</p>
          <p className="mt-1 text-xs text-text-secondary">
            Crea el primer préstamo de este cliente para iniciar su historial.
          </p>
          <Link
            href={`/prestamos/nuevo?cliente=${clientId}`}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse"
          >
            <Plus className="h-3.5 w-3.5" />
            Crear préstamo
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div
            className={`grid min-w-[820px] ${loanTableColumns} gap-2.5 bg-surface-subtle px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted sm:px-5`}
          >
            <span>#</span>
            <span>Cuota</span>
            <span>Próx. pago</span>
            <span>Avance</span>
            <span>Capital</span>
            <span>Balance</span>
            <span>Estado</span>
            <span className="text-right">Acciones</span>
          </div>
          {loans.map((loan) => (
            <LoanTableRow
              key={loan.id}
              loan={loan}
              onDelete={onDeleteLoan}
              onError={onError}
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
      className="flex cursor-pointer items-center justify-between rounded-2xl border border-border-soft bg-surface-subtle/60 px-4 py-3.5 transition hover:border-border-strong-ui hover:bg-card"
      onClick={() => {
        if (doc.fileUrl) void openDocument();
      }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft">
          <FileText className="h-5 w-5 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          {editing ? (
            <div
              className="flex min-w-0 items-center gap-2"
              onClick={(event) => event.stopPropagation()}
            >
              <input
                aria-label="Nuevo nombre del documento"
                autoFocus
                className="h-9 min-w-0 flex-1 rounded-xl border border-primary bg-card px-3 text-sm font-semibold text-text-primary outline-none ring-2 ring-primary-soft"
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
                className="rounded-xl bg-text-primary p-2 text-text-inverse transition hover:opacity-90 disabled:opacity-50"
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
                className="rounded-xl border border-border-strong-ui p-2 text-text-muted transition hover:bg-surface-subtle"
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
            <p className="truncate text-sm font-semibold text-text-primary">{doc.name}</p>
          )}
          {renameError ? (
            <p className="mt-1 text-xs font-semibold text-state-danger">{renameError}</p>
          ) : null}
          {fileError ? (
            <p className="mt-1 text-xs font-semibold text-state-danger">{fileError}</p>
          ) : null}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-muted">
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
            {doc.fileSize ? <span className="tabular-nums">{(doc.fileSize / 1024).toFixed(1)} KB</span> : null}
            <span className="tabular-nums">{fmtDate(doc.createdAt)}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 text-text-muted">
        {!editing ? (
          <button
            aria-label={`Cambiar nombre de ${doc.name}`}
            className="rounded-lg p-1.5 transition hover:bg-surface-muted-ui hover:text-text-primary"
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
            className="rounded-lg p-1.5 transition hover:bg-surface-muted-ui hover:text-text-primary"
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
            className="rounded-lg p-1.5 transition hover:bg-surface-muted-ui hover:text-text-primary"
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
          className="rounded-lg p-1.5 transition hover:bg-state-danger-bg hover:text-state-danger"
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
  onUpload: (file: File, name: string) => Promise<void>;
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
    await onUpload(file, name || file.name);
    resetForm();
    onClose();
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
        color: { dark: '#111315', light: '#FFFFFF' },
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
        className="w-full max-w-md rounded-[20px] border border-border-soft bg-card p-6 shadow-modal"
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
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary"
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
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-text-primary text-text-inverse transition hover:opacity-90 disabled:opacity-50"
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
            className="h-10 w-full rounded-xl border border-border-strong-ui bg-card px-3.5 text-sm text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary focus:ring-2 focus:ring-primary-soft"
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre del documento"
            value={name}
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            className="h-10 rounded-xl border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
            disabled={uploading}
            onClick={closeModal}
            type="button"
          >
            Cancelar
          </button>
          <button
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-text-primary px-5 text-xs font-semibold text-text-inverse transition hover:opacity-90 disabled:opacity-50"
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

function ClientDocumentsTab({
  clientId,
  onError,
}: {
  clientId: number;
  onError: (msg: string) => void;
}) {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [showModal, setShowModal] = useState(false);

  const refreshDocuments = useCallback(() => {
    getDocuments(clientId).then(setDocuments).catch(() => undefined);
  }, [clientId]);

  useEffect(() => {
    refreshDocuments();
  }, [refreshDocuments]);

  useEffect(() => {
    if (!showModal) return;
    const interval = window.setInterval(refreshDocuments, 3000);
    return () => window.clearInterval(interval);
  }, [refreshDocuments, showModal]);

  async function handleUpload(file: File, name: string) {
    setUploading(true);
    try {
      const fd = new FormData();
      await appendDocumentUploadFiles(fd, file);
      fd.append('name', name);
      fd.append('clientId', String(clientId));
      await createDocument(fd);
      const docs = await getDocuments(clientId);
      setDocuments(docs);
    } catch {
      onError('Error al subir el archivo. Verifica que no exceda 10 MB.');
    } finally {
      setUploading(false);
    }
  }

  function handleDelete(id: string) {
    deleteDocument(id)
      .then(() => setDocuments((prev) => prev.filter((d) => d.id !== id)))
      .catch(() => onError('No se pudo eliminar el documento.'));
  }

  async function handleRename(id: string, name: string) {
    const updated = await renameDocument(id, name);
    setDocuments((current) =>
      current.map((document) =>
        document.id === id ? { ...document, name: updated.name } : document,
      ),
    );
  }

  return (
    <div className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-text-primary">Documentos del cliente</h3>
          <p className="text-xs text-text-secondary tabular-nums">
            {documents.length} documento(s) archivado(s)
          </p>
        </div>
        <button
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse transition hover:opacity-90"
          onClick={() => setShowModal(true)}
          type="button"
        >
          <Upload className="h-3.5 w-3.5" />
          Subir documento
        </button>
      </div>

      <UploadModal
        open={showModal}
        clientId={clientId}
        documentsCount={documents.length}
        onClose={() => setShowModal(false)}
        onUpload={handleUpload}
        uploading={uploading}
      />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {documents.length === 0 ? (
          <div className="rounded-2xl bg-surface-subtle py-12 text-center lg:col-span-2">
            <FileText className="mx-auto h-7 w-7 text-text-muted" />
            <p className="mt-2 text-sm font-semibold text-text-primary">Sin documentos adjuntos</p>
            <p className="mt-0.5 text-xs text-text-secondary">
              Sube la cédula, pagarés o fotos desde el celular con QR.
            </p>
          </div>
        ) : (
          documents.map((doc) => (
            <DocumentCard key={doc.id} doc={doc} onDelete={handleDelete} onRename={handleRename} />
          ))
        )}
      </div>
    </div>
  );
}

function historyTone(type: string) {
  const styles: Record<string, { className: string; icon: typeof CreditCard }> = {
    Pago: { className: 'bg-primary-soft text-primary', icon: CreditCard },
    Cliente: { className: 'bg-state-info-bg text-state-info', icon: UserRound },
    Préstamo: { className: 'bg-state-neutral-bg text-text-secondary', icon: TrendingUp },
    Nota: { className: 'bg-state-warning-bg text-state-warning', icon: StickyNote },
    Documento: { className: 'bg-primary-soft text-primary', icon: NotebookPen },
  };
  return styles[type] ?? styles.Nota;
}

function TimelineItem({ event }: { event: HistoryEvent }) {
  const style = historyTone(event.type);
  const Icon = style.icon;

  return (
    <div className="relative grid grid-cols-[28px_1fr] gap-4">
      <div className="relative flex justify-center pt-1">
        <span
          className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full ${style.className}`}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>

      <div className="rounded-2xl border border-border-soft bg-surface-subtle/60 px-4 py-3 transition hover:border-border-strong-ui hover:bg-card">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${style.className}`}>
                {event.type}
              </span>
              {event.amount && (
                <span className="text-xs font-bold text-primary tabular-nums">{event.amount}</span>
              )}
            </div>
            <h3 className="text-sm font-semibold text-text-primary">{event.title}</h3>
            {event.detail ? (
              <p className="mt-0.5 text-xs text-text-secondary">{event.detail}</p>
            ) : null}
            <p className="mt-1 text-[11px] text-text-muted">{event.author}</p>
          </div>
          <time className="shrink-0 text-xs text-text-muted tabular-nums">{event.date}</time>
        </div>
      </div>
    </div>
  );
}

function ClientHistoryTab({ events, loading }: { events: HistoryEvent[]; loading: boolean }) {
  return (
    <div className="p-5">
      <div className="relative">
        <div className="absolute bottom-0 left-[13px] top-0 w-px bg-border-soft" />
        <div className="space-y-4">
          {loading ? (
            <div className="space-y-3 pl-10">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-16 animate-pulse rounded-2xl bg-surface-muted-ui" />
              ))}
            </div>
          ) : events.length === 0 ? (
            <p className="py-12 text-center text-sm text-text-secondary">
              Sin actividad registrada para este cliente.
            </p>
          ) : (
            events.map((event, index) => (
              <TimelineItem event={event} key={`${event.type}-${event.date}-${index}`} />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function NoteIcon() {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-state-warning-bg text-state-warning">
      <FileText className="h-4 w-4" />
    </span>
  );
}

function NoteActions({ onCancel, onSave }: { onCancel: () => void; onSave: () => void }) {
  return (
    <div className="flex flex-col justify-end gap-2 sm:flex-row">
      <button
        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border-strong-ui bg-card px-3.5 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
        onClick={onCancel}
        type="button"
      >
        <X className="h-3.5 w-3.5" />
        Cancelar
      </button>
      <button
        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse transition hover:opacity-90"
        onClick={onSave}
        type="button"
      >
        <Check className="h-3.5 w-3.5" />
        Guardar
      </button>
    </div>
  );
}

function EditableNoteCard({
  note,
  value,
  onChange,
  onCancel,
  onSave,
}: {
  note?: ClientNote;
  value: string;
  onChange: (value: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <div className="rounded-2xl border border-primary bg-card p-4">
      <div className="grid grid-cols-[36px_1fr] gap-3.5">
        <NoteIcon />
        <div>
          <textarea
            autoFocus
            className="h-20 w-full resize-none rounded-xl border border-border-strong-ui bg-surface-subtle px-3.5 py-2.5 text-sm font-medium leading-relaxed text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary focus:bg-card"
            onChange={(event) => onChange(event.target.value)}
            placeholder="Escribe una nota importante sobre este cliente..."
            value={value}
          />
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-text-muted">{note ? `${note.author} · ${note.date}` : ''}</p>
            <NoteActions onCancel={onCancel} onSave={onSave} />
          </div>
        </div>
      </div>
    </div>
  );
}

function NoteCard({
  note,
  onEdit,
  onDelete,
}: {
  note: ClientNote;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-border-soft bg-surface-subtle/60 px-4 py-3.5 transition hover:border-border-strong-ui hover:bg-card">
      <div className="flex min-w-0 items-center gap-3.5">
        <NoteIcon />
        <div className="min-w-0">
          <p className="text-sm font-medium leading-relaxed text-text-primary">{note.text}</p>
          <p className="mt-1 text-xs text-text-muted">
            {note.author} · {note.date}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1 text-text-muted">
        <button
          aria-label="Editar nota"
          className="rounded-lg p-1.5 transition hover:bg-surface-muted-ui hover:text-text-primary"
          onClick={onEdit}
          type="button"
        >
          <Pencil className="h-4 w-4" />
        </button>
        <button
          aria-label="Eliminar nota"
          className="rounded-lg p-1.5 transition hover:bg-state-danger-bg hover:text-state-danger"
          onClick={onDelete}
          type="button"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function ClientAccountStatementTab({ loans }: { loans: LoanSummary[] }) {
  const totalPrincipal = loans.reduce((s, l) => s + Number(l.principal), 0);
  const totalBalance = loans.reduce((s, l) => s + Number(l.balance), 0);
  const activeLoans = loans.filter((l) => l.status === 'ACTIVE');
  const paidLoans = loans.filter((l) => l.status === 'PAID');
  const overdueLoans = activeLoans.filter((l) => l.schedule?.some((p) => p.status === 'OVERDUE'));

  const summary = [
    { label: 'Préstamos activos', value: String(activeLoans.length), color: 'text-primary' },
    { label: 'Préstamos pagados', value: String(paidLoans.length), color: 'text-text-primary' },
    { label: 'Capital prestado', value: fmt(totalPrincipal), color: 'text-text-primary' },
    { label: 'Balance pendiente', value: fmt(totalBalance), color: 'text-state-danger' },
    { label: 'Con cuotas vencidas', value: String(overdueLoans.length), color: 'text-state-danger' },
  ];

  return (
    <div className="space-y-5 p-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {summary.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-border-soft bg-surface-subtle/70 p-4"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
              {s.label}
            </p>
            <p className={`mt-1.5 text-lg font-bold tabular-nums ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {loans.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-border-soft">
          <div className="overflow-x-auto">
            <div className="grid min-w-[720px] grid-cols-[100px_1fr_1fr_110px_110px_100px] gap-4 bg-surface-subtle px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
              <span># Préstamo</span>
              <span>Capital</span>
              <span>Balance</span>
              <span>Cuotas</span>
              <span>Frecuencia</span>
              <span>Estado</span>
            </div>
            {loans.map((loan) => (
              <Link
                key={loan.id}
                href={`/prestamos/${loan.id}`}
                className="grid min-w-[720px] grid-cols-[100px_1fr_1fr_110px_110px_100px] gap-4 border-t border-border-soft px-5 py-3 text-sm transition hover:bg-surface-subtle"
              >
                <span className="font-bold text-text-primary tabular-nums">#{loan.loanNumber}</span>
                <span className="text-text-secondary tabular-nums">{fmt(loan.principal)}</span>
                <span className="font-semibold text-text-primary tabular-nums">
                  {fmt(loan.balance)}
                </span>
                <span className="text-text-secondary tabular-nums">{loan.term} cuotas</span>
                <span className="text-text-secondary">
                  {loan.paymentFreq === 'WEEKLY'
                    ? 'Semanal'
                    : loan.paymentFreq === 'BIWEEKLY'
                      ? 'Quincenal'
                      : 'Mensual'}
                </span>
                <span
                  className={`font-semibold ${
                    loan.status === 'ACTIVE'
                      ? 'text-primary'
                      : loan.status === 'PAID'
                        ? 'text-state-info'
                        : 'text-text-muted'
                  }`}
                >
                  {loan.status === 'ACTIVE'
                    ? 'Activo'
                    : loan.status === 'PAID'
                      ? 'Pagado'
                      : 'Inactivo'}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ClientNotesTab({
  clientId,
  clientNotes,
  onNotesChange,
}: {
  clientId: number;
  clientNotes?: string | null;
  onNotesChange: (notes: string) => void;
}) {
  const { user } = useAuth();
  const parsed = useMemo(() => parseClientNotes(clientNotes), [clientNotes]);
  const [notes, setNotes] = useState<ClientNote[]>(parsed);
  const [isCreating, setIsCreating] = useState(false);
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setNotes(parsed);
    });
    return () => {
      cancelled = true;
    };
  }, [parsed]);

  const persistNotes = useCallback(
    async (updated: ClientNote[]) => {
      setNotes(updated);
      const serialized = JSON.stringify(updated);
      onNotesChange(serialized);
      try {
        await updateClient(clientId, { notes: serialized });
      } catch {}
    },
    [clientId, onNotesChange],
  );

  const startCreate = () => {
    setEditingId(null);
    setEditingText('');
    setDraft('');
    setIsCreating(true);
  };

  const saveNewNote = () => {
    const text = draft.trim();
    if (!text) return;
    const now = new Date();
    const author = user?.name ?? 'Sistema';
    const date = now.toLocaleDateString('es-DO', { dateStyle: 'long' });
    const nextId = notes.length > 0 ? Math.max(...notes.map((n) => n.id)) + 1 : 1;
    persistNotes([...notes, { id: nextId, text, author, date }]);
    setDraft('');
    setIsCreating(false);
  };

  const startEdit = (note: ClientNote) => {
    setIsCreating(false);
    setDraft('');
    setEditingId(note.id);
    setEditingText(note.text);
  };

  const saveEdit = () => {
    const text = editingText.trim();
    if (!editingId || !text) return;
    persistNotes(notes.map((note) => (note.id === editingId ? { ...note, text } : note)));
    setEditingId(null);
    setEditingText('');
  };

  const deleteNote = (id: number) => {
    persistNotes(notes.filter((item) => item.id !== id));
  };

  return (
    <div className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-text-primary">Notas internas</h3>
          <p className="text-xs text-text-secondary tabular-nums">{notes.length} nota(s)</p>
        </div>
        <button
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse transition hover:opacity-90"
          onClick={startCreate}
          type="button"
        >
          <Plus className="h-3.5 w-3.5" />
          Nueva nota
        </button>
      </div>

      <div className="space-y-3">
        {notes.map((note) =>
          editingId === note.id ? (
            <EditableNoteCard
              key={note.id}
              note={note}
              onCancel={() => {
                setEditingId(null);
                setEditingText('');
              }}
              onChange={setEditingText}
              onSave={saveEdit}
              value={editingText}
            />
          ) : (
            <NoteCard
              key={note.id}
              note={note}
              onDelete={() => deleteNote(note.id)}
              onEdit={() => startEdit(note)}
            />
          ),
        )}

        {isCreating && (
          <EditableNoteCard
            onCancel={() => {
              setIsCreating(false);
              setDraft('');
            }}
            onChange={setDraft}
            onSave={saveNewNote}
            value={draft}
          />
        )}

        {!isCreating && notes.length === 0 ? (
          <div className="rounded-2xl bg-surface-subtle py-12 text-center">
            <StickyNote className="mx-auto h-7 w-7 text-text-muted" />
            <p className="mt-2 text-sm font-semibold text-text-primary">Sin notas registradas</p>
            <p className="mt-0.5 text-xs text-text-secondary">
              Agrega observaciones de seguimiento o referencias del cliente.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ClientInfoGrid({ clientData }: { clientData: ClientDetail }) {
  const cards = buildInfoCards(clientData);

  return (
    <div className="p-5 sm:p-6">
      <h3 className="mb-4 text-sm font-bold text-text-primary">Información personal</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-border-soft bg-surface-subtle/60 px-4 py-3"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
              {card.label}
            </p>
            <p className="mt-1 text-sm font-semibold text-text-primary">{card.value}</p>
          </div>
        ))}
      </div>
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
  const [auditEvents, setAuditEvents] = useState<HistoryEvent[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [actionError, setActionError] = useState('');
  const deletingClientRef = useRef(false);

  const loadHistory = useCallback(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setHistoryLoading(true);
    });
    api
      .get<ApiResponse<ClientHistoryEntryRaw[]>>(`/audit/client/${clientId}/history`)
      .then((audit) => {
        if (!cancelled) {
          setAuditEvents(
            (audit.data.data ?? []).map((entry) => ({
              type: entry.type,
              title: entry.title,
              detail: entry.detail,
              author: entry.author,
              date: fmtDate(entry.createdAt),
              amount: entry.amount != null ? fmt(entry.amount) : undefined,
            })),
          );
          setHistoryLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAuditEvents([]);
          setHistoryLoaded(true);
        }
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  useEffect(() => {
    let cancelled = false;
    const cached = readClientCache<ClientDetail>(`client:${clientId}`);
    queueMicrotask(() => {
      if (!cancelled) {
        setAuditEvents([]);
        setHistoryLoaded(false);
        setHistoryLoading(false);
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
  }, [clientId]);

  useEffect(() => {
    if (activeTab !== 'Historial' || historyLoaded) return;
    return loadHistory();
  }, [activeTab, historyLoaded, loadHistory]);

  if (loading) {
    return (
      <div className="min-h-screen w-full space-y-4 bg-page px-4 pb-10 pt-2 sm:px-6">
        <div className="h-5 w-36 animate-pulse rounded-lg bg-surface-muted-ui" />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="h-56 animate-pulse rounded-[20px] bg-card xl:col-span-8" />
          <div className="h-56 animate-pulse rounded-[20px] bg-card xl:col-span-4" />
        </div>
        <div className="h-72 animate-pulse rounded-[20px] bg-card" />
      </div>
    );
  }

  if (!clientData) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center bg-page px-4 text-center font-sans">
        <UserRound className="h-10 w-10 text-text-muted" />
        <p className="mt-3 text-base font-bold text-text-primary">Cliente no encontrado</p>
        <p className="mt-1 text-xs text-text-secondary">
          Es posible que el registro haya sido eliminado o no tengas permisos para verlo.
        </p>
        <Link
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse"
          href="/clientes"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a clientes
        </Link>
      </div>
    );
  }

  const fullName = `${clientData.firstName} ${clientData.lastName}`.trim();
  const collectibleLoans = clientData.loans.filter((loan) => loan.status === 'ACTIVE');
  const activeLoans = collectibleLoans.length;
  const { totalLoaned, totalPaid, totalBalance } = getClientLoanStats(clientData.loans);
  const totalContract = totalPaid + totalBalance;
  const recoveryPct =
    totalContract > 0 ? Math.max(0, Math.min(100, Math.round((totalPaid / totalContract) * 100))) : 0;
  const notesCount = countClientNotes(clientData.notes);
  const firstActiveLoan = collectibleLoans[0];
  const waPhone = formatWaPhone(clientData.phone);

  const handleDeleteLoan = (loanId: string) => {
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
    <div className="min-h-screen w-full space-y-4 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary transition hover:text-text-primary"
          href="/clientes"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a clientes
        </Link>
        <span className="text-xs text-text-muted tabular-nums">
          Cliente #{clientData.id} · Registrado {fmtDate(clientData.createdAt)}
        </span>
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

      {/* Top Bento 8+4 Client Cockpit */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left 8 cols: Client Identity + Repayment Progress + 3 Stacked KPIs */}
        <section className="rounded-[20px] border border-border-soft bg-card p-5 shadow-card sm:p-6 xl:col-span-8">
          <div className="flex h-full flex-col gap-5 lg:flex-row lg:items-stretch">
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-5">
              {/* Profile Identity */}
              <div className="flex items-start gap-4">
                {clientData.photo ? (
                  <div
                    aria-label={fullName}
                    className="h-16 w-16 shrink-0 rounded-2xl bg-cover bg-center ring-1 ring-border-soft"
                    role="img"
                    style={{ backgroundImage: `url(${clientData.photo})` }}
                  />
                ) : (
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-lg font-bold text-primary">
                    {getInitials(clientData.firstName, clientData.lastName)}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="truncate text-[22px] font-bold tracking-[-0.02em] text-text-primary sm:text-[26px]">
                      {fullName}
                    </h1>
                    <StatusBadge active={clientData.active} />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-text-secondary">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <CreditCard className="h-3.5 w-3.5 text-text-muted" />
                      {clientData.identification || 'Sin cédula'}
                    </span>
                    {clientData.phone ? (
                      <a
                        href={`tel:${clientData.phone}`}
                        className="inline-flex items-center gap-1.5 font-medium text-text-primary hover:text-primary tabular-nums"
                      >
                        <Phone className="h-3.5 w-3.5 text-text-muted" />
                        {clientData.phone}
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-text-muted">
                        <Phone className="h-3.5 w-3.5" />
                        Sin teléfono
                      </span>
                    )}
                    {clientData.email ? (
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Mail className="h-3.5 w-3.5 text-text-muted" />
                        {clientData.email}
                      </span>
                    ) : null}
                    {clientData.address ? (
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <MapPin className="h-3.5 w-3.5 text-text-muted" />
                        {clientData.address}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Repayment Progress Bar */}
              <div className="rounded-2xl bg-surface-subtle p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-text-secondary">
                    Avance de recuperación del cliente
                  </span>
                  <span className="text-sm font-bold text-primary tabular-nums">{recoveryPct}%</span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-surface-muted-ui">
                  <div
                    className="h-full rounded-full bg-accent-lime transition-all"
                    style={{ width: `${Math.max(recoveryPct, recoveryPct > 0 ? 3 : 0)}%` }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted tabular-nums">
                  <span>
                    Pagado: <strong className="text-text-primary">{fmt(totalPaid)}</strong>
                  </span>
                  <span>
                    Pendiente: <strong className="text-text-primary">{fmt(totalBalance)}</strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Right 3 Stacked Micro-KPIs */}
            <div className="grid grid-cols-3 gap-4 border-t border-border-soft pt-4 lg:w-[215px] lg:shrink-0 lg:grid-cols-1 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <div className="flex flex-col justify-center">
                <span className="text-xs font-medium text-text-secondary">Préstamos activos</span>
                <p className="mt-1 text-[22px] font-bold tracking-[-0.02em] text-text-primary tabular-nums">
                  {activeLoans}
                </p>
                <span className="text-[11px] text-text-muted tabular-nums">
                  de {clientData.loans.length} registrados
                </span>
              </div>

              <div className="flex flex-col justify-center border-border-soft/70 lg:border-t lg:pt-3">
                <span className="text-xs font-medium text-text-secondary">Total prestado</span>
                <p className="mt-1 truncate text-[20px] font-bold tracking-[-0.02em] text-text-primary tabular-nums">
                  {fmt(totalLoaned)}
                </p>
                <span className="text-[11px] text-text-muted">capital desembolsado</span>
              </div>

              <div className="flex flex-col justify-center border-border-soft/70 lg:border-t lg:pt-3">
                <span className="text-xs font-medium text-text-secondary">Total pagado</span>
                <p className="mt-1 truncate text-[20px] font-bold tracking-[-0.02em] text-primary tabular-nums">
                  {fmt(totalPaid)}
                </p>
                <span className="text-[11px] text-text-muted">abonos acumulados</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right 4 cols: Lime Balance Card + Quick Squircle Actions */}
        <section className="flex flex-col justify-between gap-3 rounded-[20px] border border-border-soft bg-card p-4 shadow-card sm:p-5 xl:col-span-4">
          <div className="iwm-cash-card-gradient rounded-2xl p-4 text-white">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/80">
                  Saldo pendiente total
                </p>
                <p className="mt-1.5 text-[28px] font-bold leading-none tracking-[-0.03em] tabular-nums">
                  {fmt(totalBalance)}
                </p>
              </div>
              {waPhone ? (
                <a
                  href={`https://wa.me/${waPhone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Enviar WhatsApp al cliente"
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/20 text-white transition hover:bg-white/30"
                >
                  <MessageCircle className="h-4 w-4" />
                </a>
              ) : null}
            </div>

            <div className="mt-4 flex items-center gap-2">
              {firstActiveLoan ? (
                <Link
                  href={`/prestamos/cobrar?loanId=${firstActiveLoan.id}`}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#111315] px-3 text-xs font-semibold text-white transition hover:bg-[#23272D]"
                >
                  <Banknote className="h-3.5 w-3.5" />
                  Cobrar préstamo
                </Link>
              ) : (
                <Link
                  href={`/prestamos/nuevo?cliente=${clientId}`}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#111315] px-3 text-xs font-semibold text-white transition hover:bg-[#23272D]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nuevo préstamo
                </Link>
              )}

              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    aria-label="Más acciones"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white transition hover:bg-white/30"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    align="end"
                    sideOffset={6}
                    className="z-50 min-w-48 overflow-hidden rounded-2xl border border-border-soft bg-card p-1.5 shadow-elevated"
                  >
                    <DropdownMenu.Item asChild>
                      <Link
                        href={`/clientes/${clientId}/editar`}
                        className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Editar cliente
                      </Link>
                    </DropdownMenu.Item>
                    <DropdownMenu.Item
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary"
                      onSelect={() => setContactOpen(true)}
                    >
                      <PhoneCall className="h-3.5 w-3.5" />
                      Contactar cliente
                    </DropdownMenu.Item>
                    {firstActiveLoan && (
                      <DropdownMenu.Item asChild>
                        <Link
                          href={`/prestamos/${firstActiveLoan.id}/editar`}
                          className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          Editar préstamo
                        </Link>
                      </DropdownMenu.Item>
                    )}
                    <DropdownMenu.Item asChild>
                      <Link
                        href={`/prestamos/nuevo?cliente=${clientId}`}
                        className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none hover:bg-surface-subtle hover:text-text-primary"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Nuevo préstamo
                      </Link>
                    </DropdownMenu.Item>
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

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setContactOpen(true)}
              className="flex min-h-14 flex-col items-center justify-center gap-1.5 rounded-xl border border-border-soft bg-surface-subtle px-2 py-2.5 text-xs font-semibold text-text-primary transition hover:bg-surface-muted-ui"
            >
              <PhoneCall className="h-4 w-4 text-primary" />
              Contactar
            </button>
            <Link
              href={`/prestamos/nuevo?cliente=${clientId}`}
              className="flex min-h-14 flex-col items-center justify-center gap-1.5 rounded-xl border border-border-soft bg-surface-subtle px-2 py-2.5 text-xs font-semibold text-text-primary transition hover:bg-surface-muted-ui"
            >
              <Plus className="h-4 w-4 text-text-primary" />
              Prestar
            </Link>
            <Link
              href={`/clientes/${clientId}/editar`}
              className="flex min-h-14 flex-col items-center justify-center gap-1.5 rounded-xl border border-border-soft bg-surface-subtle px-2 py-2.5 text-xs font-semibold text-text-primary transition hover:bg-surface-muted-ui"
            >
              <Pencil className="h-4 w-4 text-text-secondary" />
              Editar
            </Link>
          </div>
        </section>
      </div>

      {/* Unified Full-Width Tabbed Workspace */}
      <section className="overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card">
        <div
          role="tablist"
          aria-label="Secciones del cliente"
          className="scrollbar-none flex w-full items-center gap-1 overflow-x-auto border-b border-border-soft bg-surface-subtle/60 p-2"
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.label;
            return (
              <button
                key={t.label}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(t.label)}
                className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-xl px-3.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-text-primary text-text-inverse shadow-card'
                    : 'text-text-secondary hover:bg-card hover:text-text-primary'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
                {t.label === 'Préstamos' && clientData.loans.length > 0 ? (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-text-inverse' : 'bg-surface-muted-ui text-text-secondary'
                    }`}
                  >
                    {clientData.loans.length}
                  </span>
                ) : null}
                {t.label === 'Notas' && notesCount > 0 ? (
                  <span
                    aria-label={`${notesCount} notas`}
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-text-inverse' : 'bg-state-warning-bg text-state-warning'
                    }`}
                  >
                    {notesCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {activeTab === 'Préstamos' ? (
          <ClientLoansTab
            clientId={clientData.id}
            loans={clientData.loans}
            onDeleteLoan={handleDeleteLoan}
            onError={setActionError}
          />
        ) : activeTab === 'Documentos' ? (
          <ClientDocumentsTab clientId={clientData.id} onError={setActionError} />
        ) : activeTab === 'Historial' ? (
          <ClientHistoryTab events={auditEvents} loading={historyLoading} />
        ) : activeTab === 'Estado de Cuenta' ? (
          <ClientAccountStatementTab loans={clientData.loans} />
        ) : activeTab === 'Notas' ? (
          <ClientNotesTab
            clientId={clientData.id}
            clientNotes={clientData.notes}
            onNotesChange={(notes) => {
              invalidateCachePrefix('client:');
              setClientData((current) => (current ? { ...current, notes } : current));
            }}
          />
        ) : activeTab === 'Información' ? (
          <ClientInfoGrid clientData={clientData} />
        ) : null}
      </section>

      {contactOpen ? (
        <InteractionModal
          altPhone={clientData.altPhone}
          clientId={clientData.id}
          clientName={fullName}
          phone={clientData.phone}
          onClose={() => setContactOpen(false)}
          onSaved={() => {
            setHistoryLoaded(false);
          }}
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
