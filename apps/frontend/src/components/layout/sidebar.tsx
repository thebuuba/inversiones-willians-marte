'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Briefcase,
  CalendarCheck,
  CalendarClock,
  Coins,
  CreditCard,
  ChevronsLeft,
  FileText,
  Home,
  Inbox,
  Landmark,
  Menu,
  ReceiptText,
  Settings,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { navItems } from '@/components/ui/visual-system';
import { NotificationCenter } from '@/components/layout/notification-center';
import { useAuth } from '@/lib/auth-context';
import { useClientCache } from '@/lib/use-client-cache';
import { prefetchRouteData } from '@/lib/route-prefetch';
import { getRequestsCount } from '@/lib/api/requests';
import { getCollectionCenter } from '@/lib/api/dashboard';

const navIconMap = {
  'bar-chart-3': BarChart3,
  briefcase: Briefcase,
  'calendar-check': CalendarCheck,
  'credit-card': CreditCard,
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
  {
    label: 'Operación',
    hrefs: ['/inicio', '/clientes', '/prestamos', '/cobranza', '/nomina', '/solicitudes'],
  },
  { label: 'Finanzas', hrefs: ['/caja', '/inversionistas', '/carteras', '/reportes'] },
  { label: 'Gestión', hrefs: ['/recibos', '/documentos', '/configuracion'] },
] as const;

interface SidebarProps {
  mobileProfile: ReactNode;
  reference?: boolean;
  collapsed: boolean;
  onCollapsedChange: () => void;
}

function getNavItem(href: string) {
  return navItems.find((item) => item.href === href);
}

export function Sidebar({
  collapsed,
  onCollapsedChange,
  mobileProfile,
  reference = false,
}: SidebarProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [mobileOpen, setMobileOpen] = useState(false);
  const { data: requestsCount } = useClientCache(
    'sidebar-requests-count',
    () => getRequestsCount('PENDING'),
    300_000,
  );
  const { data: collectionCenter } = useClientCache(
    'cobranza:center',
    getCollectionCenter,
    300_000,
  );
  const cobranzaCount = collectionCenter?.summary.overdueTotalCount ?? 0;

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
    const Icon =
      reference && href === '/prestamos'
        ? Coins
        : reference && href === '/cobranza'
          ? CalendarClock
          : reference && href === '/inversionistas'
            ? Landmark
            : navIconMap[icon];
    const active =
      pathname === href ||
      pathname.startsWith(`${href}/`) ||
      (href === '/cobranza' && pathname === '/agenda');

    return (
      <Link
        aria-label={compact ? label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group/sidebar-item relative flex items-center rounded-full transition-colors duration-150',
          compact
            ? 'mx-auto h-10 w-10 justify-center p-0'
            : 'h-9 gap-2.5 px-3 text-[13px] font-semibold',
          active
            ? 'bg-primary-soft text-primary'
            : 'text-text-secondary hover:bg-surface-subtle hover:text-text-primary',
        )}
        href={href}
        onClick={onClick}
        onFocus={() => {
          if (!active) prefetchRouteData(href, { isAdmin });
        }}
        onMouseEnter={() => {
          if (!active) prefetchRouteData(href, { isAdmin });
        }}
        prefetch={true}
      >
        <Icon
          aria-hidden="true"
          className={cn(
            'h-[18px] w-[18px] shrink-0 transition-colors duration-150',
            active ? 'text-primary' : 'text-text-muted group-hover/sidebar-item:text-text-primary',
          )}
          strokeWidth={active ? 2.15 : 1.85}
        />
        <span
          className={cn(
            'min-w-0 truncate transition-opacity duration-150',
            compact ? 'pointer-events-none absolute opacity-0' : 'opacity-100',
          )}
        >
          {label}
        </span>
        {!compact && href === '/cobranza' && cobranzaCount > 0 && (
          <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white tabular-nums">
            {cobranzaCount}
          </span>
        )}
        {!compact && href === '/solicitudes' && Boolean(requestsCount) && (
          <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white tabular-nums">
            {requestsCount}
          </span>
        )}
        {active && !compact && (
          <span
            aria-hidden="true"
            className="absolute -right-2.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-primary ring-4 ring-card"
          />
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
          compact ? 'justify-center px-3 py-6' : 'gap-2.5 px-4 pb-5 pt-6',
        )}
      >
        <Link
          href="/inicio"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-3 focus-visible:outline-none"
        >
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-[13px] font-extrabold tracking-tighter text-text-inverse shadow-action">
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 h-4 w-4 rounded-full bg-white/20"
            />
            IW
          </span>
          {!compact && (
            <span className="min-w-0">
              <span className="block whitespace-nowrap text-[14px] font-extrabold leading-tight tracking-tight text-text-primary">
                Willians Marte
              </span>
              <span className="block whitespace-nowrap text-[9.5px] font-semibold uppercase tracking-[0.13em] text-text-muted">
                INVERSIONES
              </span>
            </span>
          )}
        </Link>
      </header>

      <nav
        className={cn(
          'min-h-0 flex-1 space-y-5 pb-4',
          compact ? 'overflow-visible px-3' : 'overflow-y-auto px-2.5',
        )}
        aria-label="Navegación principal"
      >
        {navGroups.map((group, groupIndex) => (
          <section key={group.label}>
            {compact ? (
              groupIndex > 0 && <div className="mx-auto mb-3 h-px w-6 bg-border-soft" />
            ) : (
              <p className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-[0.14em] text-text-muted/75">
                {group.label}
              </p>
            )}
            <div className={reference ? 'space-y-0.5' : 'space-y-1'}>
              {(reference && groupIndex === 0
                ? ['/inicio', '/prestamos', '/clientes', '/cobranza', '/nomina', '/solicitudes']
                : reference && groupIndex === 1
                  ? ['/inversionistas', '/caja', '/carteras', '/reportes']
                  : group.hrefs
              ).map((href) => {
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

      <footer
        className={cn(
          'hidden shrink-0 border-t border-border-soft p-2.5 lg:block',
          reference && 'iwm-sidebar-footer',
        )}
      >
        <button
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
          className={cn(
            'flex h-9 w-full items-center rounded-xl text-xs font-medium text-text-muted transition hover:bg-surface-subtle hover:text-text-primary',
            compact ? 'justify-center px-0' : 'gap-2 px-2.5',
          )}
          onClick={onCollapsedChange}
          type="button"
        >
          <ChevronsLeft
            aria-hidden="true"
            className={cn('h-4 w-4 shrink-0 transition-transform', collapsed && 'rotate-180')}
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
          {mobileProfile}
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
          <aside className="relative h-dvh w-[224px] border-r border-border-soft bg-card pb-[env(safe-area-inset-bottom)]">
            {sidebarContent(false)}
          </aside>
        </div>
      )}

      <aside
        className={cn(
          'iwm-desktop-sidebar fixed left-0 top-0 z-40 hidden h-dvh overflow-visible bg-card transition-[width] duration-200 ease-out dark:border-r dark:border-border-soft lg:block',
          collapsed ? 'w-[72px]' : 'w-[216px]',
        )}
      >
        {sidebarContent(collapsed)}
      </aside>
    </>
  );
}
