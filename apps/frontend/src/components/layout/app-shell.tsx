'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronDown, HandCoins, LogOut, Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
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

function ProfileMenu({
  compact = false,
  sidebar = false,
}: {
  compact?: boolean;
  sidebar?: boolean;
}) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleOutsideClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  if (!user) return null;
  const name = user.name.trim() || user.username || 'Usuario';
  const role =
    user.role === 'ADMIN' ? 'Administrador' : user.role === 'COLLECTOR' ? 'Cobrador' : user.role;

  return (
    <div
      ref={containerRef}
      className={sidebar ? 'relative min-w-0 flex-1' : 'relative'}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Perfil de ${name}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'flex h-10 items-center gap-2.5 rounded-full bg-card text-left shadow-soft ring-1 ring-border-soft transition hover:bg-surface-subtle',
          compact ? 'w-10 justify-center' : 'px-2 pr-3',
          sidebar && 'h-14 w-full gap-3 rounded-2xl bg-transparent p-2.5 shadow-none ring-0',
          sidebar && compact && 'h-10 w-10 justify-center p-0',
        )}
      >
        <span
          className={cn(
            'flex shrink-0 items-center justify-center rounded-full text-xs',
            sidebar
              ? 'size-9 bg-rose-500/15 font-bold text-rose-700 dark:text-rose-300'
              : 'size-7 bg-primary-soft font-extrabold text-primary',
          )}
        >
          {name.charAt(0).toUpperCase()}
        </span>
        {!compact && (
          <>
            <span>
              {sidebar && (
                <span className="block text-[11px] font-normal leading-tight text-text-muted">
                  Bienvenido,
                </span>
              )}
              <span
                className={cn(
                  'block max-w-[120px] truncate font-bold leading-tight text-text-primary',
                  sidebar ? 'text-sm' : 'text-xs',
                )}
              >
                {name}
              </span>
              <span
                className={cn(
                  'block max-w-[120px] truncate text-[10px] font-medium leading-tight text-text-muted',
                  sidebar && 'hidden',
                )}
              >
                {role}
              </span>
            </span>
            {!sidebar && <ChevronDown className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />}
          </>
        )}
      </button>
      {open && (
        <div
          className={cn(
            'absolute z-50 w-52 rounded-2xl border border-border-soft bg-card p-1.5 shadow-modal dark:ring-1 dark:ring-white/5',
            sidebar
              ? `${compact ? 'left-0' : 'right-0'} bottom-[calc(100%+8px)]`
              : 'right-0 top-[calc(100%+8px)]',
          )}
        >
          <div className="mb-1 border-b border-border-soft px-3 py-2">
            <p className="break-words text-xs font-bold text-text-primary">{name}</p>
            <p className="truncate text-[11px] text-text-muted">{user.email || role}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-xs font-semibold text-state-danger transition hover:bg-state-danger-bg"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Cerrar sesión
          </button>
        </div>
      )}
    </div>
  );
}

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
    <div className="iwm-app-shell min-h-dvh w-full bg-page">
      <div>
        <Sidebar
          collapsed={sidebarCollapsed}
          onCollapsedChange={toggleSidebarCollapsed}
          mobileProfile={<ProfileMenu compact />}
          desktopProfile={<ProfileMenu sidebar compact={sidebarCollapsed} />}
          reference
        />
        <header
          className={`iwm-desktop-topbar fixed right-0 top-0 z-30 hidden h-[76px] items-center bg-page/90 px-6 backdrop-blur-md transition-[left] duration-200 ease-out lg:flex xl:px-8 ${
            sidebarCollapsed ? 'left-[72px]' : 'left-[256px]'
          }`}
        >
          <div className="flex w-full items-center justify-between gap-4">
            <GlobalSearch />

            <div className="flex shrink-0 items-center gap-2">
              <span className="mr-2 hidden whitespace-nowrap text-xs font-medium capitalize text-text-muted xl:inline-block">
                {todayFormatted.replace(/ de (?=\d{4})/, ' ')}
              </span>

              <Link
                className="inline-flex h-10 items-center gap-2 rounded-full bg-primary-soft px-4 text-sm font-semibold text-primary transition hover:bg-primary-border/60"
                href="/prestamos/cobrar"
              >
                <HandCoins className="h-4 w-4" aria-hidden="true" />
                Cobrar
                <kbd className="hidden rounded-full bg-card/85 px-1.5 py-0.5 text-[10px] font-semibold text-primary/80 sm:inline-block">
                  ⌘J
                </kbd>
              </Link>

              <button
                aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                className="flex h-10 w-10 items-center justify-center rounded-full text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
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
          className={`iwm-main-content min-h-screen bg-page pb-[env(safe-area-inset-bottom)] pt-[calc(4rem+env(safe-area-inset-top))] transition-[margin] duration-200 ease-out lg:pt-[76px] ${
            sidebarCollapsed ? 'lg:ml-[72px]' : 'lg:ml-[256px]'
          }`}
        >
          {children}
        </main>
      </div>
      <NetworkStatusBanner />
      <IosInstallHint />
    </div>
  );
}
