'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileUp,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Sparkles,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import type { DocumentCaptureSessionItem } from '@inversiones/shared';
import { getDocumentCaptureSession, uploadDocumentCapture } from '@/lib/api/documents';
import {
  appendDocumentUploadFiles,
  flattenDocumentImage,
} from '@/lib/document-image-processing';

type CaptureState =
  | 'ready'
  | 'processing'
  | 'preview'
  | 'uploading'
  | 'success'
  | 'error'
  | 'expired';

type PreviewMode = 'flat' | 'original';

interface PendingCapture {
  file: File;
  processedFile?: File;
  originalUrl: string;
  processedUrl?: string;
  flattened: boolean;
}

function getResponseStatus(error: unknown) {
  return typeof error === 'object' && error !== null && 'response' in error
    ? (error.response as { status?: number } | undefined)?.status
    : undefined;
}

function revokePendingUrls(pending: PendingCapture | null) {
  if (!pending) return;
  URL.revokeObjectURL(pending.originalUrl);
  if (pending.processedUrl) {
    URL.revokeObjectURL(pending.processedUrl);
  }
}

export function DocumentCapturePage({ token }: { token: string }) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<PendingCapture | null>(null);
  const [session, setSession] = useState<DocumentCaptureSessionItem | null>(null);
  const [state, setState] = useState<CaptureState>('ready');
  const [message, setMessage] = useState('Toma una foto o selecciona el documento.');
  const [pending, setPending] = useState<PendingCapture | null>(null);
  const [previewMode, setPreviewMode] = useState<PreviewMode>('flat');

  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  useEffect(() => {
    return () => {
      revokePendingUrls(pendingRef.current);
      pendingRef.current = null;
    };
  }, []);

  useEffect(() => {
    let active = true;

    getDocumentCaptureSession(token)
      .then((nextSession) => {
        if (!active) return;
        setSession(nextSession);
      })
      .catch((error) => {
        if (!active) return;
        const status = getResponseStatus(error);
        if (status === 410 || status === 404) {
          setState('expired');
          setMessage('Este enlace ya no está disponible.');
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  function resetInputs() {
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function clearPending() {
    setPending((current) => {
      revokePendingUrls(current);
      return null;
    });
    resetInputs();
  }

  function handleUploadError(error: unknown) {
    console.error('Error al subir documento desde captura móvil:', error);
    const status = getResponseStatus(error);
    if (status === 410 || status === 404) {
      clearPending();
      setState('expired');
      setMessage('Este enlace ya no está disponible.');
    } else if (status === 413) {
      setState('error');
      setMessage('El archivo es demasiado grande. El límite es 10 MB.');
    } else if (error instanceof Error && error.name === 'TimeoutError') {
      setState('error');
      setMessage('La subida tardó demasiado. Intenta nuevamente sin cerrar esta página.');
    } else if (status && status >= 400 && status < 500 && error instanceof Error) {
      setState('error');
      setMessage(error.message);
    } else {
      setState('error');
      setMessage('El servicio no pudo completar la subida. Intenta nuevamente en unos segundos.');
    }
  }

  async function uploadDirectFile(file: File) {
    setState('uploading');
    setMessage('Subiendo documento...');
    try {
      const formData = new FormData();
      await appendDocumentUploadFiles(formData, file);
      await uploadDocumentCapture(token, formData);
      resetInputs();
      setState('success');
      setMessage('Documento subido correctamente. Puedes volver a la computadora.');
    } catch (error) {
      handleUploadError(error);
    }
  }

  async function handleFile(file?: File) {
    if (!file || state === 'uploading' || state === 'processing') return;

    if (!file.type.startsWith('image/')) {
      await uploadDirectFile(file);
      return;
    }

    clearPending();
    setState('processing');
    setMessage('Recortando y aplanando documento...');

    const originalUrl = URL.createObjectURL(file);
    try {
      const result = await flattenDocumentImage(file);
      const nextPending: PendingCapture = {
        file,
        processedFile: result.processedFile,
        originalUrl,
        processedUrl: result.previewUrl,
        flattened: result.flattened,
      };
      setPending(nextPending);
      setPreviewMode(result.processedFile ? 'flat' : 'original');
      setState('preview');
      setMessage(
        result.flattened
          ? 'Vista previa lista. Documento recortado y aplanado para mejor lectura.'
          : 'Vista previa lista. Revisa la imagen antes de subirla.',
      );
    } catch (error) {
      console.error('Error al procesar la imagen del documento:', error);
      setPending({
        file,
        originalUrl,
        flattened: false,
      });
      setPreviewMode('original');
      setState('preview');
      setMessage('No se pudo recortar automáticamente. Puedes subir la imagen original.');
    }
  }

  async function handleConfirmUpload() {
    if (!pending || state === 'uploading') return;
    setState('uploading');
    setMessage('Subiendo documento...');

    try {
      const formData = new FormData();
      const useFlat = previewMode === 'flat' && Boolean(pending.processedFile);
      if (useFlat) {
        await appendDocumentUploadFiles(formData, pending.file, {
          preProcessedFile: pending.processedFile,
        });
      } else {
        await appendDocumentUploadFiles(formData, pending.file, {
          skipProcessing: true,
        });
      }
      await uploadDocumentCapture(token, formData);
      clearPending();
      setState('success');
      setMessage('Documento subido correctamente. Puedes volver a la computadora.');
    } catch (error) {
      handleUploadError(error);
    }
  }

  function handleRetake() {
    clearPending();
    setState('ready');
    setMessage('Toma una foto o selecciona el documento.');
  }

  const ownerLabel = session
    ? session.ownerKind === 'investor'
      ? `Inversionista: ${session.ownerName || session.clientName}`
      : `Cliente: ${session.ownerName || session.clientName}`
    : 'Enlace temporal de captura';

  const isReady = state === 'ready' || state === 'error';
  const isBusy = state === 'processing' || state === 'uploading';
  const activePreviewUrl =
    pending && previewMode === 'flat' && pending.processedUrl
      ? pending.processedUrl
      : pending?.originalUrl;

  return (
    <main className="flex min-h-screen items-center justify-center bg-page px-5 py-8">
      <section className="w-full max-w-md overflow-hidden rounded-panel border border-border-soft/70 bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
        <header className="iwm-client-hero-gradient relative -mx-6 -mt-6 mb-6 overflow-hidden p-6 text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-16 size-48 rounded-full border border-white/10 bg-white/5"
          />
          <div
            aria-hidden="true"
            className="relative mb-5 flex size-12 items-center justify-center rounded-full border border-white/20 bg-white/15 backdrop-blur-md"
          >
            {state === 'success' ? (
              <CheckCircle2 className="h-6 w-6" />
            ) : isBusy ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : state === 'expired' ? (
              <XCircle className="h-6 w-6" />
            ) : (
              <Camera className="h-6 w-6" />
            )}
          </div>

          <h1 className="relative text-2xl font-bold tracking-tight">Capturar documento</h1>
          <p className="relative mt-2 break-words text-sm text-white/80">{ownerLabel}</p>
        </header>

        <div
          role={state === 'error' || state === 'expired' ? 'alert' : 'status'}
          className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
            state === 'error' || state === 'expired'
              ? 'border-state-danger/20 bg-state-danger-bg text-state-danger'
              : state === 'success' || state === 'preview'
                ? 'border-primary-border bg-primary-soft text-primary'
                : 'border-border-soft bg-surface-subtle text-text-secondary'
          }`}
        >
          {message}
        </div>

        <input
          ref={cameraInputRef}
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(event) => void handleFile(event.target.files?.[0])}
          type="file"
        />
        <input
          ref={fileInputRef}
          accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
          className="hidden"
          onChange={(event) => void handleFile(event.target.files?.[0])}
          type="file"
        />

        {pending && activePreviewUrl && (state === 'preview' || state === 'uploading' || state === 'error') ? (
          <div className="mt-5 space-y-4">
            <div className="overflow-hidden rounded-2xl border border-border-soft bg-surface-subtle p-2">
              <img
                alt={
                  previewMode === 'flat' && pending.processedUrl
                    ? 'Vista previa del documento recortado y aplanado'
                    : 'Vista previa de la imagen original'
                }
                className="mx-auto max-h-[50vh] w-full rounded-xl object-contain"
                src={activePreviewUrl}
              />
            </div>

            {pending.processedUrl ? (
              <div
                aria-label="Modo de imagen"
                className="grid grid-cols-2 gap-1 rounded-full bg-surface-subtle p-1"
                role="group"
              >
                <button
                  aria-pressed={previewMode === 'flat'}
                  className={`inline-flex min-h-10 flex-wrap items-center justify-center gap-x-1 rounded-full px-3 py-1.5 text-center text-[11px] font-semibold leading-tight transition sm:text-xs ${
                    previewMode === 'flat'
                      ? 'bg-card text-primary shadow-soft'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                  disabled={state === 'uploading'}
                  onClick={() => setPreviewMode('flat')}
                  type="button"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>Recorte plano</span>
                  <span className="text-[10px] font-medium opacity-75">(recomendado)</span>
                </button>
                <button
                  aria-pressed={previewMode === 'original'}
                  className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-center text-[11px] font-semibold leading-tight transition sm:text-xs ${
                    previewMode === 'original'
                      ? 'bg-card text-text-primary shadow-soft'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                  disabled={state === 'uploading'}
                  onClick={() => setPreviewMode('original')}
                  type="button"
                >
                  <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>Imagen original</span>
                </button>
              </div>
            ) : null}

            <div className="grid gap-3">
              <button
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-action-primary px-5 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                disabled={state === 'uploading'}
                onClick={() => void handleConfirmUpload()}
                type="button"
              >
                {state === 'uploading' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UploadCloud className="h-4 w-4" />
                )}
                {state === 'uploading' ? 'Subiendo...' : 'Subir documento'}
              </button>
              <button
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-primary-border bg-card px-5 text-sm font-semibold text-text-secondary transition hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-50"
                disabled={state === 'uploading'}
                onClick={handleRetake}
                type="button"
              >
                <RotateCcw className="h-4 w-4" />
                Tomar otra
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid gap-3">
            <button
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-action-primary px-5 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!isReady}
              onClick={() => cameraInputRef.current?.click()}
              type="button"
            >
              <Camera className="h-4 w-4" />
              Tomar foto
            </button>
            <button
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-primary-border bg-primary-soft px-5 text-sm font-bold text-primary transition hover:bg-primary-border disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!isReady}
              onClick={() => fileInputRef.current?.click()}
              type="button"
            >
              <FileUp className="h-4 w-4" />
              Elegir foto o archivo
            </button>
          </div>
        )}

        {state === 'success' ? (
          <button
            className="mt-3 h-11 w-full rounded-full border border-primary-border bg-card px-5 text-sm font-semibold text-text-secondary transition hover:bg-surface-subtle"
            onClick={() => {
              clearPending();
              setState('ready');
              setMessage('Puedes capturar otro documento con este enlace si sigue activo.');
            }}
            type="button"
          >
            Subir otro documento
          </button>
        ) : null}
        {state === 'error' && !session && !pending ? (
          <button
            className="mt-3 h-11 w-full rounded-full border border-primary-border bg-card px-5 text-sm font-semibold text-text-secondary transition hover:bg-surface-subtle"
            onClick={() => window.location.reload()}
            type="button"
          >
            Reintentar conexión
          </button>
        ) : null}
      </section>
    </main>
  );
}
