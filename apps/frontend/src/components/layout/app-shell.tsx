'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { HandCoins, Moon, Sun } from 'lucide-react';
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

  useEffect(() => {
    if (!isAuthenticated || isPublicRoute || isPublicRoutePrefix) return;
    function handleCollectShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        router.push('/prestamos/cobrar');
      }
    }
    document.addEventListener('keydown', handleCollectShortcut);
    return () => document.removeEventListener('keydown', handleCollectShortcut);
  }, [isAuthenticated, isPublicRoute, isPublicRoutePrefix, router]);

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

  const todayFormatted = new Intl.DateTimeFormat('es-DO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  return (
    <>
      <Sidebar collapsed={sidebarCollapsed} onCollapsedChange={toggleSidebarCollapsed} />
      <header
        className={`fixed right-0 top-0 z-30 hidden h-[76px] items-center bg-page/90 px-6 backdrop-blur-md transition-[left] duration-200 ease-out lg:flex xl:px-8 ${
          sidebarCollapsed ? 'left-[72px]' : 'left-[256px]'
        }`}
      >
        <div className="flex w-full items-center justify-between gap-4">
          <GlobalSearch />

          <div className="flex items-center gap-2">
            <span className="mr-2 hidden text-xs font-medium capitalize text-text-muted xl:inline-block">
              {todayFormatted}
            </span>

            <Link
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary-soft px-3.5 text-sm font-semibold text-primary transition hover:bg-primary-border/60"
              href="/prestamos/cobrar"
            >
              <HandCoins className="h-4 w-4" aria-hidden="true" />
              Cobrar
              <kbd className="hidden rounded bg-card/80 px-1.5 py-0.5 text-[10px] font-semibold text-primary/80 sm:inline-block">
                ⌘J
              </kbd>
            </Link>

            <button
              aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
              onClick={toggleTheme}
              type="button"
            >
              {theme === 'dark' ? (
                <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>

            <NotificationCenter />
          </div>
        </div>
      </header>

      <main
        className={`min-h-screen bg-page pb-[env(safe-area-inset-bottom)] pt-[calc(4rem+env(safe-area-inset-top))] transition-[margin] duration-200 ease-out lg:pt-[76px] ${
          sidebarCollapsed ? 'lg:ml-[72px]' : 'lg:ml-[256px]'
        }`}
      >
        {children}
      </main>
      <NetworkStatusBanner />
      <IosInstallHint />
    </>
  );
}
