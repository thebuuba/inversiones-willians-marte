'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Keyboard, LogOut, Moon, Settings, ShieldCheck, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Sidebar } from '@/components/layout/sidebar';
import { NetworkStatusBanner } from '@/components/layout/network-status-banner';
import { GlobalSearch } from '@/components/layout/global-search';
import { RoutePermissionGuard } from '@/components/layout/route-permission-guard';
import { useAuth } from '@/lib/auth-context';
import { usePermissions } from '@/lib/use-permissions';
import { NotificationCenter } from '@/components/layout/notification-center';
import { SyncStatusPill } from '@/components/layout/sync-status-pill';
import { DesktopUpdateBanner } from '@/components/layout/desktop-update-banner';
import { LiveSyncWatcher } from '@/components/layout/live-sync-watcher';
import { KeyboardShortcutsProvider } from '@/components/layout/keyboard-shortcuts-provider';
import { Toaster } from '@/components/ui/toaster';
import { IosInstallHint } from '@/components/pwa/ios-install-hint';
import { triggerShortcutHandler } from '@/lib/keyboard-shortcuts';
import { parseThemePreference, type ThemePreference } from '@/lib/theme';
import {
  PagePanelSkeleton,
  resolveRouteSkeleton,
  SkeletonBone,
} from '@/components/ui/polymet-skeleton';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';

const publicRoutes = ['/login', '/setup'];
const publicRoutePrefixes = [
  '/captura-documento/',
  '/captura-foto-cliente/',
  '/captura-voucher-nomina/',
];
const SIDEBAR_COLLAPSED_KEY = 'sidebar-collapsed';

function getUserInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : 'U';
}

function ProfileMenu({ compact = false }: { compact?: boolean }) {
  const { user, logout } = useAuth();
  const { roleLabel, canAny } = usePermissions();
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
  const initial = getUserInitial(name);
  const canOpenSettings = canAny(['users.manage', 'settings.manage', 'backup.manage']);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        title={name}
        aria-label={`Perfil de ${name}`}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-sm font-extrabold text-text-inverse shadow-action ring-2 ring-card transition hover:bg-primary-hover hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-page',
          compact ? 'size-9' : 'size-10',
          open && 'ring-primary/35 scale-[1.03]',
        )}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-1 -top-1 size-4 rounded-full bg-white/20"
        />
        <span className="relative z-10 leading-none">{initial}</span>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+10px)] z-50 w-64 rounded-[20px] border border-border-soft bg-card p-2 shadow-modal dark:ring-1 dark:ring-white/5"
        >
          <div className="flex items-center gap-3 rounded-xl bg-surface-subtle p-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-extrabold text-text-inverse shadow-sm">
              {initial}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold leading-tight text-text-primary">{name}</p>
              {user.email ? (
                <p className="mt-0.5 truncate text-xs text-text-muted">{user.email}</p>
              ) : null}
              <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary">
                <ShieldCheck className="size-3" aria-hidden="true" />
                {roleLabel}
              </span>
            </div>
          </div>

          <div className="mt-2 space-y-1">
            {canOpenSettings ? (
              <Link
                href="/configuracion"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
              >
                <Settings className="h-4 w-4 text-text-muted" aria-hidden="true" />
                Configuración
              </Link>
            ) : null}
            <div className="my-1 border-t border-border-soft" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                logout();
              }}
              className="flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-xs font-semibold text-state-danger transition hover:bg-state-danger-bg"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const routeSkeleton = resolveRouteSkeleton(pathname);
  const router = useRouter();
  const { user, token, loading } = useAuth();
  const { canAny } = usePermissions();
  const canGlobalSearch = canAny(['clients.view', 'loans.view', 'investors.view']);
  const isPublicRoute = publicRoutes.includes(pathname);
  const isPublicRoutePrefix = publicRoutePrefixes.some((prefix) => pathname.startsWith(prefix));
  const isAuthenticated = Boolean(user && token);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>('light');
  const todayFormatted = useMemo(
    () =>
      new Intl.DateTimeFormat('es-DO', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date()),
    [],
  );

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
      <div className="iwm-app-shell min-h-dvh w-full bg-page" aria-busy="true">
        <aside
          aria-hidden="true"
          className={cn(
            'fixed left-0 top-0 hidden h-dvh bg-card px-4 py-5 lg:block',
            sidebarCollapsed ? 'w-[72px]' : 'w-[216px]',
          )}
        >
          <div className="flex h-9 items-center gap-3">
            <SkeletonBone className="size-9 shrink-0" />
            {!sidebarCollapsed && <SkeletonBone className="h-4 w-28" />}
          </div>
          <div className="mt-8 space-y-6">
            {Array.from({ length: 3 }).map((_, groupIndex) => (
              <div key={groupIndex} className="space-y-3">
                {!sidebarCollapsed && <SkeletonBone className="mb-4 h-3 w-20" />}
                {Array.from({ length: 4 }).map((_, itemIndex) => (
                  <div key={itemIndex} className="flex h-10 items-center gap-3">
                    <SkeletonBone className="size-5 shrink-0" />
                    {!sidebarCollapsed && <SkeletonBone className="h-3.5 w-28" />}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </aside>
        <header
          aria-hidden="true"
          className={cn(
            'fixed right-0 top-0 flex h-[76px] items-center justify-between gap-4 bg-page px-4 sm:px-6 xl:px-8',
            sidebarCollapsed ? 'left-0 lg:left-[72px]' : 'left-0 lg:left-[216px]',
          )}
        >
          <SkeletonBone className="h-10 w-64 max-w-[55%]" />
          <div className="flex items-center gap-3">
            <SkeletonBone className="hidden h-3 w-32 xl:block" />
            <SkeletonBone className="size-9" />
            <SkeletonBone className="size-10 rounded-full" />
          </div>
        </header>
        <main
          className={cn(
            'min-h-screen bg-page pt-[76px]',
            sidebarCollapsed ? 'lg:ml-[72px]' : 'lg:ml-[216px]',
          )}
        >
          <PagePanelSkeleton
            variant={routeSkeleton.variant}
            tone={routeSkeleton.tone}
            label={routeSkeleton.label}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="iwm-app-shell min-h-dvh w-full bg-page">
      <div>
        <Sidebar
          collapsed={sidebarCollapsed}
          onCollapsedChange={toggleSidebarCollapsed}
          mobileProfile={<><SyncStatusPill /><ProfileMenu compact /></>}
          reference
        />
        <header
          className={`iwm-desktop-topbar fixed right-0 top-0 z-30 hidden h-[76px] items-center bg-page/90 px-6 backdrop-blur-md transition-[left] duration-200 ease-out lg:flex xl:px-8 ${
            sidebarCollapsed ? 'left-[72px]' : 'left-[216px]'
          }`}
        >
          <div className="flex w-full items-center justify-between gap-4">
            {canGlobalSearch ? <GlobalSearch /> : <div className="flex-1" />}

            <div className="flex shrink-0 items-center gap-2">
              <span className="mr-2 hidden whitespace-nowrap text-xs font-medium capitalize text-text-muted xl:inline-block">
                {todayFormatted.replace(/ de (?=\d{4})/, ' ')}
              </span>

              <SyncStatusPill />

              <button
                aria-label="Atajos de teclado"
                title="Atajos de teclado (?)"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl px-2.5 text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
                onClick={() => triggerShortcutHandler('open-shortcuts-help')}
                type="button"
              >
                <Keyboard className="h-[18px] w-[18px]" aria-hidden="true" />
                <ShortcutBadge keys={['?']} tone="subtle" />
              </button>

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
              <div className="ml-1">
                <ProfileMenu />
              </div>
            </div>
          </div>
        </header>

        <main
          className={`iwm-main-content min-h-screen bg-page pb-[env(safe-area-inset-bottom)] pt-[calc(4rem+env(safe-area-inset-top))] transition-[margin] duration-200 ease-out lg:pt-[76px] ${
            sidebarCollapsed ? 'lg:ml-[72px]' : 'lg:ml-[216px]'
          }`}
        >
          <DesktopUpdateBanner />
          <RoutePermissionGuard>{children}</RoutePermissionGuard>
        </main>
      </div>
      <NetworkStatusBanner />
      <LiveSyncWatcher />
      <KeyboardShortcutsProvider onToggleSidebar={toggleSidebarCollapsed} />
      <Toaster />
      <IosInstallHint />
    </div>
  );
}
