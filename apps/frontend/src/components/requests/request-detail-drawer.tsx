'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Banknote,
  Calendar,
  Check,
  CreditCard,
  FileText,
  Image as ImageIcon,
  MessageCircle,
  Pencil,
  Phone,
  Printer,
  User,
  X,
  type LucideIcon,
} from 'lucide-react';
import { getRequestPhotoUrl } from '@/lib/api/requests';
import { printHtmlDocument } from '@/lib/print-document';
import { requestName, requestInitials, requestAmount } from '@/lib/request-display';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { statusToneDots } from '@/components/ui/visual-system';
import { buildRequestPrintDocument } from './request-print-document';
import type { LoanRequestItem } from '@inversiones/shared';

interface RequestDetailDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  request?: LoanRequestItem | null;
  onApprove?: () => void;
  onReject?: () => void;
  onAddPhoto?: (file: File) => Promise<void>;
  onEdit?: (request: LoanRequestItem) => void;
  canDecide?: boolean;
  busy?: boolean;
  onCreateLoan?: () => void;
  creatingLoan?: boolean;
  loanActionError?: string;
}

function RequestPhotos({ request }: { request: LoanRequestItem }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => () => {
    urls.forEach((url) => URL.revokeObjectURL(url));
  }, [urls]);
  useEffect(() => {
    let active = true;
    const loaded: string[] = [];
    Promise.allSettled(
      (request.photos ?? []).map((photo) => getRequestPhotoUrl(request.id, photo.id)),
    ).then((results) => {
      loaded.push(
        ...results
          .filter(
            (result): result is PromiseFulfilledResult<string> => result.status === 'fulfilled',
          )
          .map((result) => result.value),
      );
      if (active) {
        if (loaded.length || !request.photos?.length) setUrls(loaded);
        setError(results.some((result) => result.status === 'rejected'));
        setLoading(false);
      } else loaded.forEach((url) => URL.revokeObjectURL(url));
    });
    return () => {
      active = false;
    };
  }, [request]);
  if (!request.photos?.length) {
    return (
      <p className="rounded-2xl bg-surface-subtle p-4 text-sm text-text-muted">Sin fotos adjuntas</p>
    );
  }
  if (loading && !urls.length) {
    return (
      <div className="grid grid-cols-2 gap-3" role="status" aria-label="Cargando fotos" aria-busy="true">
        <div className="h-32 rounded-2xl bg-surface-subtle motion-safe:animate-pulse" />
        <div className="h-32 rounded-2xl bg-surface-subtle motion-safe:animate-pulse" />
      </div>
    );
  }
  return (
    <div>
      {error && (
        <p role="alert" className="mb-2 text-sm text-state-danger">
          Algunas fotos no se pudieron cargar.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        {urls.map((url, index) => (
          <Image
            key={url}
            src={url}
            alt={`Foto ${index + 1} de la solicitud`}
            width={320}
            height={224}
            unoptimized
            className="max-h-56 w-full rounded-2xl bg-surface-subtle object-contain"
          />
        ))}
      </div>
    </div>
  );
}

const statusMap: Record<string, { label: string; dot: string }> = {
  PENDING: {
    label: 'Pendiente',
    dot: statusToneDots.pending,
  },
  UNDER_REVIEW: {
    label: 'En revisión',
    dot: statusToneDots.warning,
  },
  APPROVED: {
    label: 'Aprobada',
    dot: statusToneDots.success,
  },
  REJECTED: {
    label: 'Rechazada',
    dot: statusToneDots.danger,
  },
};

function StatusBadge({ status }: { status: string }) {
  const style = statusMap[status] ?? {
    label: status,
    dot: 'bg-state-neutral-dot',
  };
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white ring-1 ring-white/20"
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
}

function InfoCard({
  icon: Icon,
  label,
  value,
  tone = 'bg-primary-soft text-primary',
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface-subtle p-3.5">
      <div className={`flex size-9 shrink-0 items-center justify-center rounded-full ${tone}`}>
        <Icon className="size-4" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-text-muted">{label}</p>
        <p className="mt-1 break-words text-sm font-bold text-text-primary tabular-nums">{value}</p>
      </div>
    </div>
  );
}

function formatRequestDate(value: string, options?: Intl.DateTimeFormatOptions): string {
  return new Date(value).toLocaleDateString('es-DO', options);
}

export function RequestDetailDrawer({
  isOpen,
  onClose,
  request,
  onApprove,
  onReject,
  onAddPhoto,
  onEdit,
  canDecide = false,
  busy = false,
  onCreateLoan,
  creatingLoan = false,
  loanActionError,
}: RequestDetailDrawerProps) {
  const data = request;
  const [photoError, setPhotoError] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const requestId = data?.id;

  useEffect(() => {
    if (!isOpen || !requestId) return;
    const panel = document.getElementById('request-detail-dialog');
    if (!panel) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
      if (event.key !== 'Tab' || !panel) return;
      const controls = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]',
        ),
      ).filter((element) => element.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first) {
        event.preventDefault();
        panel.focus();
      } else if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === panel)
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || document.activeElement === panel)
      ) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [isOpen, onClose, requestId]);

  function handlePrint() {
    if (!data) return;
    const title = `Solicitud de préstamo · ${requestName(data)}`;
    printHtmlDocument(buildRequestPrintDocument(data), { title });
  }

  useShortcutAction('print', handlePrint, { enabled: isOpen && Boolean(data), priority: 15 });

  function handleWhatsApp() {
    if (!data) return;
    const text = encodeURIComponent(
      `*Solicitud ${data.code}*\n` +
        `*Cliente:* ${requestName(data)}\n` +
        `*Monto:* ${requestAmount(data)}\n` +
        `*Cédula:* ${data.identification || '—'}\n` +
        `*Teléfono:* ${data.phone || '—'}\n` +
        `*Referente:* ${data.reference || '—'}\n` +
        `*Fecha:* ${new Date(data.createdAt).toLocaleDateString('es-DO')}\n` +
        `${data.description ? `*Descripción:* ${data.description}` : ''}\n` +
        `*Estado:* ${statusMap[data.status]?.label ?? data.status}\n` +
        `\n— Enviado desde Inversiones Willians Marte`,
    );
    window.open(`https://wa.me/?text=${text}`, '_blank');
  }

  return (
    <AnimatePresence>
      {isOpen && data && (
        <motion.div
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-neutral-950/45 p-4 backdrop-blur-[2px] sm:p-6"
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.section
            id="request-detail-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="request-detail-title"
            tabIndex={-1}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-[20px] bg-card font-sans tabular-nums shadow-modal dark:ring-1 dark:ring-white/10"
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            onClick={(event) => event.stopPropagation()}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            <header className="iwm-client-hero-gradient relative shrink-0 overflow-hidden px-6 py-5 text-white">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-12 -top-20 size-56 rounded-full bg-white/10"
              />
              <div className="relative flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
                  <span className="flex size-13 shrink-0 items-center justify-center rounded-[18px] bg-white/18 text-lg font-bold text-white ring-2 ring-white/25">
                    {requestInitials(data)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white/80">{data.code}</p>
                    <h2
                      id="request-detail-title"
                      className="mt-1 break-words text-lg font-bold leading-tight"
                    >
                      {requestName(data)}
                    </h2>
                    <div className="mt-2">
                      <StatusBadge status={data.status} />
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    aria-label="Imprimir solicitud"
                    title="Imprimir"
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-white/15 px-3 text-white transition hover:bg-white/25"
                    onClick={handlePrint}
                    type="button"
                  >
                    <Printer className="size-4" aria-hidden="true" />
                    <ShortcutBadge keys={['Mod', 'P']} tone="onPrimary" />
                  </button>
                  {onEdit && (
                    <button
                      aria-label="Editar solicitud"
                      title="Editar"
                      className="flex size-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                      onClick={() => onEdit(data)}
                      type="button"
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    aria-label="Cerrar detalle"
                    title="Cerrar"
                    className="flex size-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                    onClick={onClose}
                    type="button"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="relative mt-5 border-t border-white/15 pt-4">
                <p className="text-xs font-semibold text-white/80">Monto solicitado</p>
                <p className="mt-1 break-words text-xl font-extrabold text-white tabular-nums">
                  {requestAmount(data)}
                </p>
              </div>
            </header>

            <div className="modal-scroll min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {data.phone && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    className="inline-flex min-h-10 items-center gap-2 rounded-full bg-state-success-bg px-4 text-xs font-semibold text-state-success transition hover:bg-state-success hover:text-text-inverse"
                    onClick={handleWhatsApp}
                    type="button"
                  >
                    <MessageCircle className="size-4" aria-hidden="true" />
                    WhatsApp
                  </button>
                  <a
                    href={'tel:' + data.phone.replace(/[^\d+]/g, '')}
                    className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border-soft bg-card px-4 text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
                  >
                    <Phone className="size-4" aria-hidden="true" />
                    Llamar
                  </a>
                </div>
              )}

              <section aria-labelledby="request-applicant-heading">
                <h3
                  id="request-applicant-heading"
                  className="mb-3 text-sm font-bold text-text-primary"
                >
                  Datos del solicitante
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <InfoCard icon={CreditCard} label="Cédula" value={data.identification || '—'} />
                  <InfoCard
                    icon={Phone}
                    label="Teléfono"
                    value={data.phone || '—'}
                    tone="bg-violet-500/12 text-violet-600 dark:text-violet-300"
                  />
                  <InfoCard
                    icon={Banknote}
                    label="Monto solicitado"
                    value={requestAmount(data)}
                    tone="bg-state-success-bg text-state-success"
                  />
                  <InfoCard
                    icon={Calendar}
                    label="Fecha de solicitud"
                    value={formatRequestDate(data.createdAt)}
                    tone="bg-amber-400/15 text-amber-700 dark:text-amber-300"
                  />
                  <InfoCard
                    icon={User}
                    label="Referencia / Garante"
                    value={data.reference || '—'}
                    tone="bg-state-info-bg text-state-info"
                  />
                  <InfoCard
                    icon={Check}
                    label="Estado"
                    value={statusMap[data.status]?.label ?? data.status}
                  />
                </div>
                {data.status !== 'PENDING' && (
                  <p className="mt-3 text-xs text-text-muted">
                    Actualizada el{' '}
                    {new Date(data.updatedAt).toLocaleDateString('es-DO', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                )}
              </section>

              {data.description && (
                <section className="rounded-2xl bg-surface-subtle p-4">
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-text-primary">
                    <FileText className="size-4 text-primary" aria-hidden="true" />
                    Descripción / Notas
                  </h3>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-text-secondary">
                    {data.description}
                  </p>
                </section>
              )}

              <section aria-labelledby="request-photos-heading">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <h3
                    id="request-photos-heading"
                    className="flex items-center gap-2 text-sm font-bold text-text-primary"
                  >
                    <ImageIcon className="size-4 text-primary" aria-hidden="true" />
                    Fotos adjuntas
                  </h3>
                  {onAddPhoto && (
                    <label
                      className={
                        'relative inline-flex min-h-9 items-center rounded-full bg-primary-soft px-4 text-xs font-bold text-primary transition focus-within:ring-2 focus-within:ring-primary ' +
                        (uploadingPhoto
                          ? 'cursor-wait opacity-60'
                          : 'cursor-pointer hover:bg-primary-border')
                      }
                    >
                      {uploadingPhoto ? 'Subiendo foto...' : '+ Agregar foto'}
                      <input
                        type="file"
                        aria-label="Agregar foto a la solicitud"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={uploadingPhoto}
                        onChange={async (event) => {
                          const file = event.target.files?.[0];
                          event.target.value = '';
                          if (!file) return;
                          if (file.size > 10 * 1024 * 1024) {
                            setPhotoError('La foto debe pesar menos de 10 MB.');
                            return;
                          }
                          setUploadingPhoto(true);
                          setPhotoError('');
                          try {
                            await onAddPhoto(file);
                          } catch {
                            setPhotoError('No se pudo subir la foto. Inténtalo de nuevo.');
                          } finally {
                            setUploadingPhoto(false);
                          }
                        }}
                      />
                    </label>
                  )}
                </div>
                <RequestPhotos key={data.id} request={data} />
                {uploadingPhoto && (
                  <p role="status" className="mt-2 text-xs text-text-muted">
                    Subiendo foto...
                  </p>
                )}
                {photoError && (
                  <p role="alert" className="mt-2 text-sm text-state-danger">
                    {photoError}
                  </p>
                )}
              </section>
            </div>

            {loanActionError && (
              <p
                role="alert"
                className="mx-6 mb-4 shrink-0 bg-state-danger-bg text-state-danger rounded-2xl px-4 py-3 text-sm font-medium"
              >
                {loanActionError}
              </p>
            )}
            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border-soft bg-card px-6 py-4">
              <button
                className="rounded-full border border-border-soft px-4 py-2.5 text-sm font-semibold text-text-secondary transition hover:bg-surface-subtle"
                onClick={onClose}
                type="button"
              >
                Cerrar
              </button>
              <div
                className="ml-auto flex flex-wrap items-center gap-2"
                aria-busy={busy || creatingLoan}
              >
                {canDecide && (data.status === 'PENDING' || data.status === 'UNDER_REVIEW') && (
                  <>
                    <button
                      className="rounded-full bg-state-danger-bg px-4 py-2.5 text-sm font-semibold text-state-danger transition hover:bg-rose-500 hover:text-white disabled:opacity-50"
                      onClick={onReject}
                      disabled={busy || creatingLoan || !onReject}
                      type="button"
                    >
                      Rechazar
                    </button>
                    <button
                      className={
                        'inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition disabled:opacity-50 ' +
                        (onCreateLoan
                          ? 'bg-primary-soft text-primary hover:bg-primary-border'
                          : 'bg-action-primary text-action-foreground shadow-action hover:bg-action-primary-hover')
                      }
                      onClick={onApprove}
                      disabled={busy || creatingLoan || !onApprove}
                      type="button"
                    >
                      <Check className="size-4" aria-hidden="true" />
                      Aprobar
                    </button>
                  </>
                )}
                {onCreateLoan && data.status !== 'REJECTED' && (
                  <button
                    type="button"
                    onClick={onCreateLoan}
                    disabled={busy || creatingLoan}
                    className="inline-flex items-center gap-2 rounded-full bg-action-primary px-5 py-2.5 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
                  >
                    <Banknote className="size-4" aria-hidden="true" />
                    {creatingLoan ? 'Preparando préstamo...' : 'Registrar préstamo'}
                  </button>
                )}
              </div>
            </footer>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
