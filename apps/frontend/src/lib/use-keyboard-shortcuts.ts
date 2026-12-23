'use client';

import { useEffect, useRef } from 'react';
import {
  registerShortcutHandler,
  type ContextualShortcutAction,
} from './keyboard-shortcuts';

export function useShortcutAction(
  action: ContextualShortcutAction,
  handler: () => void,
  options?: { enabled?: boolean; priority?: number },
): void {
  const enabled = options?.enabled ?? true;
  const priority = options?.priority ?? 0;
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  });

  useEffect(() => {
    if (!enabled) return;
    return registerShortcutHandler(action, () => handlerRef.current(), { priority });
  }, [action, enabled, priority]);
}

export function useEscapeKey(onClose: () => void, enabled = true): void {
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      closeRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}

export function useReceiptModalShortcuts(options: {
  enabled?: boolean;
  onPrint?: () => void;
  onDownload?: () => void;
  onClose?: () => void;
}): void {
  const enabled = options.enabled ?? true;

  useShortcutAction(
    'print',
    () => {
      options.onPrint?.();
    },
    { enabled: enabled && Boolean(options.onPrint), priority: 20 },
  );

  useShortcutAction(
    'download-pdf',
    () => {
      options.onDownload?.();
    },
    { enabled: enabled && Boolean(options.onDownload), priority: 20 },
  );

  useEscapeKey(
    () => {
      options.onClose?.();
    },
    enabled && Boolean(options.onClose),
  );
}
