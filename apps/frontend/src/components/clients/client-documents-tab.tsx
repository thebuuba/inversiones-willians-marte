'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import * as Dialog from '@radix-ui/react-dialog';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import {
  closeDocumentCaptureSession,
  createDocument,
  createDocumentCaptureSession,
  deleteDocument,
  downloadDocument,
  getDocuments,
  renameDocument,
  viewDocument,
} from '@/lib/api/documents';
import {
  appendDocumentUploadFiles,
  flattenDocumentImage,
} from '@/lib/document-image-processing';
import { buildMobileCaptureUrl } from '@/lib/mobile-capture-url';
import { useClientCache } from '@/lib/use-client-cache';
import { usePermissions } from '@/lib/use-permissions';
import { useEscapeKey } from '@/lib/use-keyboard-shortcuts';
import { formatFileSizeCompact } from './client-detail.helpers';
import { fmtDate, LoadError } from './client-history-notes';
import type { DocumentItem } from '@inversiones/shared';
import {
  Check,
  CircleAlert,
  CircleCheck,
  CloudUpload,
  Download,
  Eye,
  FileText,
  Loader2,
  Pencil,
  QrCode,
  Trash2,
  X,
} from 'lucide-react';

function releaseBlobUrl(url: string) {
  if (url.startsWith('blob:')) URL.revokeObjectURL(url);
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

const visibleProcessingStatuses = new Set(['needs_review', 'failed', 'pending']);

function getDocumentBadgeClass(typeKey: string): string {
  const normalized = typeKey.toLowerCase();
  if (normalized === 'cedula' || normalized === 'identification' || normalized === 'identificacion') {
    return 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300';
  }
  if (normalized === 'recibo' || normalized === 'ingresos') {
    return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300';
  }
  if (normalized === 'acto_notarial' || normalized === 'contrato') {
    return 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300';
  }
  return 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300';
}

function DocumentRow({
  doc,
  onDelete,
  onRename,
  canUpload,
  canDelete,
}: {
  doc: DocumentItem;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => Promise<void>;
  canUpload: boolean;
  canDelete: boolean;
}) {
  const typeKey = doc.documentType ?? doc.category ?? 'otro';
  const badgeClass = getDocumentBadgeClass(typeKey);
  const status =
    doc.processingStatus && visibleProcessingStatuses.has(doc.processingStatus)
      ? processingStatusLabels[doc.processingStatus]
      : null;
  const StatusIcon = status?.icon;
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(doc.name);
  const [savingName, setSavingName] = useState(false);
  const [renameError, setRenameError] = useState('');
  const [fileError, setFileError] = useState('');

  async function openDocument() {
    setFileError('');
    try {
      await viewDocument(doc.id, true);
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

  const metaText = [documentTypeLabels[typeKey] ?? typeKey, formatFileSizeCompact(doc.fileSize)]
    .filter(Boolean)
    .join(' · ');

  return (
    <li
      className="group flex cursor-pointer items-center gap-3 rounded-2xl p-3 transition-colors hover:bg-surface-subtle"
      onClick={() => {
        if (doc.fileUrl && !editing) void openDocument();
      }}
    >
      <div
        className={`flex size-11 shrink-0 items-center justify-center rounded-full ${badgeClass}`}
        aria-hidden="true"
      >
        <FileText className="size-5" />
      </div>

      <div className="min-w-0 flex-1">
        {editing ? (
          <div
            className="flex min-w-0 items-center gap-1.5"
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
              className="grid size-9 shrink-0 place-items-center rounded-full bg-action-primary text-action-foreground transition hover:bg-action-primary-hover disabled:opacity-50"
              disabled={savingName || !draftName.trim()}
              onClick={() => void saveName()}
              type="button"
            >
              {savingName ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Check className="size-4" />
              )}
            </button>
            <button
              aria-label="Cancelar cambio de nombre"
              className="grid size-9 shrink-0 place-items-center rounded-full border border-border-strong-ui text-text-muted transition hover:bg-surface-muted-ui"
              disabled={savingName}
              onClick={() => {
                setDraftName(doc.name);
                setEditing(false);
                setRenameError('');
              }}
              type="button"
            >
              <X className="size-4" />
            </button>
          </div>
        ) : (
          <span title={doc.name} className="block truncate text-sm font-bold text-text-primary">
            {doc.name}
          </span>
        )}

        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-text-muted tabular-nums">
          <span>{metaText}</span>
          {status && StatusIcon ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.className}`}
            >
              <StatusIcon className="size-3" />
              {status.label}
            </span>
          ) : null}
        </div>

        {renameError ? (
          <p className="mt-1 text-xs font-semibold text-state-danger">{renameError}</p>
        ) : null}
        {fileError ? (
          <p className="mt-1 text-xs font-semibold text-state-danger">{fileError}</p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <span className="hidden text-xs font-medium text-text-muted tabular-nums sm:inline">
          {fmtDate(doc.createdAt)}
        </span>
        <div className="flex items-center gap-0.5 text-text-muted">
          {canUpload && !editing ? (
            <button
              aria-label={`Cambiar nombre de ${doc.name}`}
              className="inline-flex size-8 items-center justify-center rounded-full transition hover:bg-surface-muted-ui hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              onClick={(event) => {
                event.stopPropagation();
                setDraftName(doc.name);
                setEditing(true);
                setRenameError('');
              }}
              title="Cambiar nombre"
              type="button"
            >
              <Pencil className="size-4" />
            </button>
          ) : null}
          {doc.fileUrl ? (
            <button
              aria-label={`Ver ${doc.name}`}
              className="inline-flex size-8 items-center justify-center rounded-full transition hover:bg-surface-muted-ui hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              onClick={(event) => {
                event.stopPropagation();
                void openDocument();
              }}
              title="Ver documento"
              type="button"
            >
              <Eye className="size-4" />
            </button>
          ) : null}
          {doc.fileUrl ? (
            <button
              aria-label={`Descargar ${doc.name}`}
              className="inline-flex size-8 items-center justify-center rounded-full transition hover:bg-surface-muted-ui hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              onClick={(event) => {
                event.stopPropagation();
                void saveDocument();
              }}
              title="Descargar documento"
              type="button"
            >
              <Download className="size-4" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              aria-label={`Eliminar ${doc.name}`}
              className="inline-flex size-8 items-center justify-center rounded-full transition hover:bg-state-danger-bg hover:text-state-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              onClick={(event) => {
                event.stopPropagation();
                onDelete(doc.id);
              }}
              title="Eliminar documento"
              type="button"
            >
              <Trash2 className="size-4" />
            </button>
          ) : null}
        </div>
      </div>
    </li>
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
  onUpload: (
    file: File,
    name: string,
    options?: { preProcessedFile?: File; skipProcessing?: boolean },
  ) => Promise<boolean>;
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
  const [originalPreviewUrl, setOriginalPreviewUrl] = useState('');
  const [flatPreview, setFlatPreview] = useState<{
    processedFile?: File;
    previewUrl?: string;
    flattened: boolean;
  } | null>(null);
  const [flattening, setFlattening] = useState(false);
  const [flattenError, setFlattenError] = useState('');
  const [useFlattened, setUseFlattened] = useState(true);
  const originalPreviewUrlRef = useRef('');
  const flatPreviewUrlRef = useRef('');
  const flattenRequestRef = useRef(0);
  const captureReceived =
    open &&
    Boolean(qrDataUrl) &&
    captureInitialCount != null &&
    documentsCount > captureInitialCount;

  const resetForm = useCallback(() => {
    flattenRequestRef.current += 1;
    releaseBlobUrl(originalPreviewUrlRef.current);
    releaseBlobUrl(flatPreviewUrlRef.current);
    originalPreviewUrlRef.current = '';
    flatPreviewUrlRef.current = '';
    setFile(null);
    setName('');
    setCaptureUrl('');
    setQrDataUrl('');
    setCaptureToken('');
    setCaptureLimitLabel('');
    setCaptureError('');
    setCaptureInitialCount(null);
    setOriginalPreviewUrl('');
    setFlatPreview(null);
    setFlattening(false);
    setFlattenError('');
    setUseFlattened(true);
  }, []);

  const closeModal = useCallback(() => {
    if (uploading) return;
    if (captureToken) {
      closeDocumentCaptureSession(captureToken).catch((error) => {
        console.error('Error al cerrar sesion de captura movil:', error);
      });
    }
    resetForm();
    onClose();
  }, [captureToken, onClose, resetForm, uploading]);

  useEscapeKey(closeModal, open && !uploading);

  useEffect(() => {
    return () => {
      flattenRequestRef.current += 1;
      releaseBlobUrl(originalPreviewUrlRef.current);
      releaseBlobUrl(flatPreviewUrlRef.current);
      originalPreviewUrlRef.current = '';
      flatPreviewUrlRef.current = '';
    };
  }, []);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    flattenRequestRef.current += 1;
    const requestId = flattenRequestRef.current;
    releaseBlobUrl(originalPreviewUrlRef.current);
    releaseBlobUrl(flatPreviewUrlRef.current);
    originalPreviewUrlRef.current = '';
    flatPreviewUrlRef.current = '';
    setFlattenError('');
    setFlattening(false);
    setFlatPreview(null);
    setOriginalPreviewUrl('');
    setUseFlattened(true);
    setCaptureError('');
    setFile(f);
    setName(f.name.replace(/\.[^/.]+$/, ''));
    if (!f.type.startsWith('image/')) return;
    const originalUrl = URL.createObjectURL(f);
    originalPreviewUrlRef.current = originalUrl;
    setOriginalPreviewUrl(originalUrl);
    setFlattening(true);
    try {
      const result = await flattenDocumentImage(f);
      if (flattenRequestRef.current !== requestId) {
        releaseBlobUrl(result.previewUrl ?? '');
        return;
      }
      let flatUrl = result.previewUrl ?? '';
      if (!flatUrl && result.processedFile) flatUrl = URL.createObjectURL(result.processedFile);
      if (flatUrl && flatUrl !== originalUrl) flatPreviewUrlRef.current = flatUrl;
      setFlatPreview({
        processedFile: result.processedFile,
        previewUrl: flatUrl || undefined,
        flattened: result.flattened,
      });
      setUseFlattened(true);
    } catch {
      if (flattenRequestRef.current === requestId) {
        setFlattenError(
          'No se pudo calcular el recorte automático. Se usará la imagen original.',
        );
        setFlatPreview(null);
      }
    } finally {
      if (flattenRequestRef.current === requestId) setFlattening(false);
    }
  }

  async function handleSubmit() {
    if (!file) return;
    const preProcessedFile = flatPreview?.processedFile;
    if (
      await onUpload(file, name || file.name, {
        preProcessedFile,
        skipProcessing: !useFlattened,
      })
    ) {
      closeModal();
    } else {
      setCaptureError(
        'No se pudo subir el archivo. Verifica que no exceda 10 MB e inténtalo de nuevo.',
      );
    }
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
      const session = await createDocumentCaptureSession({ clientId });
      const nextCaptureUrl = await buildMobileCaptureUrl(
        `/captura-documento/${encodeURIComponent(session.token)}`,
      );
      const QRCode = (await import('qrcode')).default;
      const nextQrDataUrl = await QRCode.toDataURL(nextCaptureUrl, {
        margin: 1,
        width: 240,
        color: {
          dark: getComputedStyle(document.documentElement).getPropertyValue('--brand-600').trim(),
        },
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
      onClick={closeModal}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="client-upload-doc-title"
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[20px] border border-border-soft bg-card p-6 shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 id="client-upload-doc-title" className="text-lg font-bold text-text-primary">Subir documento</h3>
            <p className="mt-0.5 text-xs text-text-secondary">
              Selecciona un archivo o captura desde tu teléfono con QR. Las imágenes se recortan
              y aplanan automáticamente.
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
                Genera un QR para tomar la foto desde el celular. El sistema recorta y aplana la
                imagen automáticamente.
              </p>
            </div>
            <button
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-action-primary text-action-foreground transition hover:bg-action-primary-hover disabled:opacity-50"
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
              <p className="mt-1 break-all text-xs text-text-muted">{captureUrl}</p>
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
          {file && file.type.startsWith('image/') && originalPreviewUrl ? (
            <div className="mt-3 rounded-2xl border border-border-soft bg-surface-subtle p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-text-secondary">Vista previa</span>
                <div
                  role="group"
                  aria-label="Vista previa del documento"
                  className="inline-flex rounded-full bg-card p-0.5 text-[11px] font-semibold shadow-soft"
                >
                  <button
                    type="button"
                    aria-pressed={useFlattened}
                    className={`rounded-full px-2.5 py-1 transition ${
                      useFlattened
                        ? 'bg-action-primary text-action-foreground'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                    disabled={flattening}
                    onClick={() => setUseFlattened(true)}
                  >
                    Recorte plano
                  </button>
                  <button
                    type="button"
                    aria-pressed={!useFlattened}
                    className={`rounded-full px-2.5 py-1 transition ${
                      !useFlattened
                        ? 'bg-action-primary text-action-foreground'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                    disabled={flattening}
                    onClick={() => setUseFlattened(false)}
                  >
                    Original
                  </button>
                </div>
              </div>
              {flattening ? (
                <div
                  role="status"
                  className="flex h-40 flex-col items-center justify-center gap-2 rounded-xl bg-card text-xs font-semibold text-text-secondary"
                >
                  <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
                  Generando recorte plano…
                </div>
              ) : (
                <div className="overflow-hidden rounded-xl bg-card">
                  <Image
                    alt={
                      useFlattened
                        ? 'Vista previa del documento recortado y aplanado'
                        : 'Vista previa del documento original'
                    }
                    className="max-h-52 w-full object-contain"
                    height={208}
                    src={
                      useFlattened && flatPreview?.previewUrl
                        ? flatPreview.previewUrl
                        : originalPreviewUrl
                    }
                    unoptimized
                    width={360}
                  />
                </div>
              )}
              <p className="mt-2 text-[11px] leading-relaxed text-text-muted">
                {flattening
                  ? 'Detectando bordes y aplanando la imagen…'
                  : flattenError ||
                    'El sistema recorta y aplana la imagen automáticamente antes de subirla.'}
              </p>
            </div>
          ) : null}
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
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-action-primary px-5 text-xs font-semibold text-action-foreground transition hover:bg-action-primary-hover disabled:opacity-50"
            disabled={!file || uploading || flattening}
            onClick={handleSubmit}
            type="button"
          >
            {uploading ? 'Subiendo...' : flattening ? 'Procesando...' : 'Subir'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ClientDocumentsTab({
  clientId,
  onCountChange,
}: {
  clientId: number;
  onCountChange: (count: number | null) => void;
}) {
  const { can } = usePermissions();
  const canUpload = can('documents.upload');
  const canDelete = can('documents.delete');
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
  const [isDragging, setIsDragging] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const pendingDeleteDoc = pendingDeleteId
    ? (documents.find((doc) => doc.id === pendingDeleteId) ?? null)
    : null;

  useEffect(() => {
    if (!showModal || loading) return;
    const timeout = window.setTimeout(refreshDocuments, 3000);
    return () => window.clearTimeout(timeout);
  }, [loading, refreshDocuments, showModal]);

  async function handleUpload(
    file: File,
    name: string,
    options?: { preProcessedFile?: File; skipProcessing?: boolean },
  ) {
    setActionError('');
    setUploading(true);
    try {
      const fd = new FormData();
      await appendDocumentUploadFiles(fd, file, options);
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

  async function uploadSelectedFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const validFiles = incoming.filter(
      (file) =>
        file.type.startsWith('image/') ||
        file.type === 'application/pdf' ||
        /\.pdf$/i.test(file.name),
    );
    if (validFiles.length === 0) {
      setActionError('Solo se permiten imágenes o archivos PDF.');
      return;
    }

    setActionError('');
    const failedNames: string[] = [];
    for (const file of validFiles) {
      const defaultName = file.name.replace(/\.[^/.]+$/, '').trim() || file.name;
      const ok = await handleUpload(file, defaultName);
      if (!ok) failedNames.push(file.name);
    }

    if (failedNames.length > 0) {
      setActionError(
        `No se pudieron subir: ${failedNames.join(', ')}. Verifica que no excedan 10 MB e inténtalo de nuevo.`,
      );
    }
  }

  function handleDragOver(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!uploading && !isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (uploading) return;
    if (event.dataTransfer.files?.length) {
      void uploadSelectedFiles(event.dataTransfer.files);
    }
  }

  function handleDelete(id: string) {
    setPendingDeleteId(id);
  }

  async function confirmDelete() {
    if (!pendingDeleteId) return;
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    setActionError('');
    try {
      await deleteDocument(id);
      refreshDocuments();
    } catch {
      setActionError('No se pudo eliminar el documento.');
    }
  }

  async function handleRename(id: string, name: string) {
    await renameDocument(id, name);
    refreshDocuments();
  }

  return (
    <div className="space-y-4">
      {actionError && (
        <p
          role="alert"
          className="rounded-2xl bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
        >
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

      <Dialog.Root
        open={Boolean(pendingDeleteId)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingDeleteId(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/40 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%_-_2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-[20px] border border-border-soft bg-card p-6 text-text-primary shadow-modal">
            <Dialog.Title className="text-base font-extrabold tracking-tight">
              Eliminar documento
            </Dialog.Title>
            <Dialog.Description className="mt-1.5 text-xs leading-relaxed text-text-muted">
              ¿Eliminar {pendingDeleteDoc?.name ? `«${pendingDeleteDoc.name}»` : 'este documento'}?
              Esta acción no se puede deshacer.
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="h-9 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
                >
                  Cancelar
                </button>
              </Dialog.Close>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                className="h-9 rounded-full bg-state-danger px-4 text-xs font-bold text-text-inverse transition hover:opacity-90"
              >
                Eliminar
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <div
        className={
          canUpload ? 'grid items-start gap-4 lg:grid-cols-[20rem_1fr]' : 'grid items-start gap-4'
        }
      >
        {canUpload ? (
          <div className="space-y-3">
            <label
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`group flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 rounded-panel border-2 border-dashed p-6 text-center transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary ${
                isDragging
                  ? 'border-action-primary bg-primary-soft/60'
                  : 'border-border-strong-ui bg-transparent hover:border-action-primary hover:bg-primary-soft/50'
              } ${uploading ? 'cursor-wait opacity-80' : ''}`}
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-card text-primary shadow-soft transition-transform duration-300 group-hover:-translate-y-1">
                {uploading ? (
                  <Loader2 className="size-6 animate-spin" aria-hidden="true" />
                ) : (
                  <CloudUpload className="size-6" aria-hidden="true" />
                )}
              </span>
              <span className="text-sm font-bold text-text-primary">
                {uploading ? 'Subiendo documento…' : 'Subir documento'}
              </span>
              <span className="text-xs text-text-muted">
                Arrastra un archivo o haz clic para buscarlo
              </span>
              <input
                type="file"
                multiple
                accept="image/*,.pdf"
                disabled={uploading}
                className="sr-only"
                onChange={(event) => {
                  const files = event.target.files;
                  if (files?.length) {
                    void uploadSelectedFiles(files);
                  }
                  event.target.value = '';
                }}
              />
            </label>

            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-border-soft bg-card px-4 text-xs font-semibold text-text-primary shadow-card transition hover:bg-primary-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <QrCode className="size-4 text-primary" aria-hidden="true" />
              Escanear con QR o elegir tipo
            </button>
          </div>
        ) : null}

        <div className="rounded-panel bg-card p-3 shadow-card dark:ring-1 dark:ring-white/5">
          {loading && !data ? (
            <div
              aria-label="Cargando documentos"
              role="status"
              className="space-y-2 p-2"
            >
              {[0, 1, 2].map((item) => (
                <div key={item} className="flex items-center gap-3 rounded-2xl p-3">
                  <SkeletonBone className="size-11 shrink-0 rounded-full" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <SkeletonBone className="h-3.5 w-48 max-w-full" />
                    <SkeletonBone className="h-3 w-28 max-w-full" />
                  </div>
                  <SkeletonBone className="hidden h-3 w-20 sm:block" />
                </div>
              ))}
            </div>
          ) : !data ? null : documents.length === 0 ? (
            <div className="py-10 text-center">
              <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-surface-subtle text-text-muted">
                <FileText className="size-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-bold text-text-primary">Sin documentos registrados</p>
              <p className="mt-1 text-xs text-text-muted">
                {canUpload
                  ? 'Arrastra una imagen o PDF, o escanea con QR desde el teléfono.'
                  : 'Este cliente aún no tiene documentos cargados.'}
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {documents.map((doc) => (
                <DocumentRow
                  key={doc.id}
                  doc={doc}
                  onDelete={handleDelete}
                  onRename={handleRename}
                  canUpload={canUpload}
                  canDelete={canDelete}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
