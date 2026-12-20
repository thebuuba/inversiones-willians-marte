export type DesktopUpdateState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'up_to_date'
  | 'error'
  | 'check_error';

export interface DesktopUpdateStatus {
  state: DesktopUpdateState;
  currentVersion: string;
  version: string | null;
  notes: string | null;
  progress: number | null;
  error: string | null;
}

export const DESKTOP_UPDATE_EVENT = 'desktop://update-status';

const VALID_STATES = new Set<DesktopUpdateState>([
  'idle',
  'checking',
  'available',
  'downloading',
  'installing',
  'up_to_date',
  'error',
  'check_error',
]);

interface TauriEventPayload<T> {
  payload: T;
}

interface TauriGlobalBridge {
  core?: {
    invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
  event?: {
    listen?: <T = unknown>(
      event: string,
      handler: (event: TauriEventPayload<T>) => void,
    ) => Promise<() => void>;
  };
}

function getTauriBridge(): TauriGlobalBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { __TAURI__?: TauriGlobalBridge }).__TAURI__;
  return candidate && typeof candidate === 'object' ? candidate : null;
}

export function hasTauriUpdaterBridge(): boolean {
  return typeof getTauriBridge()?.core?.invoke === 'function';
}

function normalizeOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeDesktopUpdateStatus(raw: unknown): DesktopUpdateStatus | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (typeof data.state !== 'string' || !VALID_STATES.has(data.state as DesktopUpdateState)) {
    return null;
  }

  const currentVersion =
    typeof data.currentVersion === 'string' ? data.currentVersion.trim() : '';
  const version = normalizeOptionalString(data.version);
  const notes = normalizeOptionalString(data.notes);
  const error = normalizeOptionalString(data.error);

  let progress: number | null = null;
  if (typeof data.progress === 'number' && Number.isFinite(data.progress)) {
    progress = Math.round(Math.min(100, Math.max(0, data.progress)));
  }

  return {
    state: data.state as DesktopUpdateState,
    currentVersion,
    version,
    notes,
    progress,
    error,
  };
}

type DesktopUpdateListener = (status: DesktopUpdateStatus | null) => void;

let currentStatus: DesktopUpdateStatus | null = null;
const listeners = new Set<DesktopUpdateListener>();
let bridgeGeneration = 0;
let bridgeAttached = false;
let unlistenFn: (() => void) | null = null;

function notifyListeners(): void {
  listeners.forEach((listener) => {
    listener(currentStatus);
  });
}

function detachTauriBridge(): void {
  bridgeGeneration += 1;
  bridgeAttached = false;
  const cleanup = unlistenFn;
  unlistenFn = null;
  try {
    cleanup?.();
  } catch {
    // Ignore listener teardown failures on window close.
  }
}

function attachTauriBridge(): void {
  if (bridgeAttached) return;
  const bridge = getTauriBridge();
  const invoke = bridge?.core?.invoke;
  if (typeof invoke !== 'function') return;

  bridgeAttached = true;
  const generation = ++bridgeGeneration;

  if (typeof bridge?.event?.listen === 'function') {
    void bridge.event
      .listen<unknown>(DESKTOP_UPDATE_EVENT, (event) => {
        if (generation !== bridgeGeneration) return;
        const normalized = normalizeDesktopUpdateStatus(event?.payload);
        if (normalized) {
          publishDesktopUpdateStatus(normalized);
        }
      })
      .then((unlisten) => {
        if (generation !== bridgeGeneration || listeners.size === 0) {
          try {
            unlisten();
          } catch {
            // Ignore late teardown errors.
          }
          return;
        }
        unlistenFn = unlisten;
      })
      .catch(() => {
        // Keep functioning via invoke responses if event listener registration fails.
      });
  }

  void invoke<unknown>('get_update_status')
    .then((raw) => {
      if (generation !== bridgeGeneration) return;
      const normalized = normalizeDesktopUpdateStatus(raw);
      if (normalized) {
        publishDesktopUpdateStatus(normalized);
      }
    })
    .catch(() => {
      // Ignore startup query errors while bridge warms up.
    });
}

export function getDesktopUpdateSnapshot(): DesktopUpdateStatus | null {
  return currentStatus;
}

export function publishDesktopUpdateStatus(next: DesktopUpdateStatus | null): void {
  currentStatus = next;
  notifyListeners();
}

export function subscribeDesktopUpdateStatus(listener: DesktopUpdateListener): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    attachTauriBridge();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      detachTauriBridge();
    }
  };
}

export async function checkForDesktopUpdate(
  manual = true,
): Promise<DesktopUpdateStatus | null> {
  const invoke = getTauriBridge()?.core?.invoke;
  if (typeof invoke !== 'function') return null;

  if (manual) {
    publishDesktopUpdateStatus({
      state: 'checking',
      currentVersion: currentStatus?.currentVersion ?? '',
      version: currentStatus?.version ?? null,
      notes: currentStatus?.notes ?? null,
      progress: null,
      error: null,
    });
  }

  try {
    const raw = await invoke<unknown>('check_for_update', { manual });
    const normalized = normalizeDesktopUpdateStatus(raw);
    if (normalized) {
      publishDesktopUpdateStatus(normalized);
    }
    return normalized;
  } catch (error) {
    console.error('[desktop-updater] check_for_update failed:', error);
    if (!manual) return currentStatus;
    const failed: DesktopUpdateStatus = {
      state: 'check_error',
      currentVersion: currentStatus?.currentVersion ?? '',
      version: currentStatus?.version ?? null,
      notes: currentStatus?.notes ?? null,
      progress: null,
      error: 'No se pudo consultar si hay actualizaciones disponibles. Verifica tu conexión.',
    };
    publishDesktopUpdateStatus(failed);
    return failed;
  }
}

export async function installDesktopUpdate(): Promise<DesktopUpdateStatus | null> {
  const invoke = getTauriBridge()?.core?.invoke;
  if (typeof invoke !== 'function') return null;

  try {
    const raw = await invoke<unknown>('install_update');
    const normalized = normalizeDesktopUpdateStatus(raw);
    if (normalized) {
      publishDesktopUpdateStatus(normalized);
    }
    return normalized;
  } catch (error) {
    console.error('[desktop-updater] install_update failed:', error);
    const failed: DesktopUpdateStatus = {
      state: 'error',
      currentVersion: currentStatus?.currentVersion ?? '',
      version: currentStatus?.version ?? null,
      notes: currentStatus?.notes ?? null,
      progress: null,
      error: 'No se pudo iniciar la instalación de la actualización. Inténtalo de nuevo.',
    };
    publishDesktopUpdateStatus(failed);
    return failed;
  }
}

export function resetDesktopUpdateStore(): void {
  detachTauriBridge();
  currentStatus = null;
  listeners.clear();
}
