'use client';

import Link from 'next/link';
import { useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  Briefcase,
  Calendar,
  ChevronsLeft,
  ChevronsUpDown,
  FileText,
  Home,
  Inbox,
  Landmark,
  LogOut,
  Menu,
  ReceiptText,
  Settings,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth-context';
import { navItems } from '@/components/ui/visual-system';
import { NotificationCenter } from '@/components/layout/notification-center';
import { useClientCache } from '@/lib/use-client-cache';
import { getRequestsCount } from '@/lib/api/requests';

const navIconMap = {
  briefcase: Briefcase,
  calendar: Calendar,
  'file-text': FileText,
  home: Home,
  inbox: Inbox,
  landmark: Landmark,
  'receipt-text': ReceiptText,
  settings: Settings,
  'trending-up': TrendingUp,
  users: Users,
  wallet: Wallet,
} satisfies Record<(typeof navItems)[number]['icon'], LucideIcon>;

const navGroups = [
  { label: 'Operación', hrefs: ['/inicio', '/clientes', '/prestamos', '/solicitudes'] },
  { label: 'Finanzas', hrefs: ['/caja', '/inversionistas', '/carteras'] },
  { label: 'Gestión', hrefs: ['/agenda', '/recibos', '/documentos', '/configuracion'] },
] as const;

interface SidebarProps {
  collapsed: boolean;
  onCollapsedChange: () => void;
}

function getNavItem(href: string) {
  return navItems.find((item) => item.href === href);
}

export function Sidebar({ collapsed, onCollapsedChange }: SidebarProps) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const { data: requestsCount } = useClientCache(
    'sidebar-requests-count',
    () => getRequestsCount('PENDING'),
    60_000,
  );
  const initial = user?.name?.charAt(0).toUpperCase() ?? 'W';

  function NavLink({
    href,
    label,
    icon,
    compact,
    onClick,
  }: {
    href: string;
    label: string;
    icon: (typeof navItems)[number]['icon'];
    compact: boolean;
    onClick?: () => void;
  }) {
    const Icon = navIconMap[icon];
    const active = pathname === href || pathname.startsWith(`${href}/`);

    return (
      <Link
        aria-label={compact ? label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group/sidebar-item relative flex items-center rounded-xl transition-colors duration-150',
          compact
            ? 'mx-auto h-10 w-10 justify-center p-0'
            : 'min-h-[42px] gap-3 px-3.5 py-2 text-[14px]',
          active
            ? 'bg-surface-subtle font-semibold text-text-primary'
            : 'font-medium text-text-secondary hover:bg-surface-subtle/70 hover:text-text-primary',
        )}
        href={href}
        onClick={onClick}
      >
        {active && !compact && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-text-primary"
          />
        )}
        <Icon
          aria-hidden="true"
          className={cn(
            'h-[18px] w-[18px] shrink-0 transition-colors duration-150',
            active ? 'text-text-primary' : 'text-text-secondary group-hover/sidebar-item:text-text-primary',
          )}
          strokeWidth={active ? 2.2 : 1.85}
        />
        <span
          className={cn(
            'min-w-0 truncate transition-opacity duration-150',
            compact ? 'pointer-events-none absolute opacity-0' : 'opacity-100',
          )}
        >
          {label}
        </span>
        {!compact && href === '/solicitudes' && Boolean(requestsCount) && (
          <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-text-primary px-1.5 text-[11px] font-semibold text-text-inverse tabular-nums">
            {requestsCount}
          </span>
        )}
        {compact && (
          <span className="pointer-events-none absolute left-[calc(100%+10px)] z-50 -translate-x-1 whitespace-nowrap rounded-lg border border-border-soft bg-surface-elevated px-2.5 py-1.5 text-xs font-semibold text-text-primary opacity-0 shadow-card transition duration-100 ease-out group-hover/sidebar-item:translate-x-0 group-hover/sidebar-item:opacity-100">
            {label}
          </span>
        )}
      </Link>
    );
  }

  const sidebarContent = (compact = false) => (
    <div className="flex h-full flex-col bg-card font-sans text-text-primary">
      <header
        className={cn(
          'flex shrink-0 items-center',
          compact ? 'justify-center px-3 py-5' : 'gap-2.5 px-5 py-5',
        )}
      >
        <Link
          href="/inicio"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 focus-visible:outline-none"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-text-primary text-text-inverse">
            <Landmark className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          {!compact && (
            <span className="min-w-0">
              <span className="block whitespace-nowrap text-[15px] font-extrabold tracking-[-0.02em] text-text-primary">
                IWM
              </span>
              <span className="block whitespace-nowrap text-[11px] font-medium text-text-muted">
                Willians Marte
              </span>
            </span>
          )}
        </Link>
      </header>

      <nav
        className={cn(
          'min-h-0 flex-1 pb-3',
          compact ? 'overflow-visible px-3' : 'overflow-y-auto px-3',
        )}
        aria-label="Navegación principal"
      >
        {navGroups.map((group, groupIndex) => (
          <section key={group.label} className={cn(groupIndex > 0 && 'mt-4')}>
            {compact ? (
              groupIndex > 0 && <div className="mx-auto mb-3 h-px w-6 bg-border-soft" />
            ) : (
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                {group.label}
              </p>
            )}
            <div className="space-y-0.5">
              {group.hrefs.map((href) => {
                const item = getNavItem(href);
                if (!item) return null;
                return (
                  <NavLink
                    key={item.href}
                    compact={compact}
                    href={item.href}
                    icon={item.icon}
                    label={item.label}
                    onClick={() => setMobileOpen(false)}
                  />
                );
              })}
            </div>
          </section>
        ))}
      </nav>

      <footer className={cn('shrink-0 space-y-2 border-t border-border-soft pt-3 pb-3', compact ? 'px-3' : 'px-3')}>
        <div className="relative">
          {profileOpen && (
            <div
              className={cn(
                'absolute z-50 rounded-xl border border-border-soft bg-card p-1.5 shadow-modal',
                compact ? 'bottom-0 left-[calc(100%+10px)] w-44' : 'bottom-12 left-0 right-0',
              )}
            >
              <button
                className="flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-state-danger"
                onClick={logout}
                type="button"
              >
                <LogOut className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                Cerrar sesión
              </button>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <button
              aria-label={compact ? `Perfil de ${user?.name ?? 'Usuario'}` : undefined}
              className={cn(
                'flex flex-1 items-center rounded-xl border border-border-soft text-left transition hover:bg-surface-subtle',
                compact ? 'h-10 justify-center p-0' : 'gap-2.5 px-2.5 py-2',
              )}
              onClick={() => setProfileOpen((open) => !open)}
              type="button"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-text-inverse">
                {initial}
              </span>
              {!compact && (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-text-primary">
                      {user?.name ?? 'Usuario'}
                    </span>
                    <span className="block truncate text-[11px] text-text-muted">
                      {user?.username ?? user?.email ?? 'cuenta'}
                    </span>
                  </span>
                  <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>

        <button
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
          className={cn(
            'hidden h-9 w-full items-center rounded-xl text-xs font-medium text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary lg:flex',
            compact ? 'justify-center px-0' : 'gap-2 px-3',
          )}
          onClick={onCollapsedChange}
          type="button"
        >
          <ChevronsLeft
            aria-hidden="true"
            className={cn('h-4 w-4 transition-transform', collapsed && 'rotate-180')}
          />
          {!compact && <span>Colapsar menú</span>}
        </button>
      </footer>
    </div>
  );

  return (
    <>
      <div className="fixed inset-x-0 top-0 z-40 flex h-[calc(4rem+env(safe-area-inset-top))] items-end justify-between border-b border-border-soft bg-card px-4 pb-2.5 pt-[env(safe-area-inset-top)] text-text-primary lg:hidden">
        <Link href="/inicio" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-text-primary text-text-inverse">
            <Landmark className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-extrabold leading-tight tracking-[-0.02em]">IWM</p>
            <p className="text-[11px] leading-tight text-text-muted">Willians Marte</p>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          <NotificationCenter />
          <button
            aria-label="Abrir menú"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-soft bg-card text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
            onClick={() => setMobileOpen(true)}
            type="button"
          >
            <Menu className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Cerrar menú"
            className="absolute inset-0 bg-black/35 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
            type="button"
          />
          <aside className="relative h-dvh w-[252px] border-r border-border-soft bg-card pb-[env(safe-area-inset-bottom)]">
            {sidebarContent(false)}
          </aside>
        </div>
      )}

      <aside
        className={cn(
          'fixed left-0 top-0 z-40 hidden h-dvh overflow-visible border-r border-border-soft bg-card transition-[width] duration-200 ease-out lg:block',
          collapsed ? 'w-[72px]' : 'w-[240px]',
        )}
      >
        {sidebarContent(collapsed)}
      </aside>
    </>
  );
}
