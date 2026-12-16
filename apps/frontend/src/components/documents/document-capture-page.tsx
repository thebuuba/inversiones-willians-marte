'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, FileUp, Loader2, XCircle } from 'lucide-react';
import type { DocumentCaptureSessionItem } from '@inversiones/shared';
import { getDocumentCaptureSession, uploadDocumentCapture } from '@/lib/api/documents';
import { appendDocumentUploadFiles } from '@/lib/document-image-processing';

type CaptureState = 'ready' | 'uploading' | 'success' | 'error' | 'expired';

function getResponseStatus(error: unknown) {
  return typeof error === 'object' && error !== null && 'response' in error
    ? (error.response as { status?: number } | undefined)?.status
    : undefined;
}

export function DocumentCapturePage({ token }: { token: string }) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [session, setSession] = useState<DocumentCaptureSessionItem | null>(null);
  const [state, setState] = useState<CaptureState>('ready');
  const [message, setMessage] = useState('Toma una foto o selecciona el documento.');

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

  async function handleFile(file?: File) {
    if (!file || state === 'uploading') return;
    setState('uploading');
    setMessage('Subiendo documento...');

    try {
      const formData = new FormData();
      await appendDocumentUploadFiles(formData, file);
      await uploadDocumentCapture(token, formData);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (fileInputRef.current) fileInputRef.current.value = '';
      setState('success');
      setMessage('Documento subido correctamente. Puedes volver a la computadora.');
    } catch (error) {
      console.error('Error al subir documento desde captura móvil:', error);
      const status = getResponseStatus(error);
      if (status === 410 || status === 404) {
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
  }

  const isReady = state === 'ready' || state === 'error';

  return (
    <main className="flex min-h-screen items-center justify-center bg-page px-5 py-8">
      <section className="w-full max-w-md overflow-hidden rounded-panel border border-border-soft/70 bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
        <header className="iwm-client-hero-gradient relative -mx-6 -mt-6 mb-6 overflow-hidden p-6 text-white">
          <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 size-48 rounded-full border border-white/10 bg-white/5" />
          <div aria-hidden="true" className="relative mb-5 flex size-12 items-center justify-center rounded-full border border-white/20 bg-white/15 backdrop-blur-md">
            {state === 'success' ? (
              <CheckCircle2 className="h-6 w-6" />
            ) : state === 'uploading' ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : state === 'expired' ? (
              <XCircle className="h-6 w-6" />
            ) : (
              <Camera className="h-6 w-6" />
            )}
          </div>

          <h1 className="relative text-2xl font-bold tracking-tight">Capturar documento</h1>
          <p className="relative mt-2 break-words text-sm text-white/80">
            {session ? `Cliente: ${session.clientName}` : 'Enlace temporal de captura'}
          </p>
        </header>

        <div
          role={state === 'error' || state === 'expired' ? 'alert' : 'status'}
          className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
            state === 'error' || state === 'expired'
              ? 'border-state-danger/20 bg-state-danger-bg text-state-danger'
              : state === 'success'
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
          onChange={(event) => handleFile(event.target.files?.[0])}
          type="file"
        />
        <input
          ref={fileInputRef}
          accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
          className="hidden"
          onChange={(event) => handleFile(event.target.files?.[0])}
          type="file"
        />

        <div className="mt-6 grid gap-3">
          <button
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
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

        {state === 'success' ? (
          <button
            className="mt-3 h-11 w-full rounded-full border border-primary-border bg-card px-5 text-sm font-semibold text-text-secondary"
            onClick={() => {
              if (cameraInputRef.current) cameraInputRef.current.value = '';
              if (fileInputRef.current) fileInputRef.current.value = '';
              setState('ready');
              setMessage('Puedes capturar otro documento con este enlace si sigue activo.');
            }}
            type="button"
          >
            Subir otro documento
          </button>
        ) : null}
        {state === 'error' && !session ? (
          <button
            className="mt-3 h-11 w-full rounded-full border border-primary-border bg-card px-5 text-sm font-semibold text-text-secondary"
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
