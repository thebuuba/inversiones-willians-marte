export type ToastTone = 'success' | 'info' | 'warning' | 'error';
export type ToastIconKind = 'default' | 'printer';

export interface ToastOptions {
  id?: string;
  title?: string;
  description?: string;
  durationMs?: number;
  icon?: ToastIconKind;
}

export interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
  title?: string;
  description?: string;
  durationMs: number;
  icon: ToastIconKind;
  createdAt: number;
  closing?: boolean;
}

export const DEFAULT_TOAST_DURATIONS: Record<ToastTone, number> = {
  success: 3800,
  info: 4200,
  warning: 4800,
  error: 5500,
};

export const MAX_VISIBLE_TOASTS = 4;
const EXIT_ANIMATION_MS = 200;

type ToastListener = (items: ToastItem[]) => void;

let sequence = 1;
let toasts: ToastItem[] = [];
const listeners = new Set<ToastListener>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const remainingById = new Map<string, number>();
const startedAtById = new Map<string, number>();
const exitTimers = new Map<string, ReturnType<typeof setTimeout>>();

function emit(): void {
  const snapshot = toasts.slice();
  listeners.forEach((listener) => {
    listener(snapshot);
  });
}

function clearTimers(id: string): void {
  const active = timers.get(id);
  if (active !== undefined) {
    clearTimeout(active);
    timers.delete(id);
  }
  const exiting = exitTimers.get(id);
  if (exiting !== undefined) {
    clearTimeout(exiting);
    exitTimers.delete(id);
  }
  remainingById.delete(id);
  startedAtById.delete(id);
}

function removeImmediately(id: string): void {
  clearTimers(id);
  const next = toasts.filter((item) => item.id !== id);
  if (next.length !== toasts.length) {
    toasts = next;
    emit();
  }
}

function scheduleDismiss(id: string, durationMs: number): void {
  const existing = timers.get(id);
  if (existing !== undefined) {
    clearTimeout(existing);
    timers.delete(id);
  }
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    remainingById.delete(id);
    startedAtById.delete(id);
    return;
  }
  remainingById.set(id, durationMs);
  startedAtById.set(id, Date.now());
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      dismissToast(id);
    }, durationMs),
  );
}

export function showToast(
  tone: ToastTone,
  message: string,
  options?: ToastOptions,
): string {
  const trimmed = message.trim();
  const id = options?.id?.trim() || `toast-${sequence++}`;
  const durationMs = options?.durationMs ?? DEFAULT_TOAST_DURATIONS[tone];
  const item: ToastItem = {
    id,
    tone,
    message: trimmed,
    title: options?.title?.trim() || undefined,
    description: options?.description?.trim() || undefined,
    durationMs,
    icon: options?.icon ?? 'default',
    createdAt: Date.now(),
    closing: false,
  };

  clearTimers(id);
  const existingIndex = toasts.findIndex((entry) => entry.id === id);
  if (existingIndex >= 0) {
    const next = toasts.slice();
    next[existingIndex] = item;
    toasts = next;
  } else {
    const next = [...toasts, item];
    while (next.length > MAX_VISIBLE_TOASTS) {
      const dropped = next.shift();
      if (dropped) clearTimers(dropped.id);
    }
    toasts = next;
  }

  scheduleDismiss(id, durationMs);
  emit();
  return id;
}

export function dismissToast(id: string): void {
  const existing = toasts.find((item) => item.id === id);
  if (!existing) return;

  const active = timers.get(id);
  if (active !== undefined) {
    clearTimeout(active);
    timers.delete(id);
  }
  remainingById.delete(id);
  startedAtById.delete(id);

  if (existing.closing) return;

  toasts = toasts.map((item) => (item.id === id ? { ...item, closing: true } : item));
  emit();

  exitTimers.set(
    id,
    setTimeout(() => {
      removeImmediately(id);
    }, EXIT_ANIMATION_MS),
  );
}

export function pauseToast(id: string): void {
  const active = timers.get(id);
  if (active === undefined) return;
  clearTimeout(active);
  timers.delete(id);
  const startedAt = startedAtById.get(id) ?? Date.now();
  const previousRemaining = remainingById.get(id) ?? 0;
  const elapsed = Math.max(0, Date.now() - startedAt);
  remainingById.set(id, Math.max(600, previousRemaining - elapsed));
  startedAtById.delete(id);
}

export function resumeToast(id: string): void {
  const existing = toasts.find((item) => item.id === id);
  if (!existing || existing.closing) return;
  const remaining = remainingById.get(id);
  if (remaining === undefined || remaining <= 0) return;
  scheduleDismiss(id, remaining);
}

export function clearToasts(): void {
  for (const item of toasts) {
    clearTimers(item.id);
  }
  if (toasts.length === 0) return;
  toasts = [];
  emit();
}

export function getToastsSnapshot(): ToastItem[] {
  return toasts.slice();
}

export function subscribeToasts(listener: ToastListener): () => void {
  listeners.add(listener);
  listener(toasts.slice());
  return () => {
    listeners.delete(listener);
  };
}

export const toast = {
  show: showToast,
  success: (message: string, options?: ToastOptions) => showToast('success', message, options),
  info: (message: string, options?: ToastOptions) => showToast('info', message, options),
  warning: (message: string, options?: ToastOptions) => showToast('warning', message, options),
  error: (message: string, options?: ToastOptions) => showToast('error', message, options),
  dismiss: dismissToast,
  pause: pauseToast,
  resume: resumeToast,
  clear: clearToasts,
};
