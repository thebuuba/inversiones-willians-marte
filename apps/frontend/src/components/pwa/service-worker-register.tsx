'use client';

import { useEffect } from 'react';

export function ServiceWorkerRegister() {
  useEffect(() => {
    const isDesktop =
      process.env.NEXT_PUBLIC_DESKTOP === 'true' ||
      '__TAURI_INTERNALS__' in window ||
      window.location.hostname === '127.0.0.1';

    if (process.env.NODE_ENV !== 'production' || isDesktop) {
      if ('serviceWorker' in navigator) {
        void navigator.serviceWorker
          .getRegistrations()
          .then((registrations) =>
            Promise.all(registrations.map((registration) => registration.unregister())),
          )
          .catch(() => {
            /* Cleanup may be unavailable in a restricted webview. */
          });
      }
      if ('caches' in window) {
        void caches
          .keys()
          .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
          .catch(() => {
            /* Cache access may be unavailable in a restricted webview. */
          });
      }
      return;
    }
    if (!('serviceWorker' in navigator)) return;
    if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost') return;

    navigator.serviceWorker.register('/sw.js?v=4').catch(() => {
      /* PWA still works as a regular web app if registration fails. */
    });
  }, []);

  return null;
}
