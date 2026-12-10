'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Moon, Plus, Settings, Sun } from 'lucide-react';
import { Sidebar } from '@/components/layout/sidebar';
import { NetworkStatusBanner } from '@/components/layout/network-status-banner';
import { GlobalSearch } from '@/components/layout/global-search';
import { useAuth } from '@/lib/auth-context';
import { NotificationCenter } from '@/components/layout/notification-center';
import { IosInstallHint } from '@/components/pwa/ios-install-hint';
import { parseThemePreference, type ThemePreference } from '@/lib/theme';

const publicRoutes = ['/login'];
const publicRoutePrefixes = ['/captura-documento/', '/captura-foto-cliente/'];
const SIDEBAR_COLLAPSED_KEY = 'sidebar-collapsed';

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, token, loading } = useAuth();
  const isPublicRoute = publicRoutes.includes(pathname);
  const isPublicRoutePrefix = publicRoutePrefixes.some((prefix) => pathname.startsWith(prefix));
  const isAuthenticated = Boolean(user && token);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>('light');

  useEffect(() => {
    if (loading) return;

    if (!isAuthenticated && !isPublicRoute && !isPublicRoutePrefix) {
      router.replace('/login');
      return;
    }

    if (isAuthenticated && pathname === '/login') {
      router.replace('/inicio');
    }
  }, [isAuthenticated, isPublicRoute, isPublicRoutePrefix, loading, pathname, router]);

  useEffect(() => {
    const stored = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    const storedTheme = parseThemePreference(localStorage.getItem('theme'));
    queueMicrotask(() => {
      setSidebarCollapsed(stored === 'true');
      setTheme(storedTheme);
    });
  }, []);

  function toggleSidebarCollapsed() {
    setSidebarCollapsed((collapsed) => {
      const next = !collapsed;
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      return next;
    });
  }

  function toggleTheme() {
    const next: ThemePreference = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('theme', next);
    document.documentElement.dataset.theme = next;
  }

  if (isPublicRoute || isPublicRoutePrefix) {
    return <>{children}</>;
  }

  if (loading || !isAuthenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-page text-sm font-medium text-text-muted">
        Cargando...
      </main>
    );
  }

  const roleLabel = user?.role === 'ADMIN' ? 'Administrador' : 'Cobrador';

  return (
    <>
      <Sidebar collapsed={sidebarCollapsed} onCollapsedChange={toggleSidebarCollapsed} />
      <header
        className={`fixed right-0 top-0 z-30 hidden h-[72px] items-center bg-page/90 px-6 backdrop-blur-md transition-[left] duration-200 ease-out lg:flex ${
          sidebarCollapsed ? 'left-[72px]' : 'left-[240px]'
        }`}
      >
        <div className="flex w-full items-center justify-between gap-4">
          <GlobalSearch />

          <div className="flex items-center gap-2.5">
            <NotificationCenter />

            <button
              aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-soft bg-card text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
              onClick={toggleTheme}
              type="button"
            >
              {theme === 'dark' ? (
                <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>

            <Link
              aria-label="Configuración"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-soft bg-card text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
              href="/configuracion"
            >
              <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
            </Link>

            <div className="flex h-10 items-center gap-2.5 rounded-xl border border-border-soft bg-card pl-1.5 pr-3">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-text-primary text-xs font-bold text-text-inverse"
              >
                {user?.name?.charAt(0).toUpperCase() ?? 'U'}
              </span>
              <div className="leading-tight">
                <p className="max-w-[140px] truncate text-xs font-semibold text-text-primary">
                  {user?.name ?? 'Usuario'}
                </p>
                <p className="text-[11px] text-text-muted">{roleLabel}</p>
              </div>
            </div>

            <Link
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-soft bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
              href="/prestamos/nuevo"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nuevo préstamo
            </Link>
          </div>
        </div>
      </header>

      <main
        className={`min-h-screen bg-page pb-[env(safe-area-inset-bottom)] pt-[calc(4rem+env(safe-area-inset-top))] transition-[margin] duration-200 ease-out lg:pt-[72px] ${
          sidebarCollapsed ? 'lg:ml-[72px]' : 'lg:ml-[240px]'
        }`}
      >
        {children}
      </main>
      <NetworkStatusBanner />
      <IosInstallHint />
    </>
  );
}
