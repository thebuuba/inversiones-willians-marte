import {
  forwardRef,
  type AnchorHTMLAttributes,
  type FocusEvent,
  type MouseEvent,
} from 'react';
import { navigate, prefetchDesktopHref } from './next-navigation.ts';

export type LinkHref =
  | string
  | {
      pathname?: string;
      query?: Record<string, string | number | boolean | null | undefined>;
      hash?: string;
    };

export type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: LinkHref;
  replace?: boolean;
  scroll?: boolean;
  prefetch?: boolean;
};

const EXTERNAL_SCHEME = /^(?:https?:|mailto:|tel:)/i;
const NON_HTTP_SCHEME = /^(?:mailto:|tel:)/i;

function formatHref(href: LinkHref): string {
  if (typeof href === 'string') return href;

  const pathname = href.pathname ?? '';
  let query = '';
  if (href.query) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(href.query)) {
      if (value === null || value === undefined) continue;
      params.set(key, String(value));
    }
    const serialized = params.toString();
    if (serialized) query = `?${serialized}`;
  }

  const hash = href.hash
    ? href.hash.startsWith('#')
      ? href.hash
      : `#${href.hash}`
    : '';

  return `${pathname}${query}${hash}`;
}

function isExternalHref(href: string): boolean {
  if (!EXTERNAL_SCHEME.test(href)) return false;
  if (NON_HTTP_SCHEME.test(href)) return true;
  if (typeof window === 'undefined') return true;
  try {
    return new URL(href, window.location.href).origin !== window.location.origin;
  } catch {
    return true;
  }
}

const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  {
    href,
    replace = false,
    scroll,
    prefetch,
    onClick,
    onMouseEnter,
    onFocus,
    target,
    ...anchorProps
  },
  ref,
) {
  const resolvedHref = formatHref(href);

  function maybePrefetch() {
    if (prefetch !== false && !isExternalHref(resolvedHref)) {
      prefetchDesktopHref(resolvedHref);
    }
  }

  function handleMouseEnter(event: MouseEvent<HTMLAnchorElement>) {
    onMouseEnter?.(event);
    maybePrefetch();
  }

  function handleFocus(event: FocusEvent<HTMLAnchorElement>) {
    onFocus?.(event);
    maybePrefetch();
  }

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0 ||
      Boolean(target && target !== '_self') ||
      isExternalHref(resolvedHref)
    ) {
      return;
    }
    event.preventDefault();
    navigate(resolvedHref, { replace, scroll });
  }

  return (
    <a
      ref={ref}
      href={resolvedHref}
      target={target}
      onClick={handleClick}
      onMouseEnter={handleMouseEnter}
      onFocus={handleFocus}
      {...anchorProps}
    />
  );
});

export default Link;
