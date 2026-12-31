'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { ArrowLeft, LogOut, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import {
  canAccessRoute,
  getFirstAllowedRoute,
  usePermissions,
} from '@/lib/use-permissions';

export function RoutePermissionGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { permissions, roleLabel } = usePermissions();

  if (!user || canAccessRoute(pathname, permissions, user.role)) {
    return <>{children}</>;
  }

  const fallbackRoute = getFirstAllowedRoute(permissions, user.role);
  const hasDifferentFallback = canAccessRoute(fallbackRoute, permissions, user.role) && fallbackRoute !== pathname;

  return (
    <div className="min-h-[calc(100vh-76px)] w-full bg-page px-4 py-10 sm:px-6 xl:px-8">
      <section
        role="alert"
        aria-labelledby="restricted-route-title"
        className="mx-auto flex max-w-lg flex-col items-center rounded-panel bg-card p-8 text-center shadow-card dark:ring-1 dark:ring-white/5"
      >
        <span className="flex size-16 items-center justify-center rounded-full bg-state-danger-bg text-state-danger">
          <ShieldAlert className="size-8" aria-hidden="true" />
        </span>
        <h1
          id="restricted-route-title"
          className="mt-5 text-2xl font-bold tracking-tight text-text-primary"
        >
          Acceso restringido
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-text-muted">
          Tu perfil actual (<span className="font-semibold text-text-secondary">{roleLabel}</span>) no cuenta con permiso para acceder a esta sección. Si necesitas este acceso, solicítalo al administrador del sistema.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {hasDifferentFallback ? (
            <Link
              href={fallbackRoute}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-action-primary px-6 text-sm font-semibold text-action-foreground shadow-action transition hover:bg-action-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Ir a una sección permitida
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-action-primary px-6 text-sm font-semibold text-action-foreground shadow-action transition hover:bg-action-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            >
              <LogOut className="size-4" aria-hidden="true" />
              Cerrar sesión
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
