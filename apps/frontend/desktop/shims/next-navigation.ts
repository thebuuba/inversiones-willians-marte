import { startTransition, useMemo, useSyncExternalStore } from 'react';

const NAVIGATE_EVENT = 'iwm-spa-navigate';

type RoutePreloader = (href: string) => void;
let routePreloader: RoutePreloader | null = null;

export function registerRoutePreloader(fn: RoutePreloader): void {
  routePreloader = fn;
}

export function prefetchDesktopHref(href: string): void {
  if (!isBrowser() || !routePreloader) return;
  routePreloader(href);
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function getSnapshot(): string {
  if (!isBrowser()) return '/';
  return `${window.location.pathname}${window.location.search}`;
}

function getServerSnapshot(): string {
  return '/';
}

function subscribe(onStoreChange: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handleNavigate = () => {
    startTransition(() => {
      onStoreChange();
    });
  };
  window.addEventListener('popstate', onStoreChange);
  window.addEventListener(NAVIGATE_EVENT, handleNavigate);
  return () => {
    window.removeEventListener('popstate', onStoreChange);
    window.removeEventListener(NAVIGATE_EVENT, handleNavigate);
  };
}

export function navigate(href: string, options?: { replace?: boolean; scroll?: boolean }): void {
  if (!isBrowser()) return;

  const url = new URL(href, window.location.href);
  const sameOrigin =
    url.protocol === window.location.protocol && url.host === window.location.host;
  if (!sameOrigin) {
    window.location.href = href;
    return;
  }

  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  if (options?.replace) {
    window.history.replaceState(window.history.state, '', nextUrl);
  } else {
    window.history.pushState(window.history.state, '', nextUrl);
  }
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
  if (options?.scroll !== false) {
    window.scrollTo({ top: 0, left: 0 });
  }
}

export function useRouter() {
  return useMemo(
    () => ({
      push(href: string, options?: { scroll?: boolean }): void {
        navigate(href, { scroll: options?.scroll });
      },
      replace(href: string, options?: { scroll?: boolean }): void {
        navigate(href, { replace: true, scroll: options?.scroll });
      },
      back(): void {
        if (isBrowser()) window.history.back();
      },
      forward(): void {
        if (isBrowser()) window.history.forward();
      },
      refresh(): void {
        if (isBrowser()) window.dispatchEvent(new Event(NAVIGATE_EVENT));
      },
      prefetch(href: string): void {
        prefetchDesktopHref(href);
      },
    }),
    [],
  );
}

export function usePathname(): string {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const queryIndex = snapshot.indexOf('?');
  return queryIndex === -1 ? snapshot : snapshot.slice(0, queryIndex);
}

export function useSearchParams(): URLSearchParams {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const queryIndex = snapshot.indexOf('?');
  const search = queryIndex === -1 ? '' : snapshot.slice(queryIndex);
  return useMemo(() => new URLSearchParams(search), [search]);
}

export function redirect(href: string): void {
  navigate(href, { replace: true });
}
