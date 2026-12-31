'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Printer, X } from 'lucide-react';
import {
  dismissToast,
  pauseToast,
  resumeToast,
  subscribeToasts,
  type ToastItem,
  type ToastTone,
} from '@/lib/toast';
import { cn } from '@/lib/utils';

const TONE_ICON_STYLES: Record<ToastTone, string> = {
  success: 'bg-state-success-bg text-state-success',
  info: 'bg-primary-soft text-primary',
  warning: 'bg-state-warning-bg text-state-warning',
  error: 'bg-state-danger-bg text-state-danger',
};

const TONE_BAR_STYLES: Record<ToastTone, string> = {
  success: 'bg-action-primary',
  info: 'bg-action-primary',
  warning: 'bg-state-warning-dot',
  error: 'bg-state-danger-dot',
};

function ToastIcon({ item }: { item: ToastItem }) {
  if (item.tone === 'success') {
    return <CheckCircle2 className="size-[18px]" aria-hidden="true" />;
  }
  if (item.tone === 'info') {
    return item.icon === 'printer' ? (
      <Printer className="size-[18px]" aria-hidden="true" />
    ) : (
      <Info className="size-[18px]" aria-hidden="true" />
    );
  }
  return <AlertTriangle className="size-[18px]" aria-hidden="true" />;
}

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => subscribeToasts(setItems), []);

  if (items.length === 0) return null;

  return (
    <div
      aria-label="Notificaciones"
      className="fixed right-4 top-[calc(4.5rem+env(safe-area-inset-top))] z-[70] flex w-[min(92vw,390px)] flex-col gap-2.5 pointer-events-none sm:right-6 lg:right-8 lg:top-[88px] print:hidden"
    >
      {items.map((item) => {
        const hasCountdown = Number.isFinite(item.durationMs) && item.durationMs > 0;
        return (
          <div
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            aria-live={item.tone === 'error' ? 'assertive' : 'polite'}
            onMouseEnter={() => pauseToast(item.id)}
            onMouseLeave={() => resumeToast(item.id)}
            onFocus={() => pauseToast(item.id)}
            onBlur={() => resumeToast(item.id)}
            className={cn(
              'pointer-events-auto iwm-toast-card relative overflow-hidden rounded-2xl border border-border-soft bg-card/95 text-text-primary shadow-modal backdrop-blur-md dark:ring-1 dark:ring-white/10',
              item.closing ? 'iwm-toast-exit' : 'iwm-toast-enter',
            )}
          >
            <div className="flex items-start gap-3 px-4 py-3.5">
              <span
                className={cn(
                  'size-9 shrink-0 rounded-xl flex items-center justify-center',
                  TONE_ICON_STYLES[item.tone],
                )}
              >
                <ToastIcon item={item} />
              </span>

              <div className="min-w-0 flex-1 pt-0.5">
                {item.title ? (
                  <p className="text-[13px] font-bold leading-snug text-text-primary">
                    {item.title}
                  </p>
                ) : null}
                <p
                  className={
                    item.title
                      ? 'mt-0.5 text-xs font-medium leading-relaxed text-text-secondary'
                      : 'text-[13px] font-semibold leading-snug text-text-primary'
                  }
                >
                  {item.message}
                </p>
                {item.description ? (
                  <p className="mt-0.5 text-xs leading-relaxed text-text-secondary">
                    {item.description}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="Cerrar notificación"
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>

            {hasCountdown ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-surface-subtle/70"
              >
                <div
                  key={`${item.id}-${item.createdAt}`}
                  className={cn('iwm-toast-bar h-full w-full', TONE_BAR_STYLES[item.tone])}
                  style={{ animationDuration: `${item.durationMs}ms` }}
                />
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
