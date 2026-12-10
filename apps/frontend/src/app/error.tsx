'use client';

import { useEffect } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled application error:', error);
  }, [error]);

  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-page px-4 py-12">
      <section className="w-full max-w-md rounded-[20px] border border-border-soft bg-card p-6 text-center shadow-card">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-state-danger-bg text-state-danger">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-lg font-bold text-text-primary">Ocurrió un error inesperado</h1>
        <p className="mt-1.5 text-sm text-text-secondary">
          No pudimos completar esta vista. Intenta recargar para continuar trabajando.
        </p>
        <button
          className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-text-primary px-4 text-sm font-semibold text-text-inverse transition hover:opacity-90"
          onClick={reset}
          type="button"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Reintentar
        </button>
      </section>
    </div>
  );
}
