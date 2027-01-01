'use client';

import Link from 'next/link';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import {
  BarChart3,
  Briefcase,
  CalendarCheck,
  CalendarClock,
  Coins,
  CreditCard,
  Home,
  Inbox,
  Landmark,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Settings,
  TrendingUp,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { actionMotionClass, navItems } from '@/components/ui/visual-system';
import { NotificationCenter } from '@/components/layout/notification-center';
import { useAuth } from '@/lib/auth-context';
import { usePermissions } from '@/lib/use-permissions';
import { useClientCache } from '@/lib/use-client-cache';
import { prefetchRouteData } from '@/lib/route-prefetch';
import { getRequestsCount } from '@/lib/api/requests';
import { getCollectionCount } from '@/lib/api/dashboard';

const navIconMap = {
  'bar-chart-3': BarChart3,
  briefcase: Briefcase,
  'calendar-check': CalendarCheck,
  'credit-card': CreditCard,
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
  { label: 'Gestión', hrefs: ['/recibos', '/configuracion'] },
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
  const { isAdmin, permissions, can, canAny } = usePermissions();
  const canViewRequests = can('requests.view');
  const canViewCollections = can('collections.view');
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => {
    if (!mobileOpen) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => { if (desktop.matches) setMobileOpen(false); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [mobileOpen]);
  const { data: requestsCount } = useClientCache(
    canViewRequests ? 'sidebar-requests-count' : 'sidebar-requests-count-disabled',
    canViewRequests ? () => getRequestsCount('PENDING') : async () => 0,
    300_000,
  );
  const { data: collectionCount } = useClientCache(
    canViewCollections ? 'sidebar-collection-count' : 'sidebar-collection-count-disabled',
    canViewCollections
      ? getCollectionCount
      : async () => ({
          overdueLoansCount: 0,
          overdueInvestmentsCount: 0,
          overdueTotalCount: 0,
        }),
    120_000,
  );
  const cobranzaCount = canViewCollections ? (collectionCount?.overdueTotalCount ?? 0) : 0;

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
    const tooltipId = useId();
    const pendingCount = href === '/cobranza' ? cobranzaCount : href === '/solicitudes' ? (requestsCount ?? 0) : 0;
    const accessibleLabel = pendingCount > 0 ? `${label}, ${pendingCount} pendientes` : label;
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
    const showCobranzaBadge = !compact && href === '/cobranza' && cobranzaCount > 0;
    const showRequestsBadge = !compact && href === '/solicitudes' && Boolean(requestsCount);

    const showCompactBadgeDot = compact && pendingCount > 0;
    const badgeClass = cn(
      'ml-auto flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums',
      active ? 'bg-white text-primary' : 'bg-rose-500 text-white',
    );

    return (
      <Link
        aria-label={compact ? accessibleLabel : undefined}
        aria-describedby={compact ? tooltipId : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group/sidebar-item relative flex items-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 motion-reduce:transition-none',
          compact
            ? 'mx-auto size-10 justify-center p-0'
            : 'h-10 gap-2.5 px-3 text-[13px]',
          active
            ? 'bg-action-primary font-bold text-action-foreground shadow-sm shadow-emerald-500/25'
            : 'font-medium text-text-secondary hover:bg-surface-subtle hover:text-text-primary',
        )}
        href={href}
        onClick={onClick}
        onFocus={() => {
          if (!active) prefetchRouteData(href, { isAdmin, permissions, role: user?.role });
        }}
        onMouseEnter={() => {
          if (!active) prefetchRouteData(href, { isAdmin, permissions, role: user?.role });
        }}
        prefetch={true}
      >
        <Icon
          aria-hidden="true"
          className={cn(
            'size-[18px] shrink-0 transition-colors duration-150 motion-reduce:transition-none',
            active ? 'text-action-foreground' : 'text-text-muted group-hover/sidebar-item:text-text-primary',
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
        {showCobranzaBadge && (
          <span className={badgeClass}>
            {cobranzaCount}
          </span>
        )}
        {showRequestsBadge && (
          <span className={badgeClass}>
            {requestsCount}
          </span>
        )}
        {showCompactBadgeDot && (
          <span
            aria-hidden="true"
            className="absolute right-1.5 top-1.5 size-2 rounded-full bg-rose-500 ring-2 ring-card"
          />
        )}
        {compact && (
          <span id={tooltipId} role="tooltip" className="pointer-events-none absolute left-[calc(100%+10px)] z-50 -translate-x-1 whitespace-nowrap rounded-lg border border-border-soft bg-surface-elevated px-2.5 py-1.5 text-xs font-semibold text-text-primary opacity-0 shadow-card transition duration-100 ease-out group-hover/sidebar-item:translate-x-0 group-hover/sidebar-item:opacity-100 group-focus-visible/sidebar-item:translate-x-0 group-focus-visible/sidebar-item:opacity-100 motion-reduce:translate-x-0 motion-reduce:transition-none">
            {accessibleLabel}
          </span>
        )}
      </Link>
    );
  }

  const sidebarContent = (compact = false, mobile = false) => (
    <div className="flex h-full flex-col bg-card font-sans text-text-primary">
      <header
        className={cn(
          'flex shrink-0 items-center border-b border-border-soft/60',
          compact ? 'flex-col gap-3 px-3 pb-4 pt-4' : 'justify-between gap-2 px-4 pb-4 pt-4',
        )}
      >
        <Link
          href="/inicio"
          onClick={() => setMobileOpen(false)}
          className={cn("flex min-w-0 items-center gap-2.5 rounded-xl", actionMotionClass)}
          aria-label={compact ? "Willians Marte · Inicio" : undefined}
        >
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[11px] bg-gradient-to-br from-[#10B981] via-[#0A996C] to-[#047857] text-action-foreground shadow-action">
            <svg
              aria-hidden="true"
              className="size-6"
              viewBox="0 0 64 64"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M12 24.5 L20.5 46 L29.5 26.5 L38.5 46 L49 20.5"
                stroke="currentColor"
                strokeWidth="6.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M41.5 19.2 L51.5 15 L54.6 25.2"
                stroke="currentColor"
                strokeWidth="5.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          {!compact && (
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-extrabold leading-tight tracking-tight text-text-primary">
                Willians Marte
              </span>
              <span className="block truncate text-[9px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                INVERSIONES
              </span>
            </span>
          )}
        </Link>
        {mobile ? (
          <Dialog.Close aria-label="Cerrar menú" className={cn('flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary', actionMotionClass)}>
            <X className="size-5" aria-hidden="true" />
          </Dialog.Close>
        ) : <button
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
          className={cn("hidden size-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-muted hover:bg-primary-soft hover:text-primary lg:inline-flex", actionMotionClass)}
          onClick={onCollapsedChange}
          type="button"
        >
          {collapsed ? (
            <PanelLeftOpen aria-hidden="true" className="h-[17px] w-[17px]" />
          ) : (
            <PanelLeftClose aria-hidden="true" className="h-[17px] w-[17px]" />
          )}
        </button>}
      </header>

      <nav
        className={cn(
          'min-h-0 flex-1 space-y-4 py-4',
          compact ? 'overflow-visible px-3' : 'overflow-y-auto px-3',
        )}
        aria-label="Navegación principal"
      >
        {navGroups
          .map((group, groupIndex) => {
            const hrefs =
              reference && groupIndex === 0
                ? ['/inicio', '/prestamos', '/clientes', '/cobranza', '/nomina', '/solicitudes']
                : reference && groupIndex === 1
                  ? ['/inversionistas', '/caja', '/carteras', '/reportes']
                  : group.hrefs;
            const visibleItems = hrefs
              .map((href) => getNavItem(href))
              .filter((item): item is (typeof navItems)[number] =>
                Boolean(item && canAny(item.requiredAnyPermissions)),
              );
            return { label: group.label, visibleItems };
          })
          .filter((group) => group.visibleItems.length > 0)
          .map((group, visibleIndex) => (
            <section key={group.label}>
              {compact ? (
                visibleIndex > 0 && <div className="mx-auto mb-3 h-px w-6 bg-border-soft" />
              ) : (
                <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-text-muted/70">
                  {group.label}
                </p>
              )}
              <div className="space-y-0.5">
                {group.visibleItems.map((item) => (
                  <NavLink
                    key={item.href}
                    compact={compact}
                    href={item.href}
                    icon={item.icon}
                    label={item.label}
                    onClick={() => setMobileOpen(false)}
                  />
                ))}
              </div>
            </section>
          ))}
      </nav>
    </div>
  );

  return (
    <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
      <div className="iwm-mobile-topbar fixed inset-x-0 top-0 z-40 flex h-[calc(4rem+env(safe-area-inset-top))] items-end justify-between border-b border-border-soft bg-card px-4 pb-2.5 pt-[env(safe-area-inset-top)] text-text-primary lg:hidden">
        <Link href="/inicio" className="flex items-center gap-2.5">
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[11px] bg-gradient-to-br from-[#10B981] via-[#0A996C] to-[#047857] text-action-foreground shadow-action">
            <svg
              aria-hidden="true"
              className="size-6"
              viewBox="0 0 64 64"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M12 24.5 L20.5 46 L29.5 26.5 L38.5 46 L49 20.5"
                stroke="currentColor"
                strokeWidth="6.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M41.5 19.2 L51.5 15 L54.6 25.2"
                stroke="currentColor"
                strokeWidth="5.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <div>
            <p className="text-sm font-extrabold leading-tight tracking-[-0.02em]">IWM</p>
            <p className="text-xs leading-tight text-text-muted">Willians Marte</p>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          <NotificationCenter />
          {mobileProfile}
          <Dialog.Trigger asChild>
          <button
            aria-label="Abrir menú"
            className={cn("flex size-10 items-center justify-center rounded-full bg-surface-subtle text-text-secondary hover:text-text-primary", actionMotionClass)}
            type="button"
          >
            <Menu className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </button>
          </Dialog.Trigger>
        </div>
      </div>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-[1px] lg:hidden" />
        <Dialog.Content className="fixed inset-y-0 left-0 z-50 h-dvh w-[224px] max-w-[calc(100vw-2rem)] border-r border-border-soft bg-card pb-[env(safe-area-inset-bottom)] shadow-modal outline-none lg:hidden">
          <Dialog.Title className="sr-only">Menú principal</Dialog.Title>
          <Dialog.Description className="sr-only">Navegación de Inversiones Willians Marte.</Dialog.Description>
          {sidebarContent(false, true)}
        </Dialog.Content>
      </Dialog.Portal>

      <aside
        className={cn(
          'iwm-desktop-sidebar fixed left-0 top-0 z-40 hidden h-dvh overflow-visible bg-card transition-[width] duration-200 ease-out motion-reduce:transition-none dark:border-r dark:border-border-soft lg:block',
          collapsed ? 'w-[72px]' : 'w-[216px]',
        )}
      >
        {sidebarContent(collapsed)}
      </aside>
    </Dialog.Root>
  );
}
