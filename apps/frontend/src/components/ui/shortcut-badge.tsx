'use client';

import { useEffect, useState } from 'react';
import { formatKeyToken, isMacPlatform } from '@/lib/keyboard-shortcuts';
import { cn } from '@/lib/utils';

export type ShortcutBadgeTone =
  | 'onPrimary'
  | 'soft'
  | 'subtle'
  | 'nav'
  | 'navActive'
  | 'input';

interface ShortcutBadgeProps {
  keys: string[];
  tone?: ShortcutBadgeTone;
  sequence?: boolean;
  className?: string;
}

const toneClasses: Record<ShortcutBadgeTone, string> = {
  onPrimary: 'border-white/25 bg-white/15 text-white/95',
  soft: 'border-primary-border/70 bg-card/85 text-primary',
  subtle: 'border-border-soft bg-surface-subtle text-text-muted',
  nav: 'border-border-soft/70 bg-surface-subtle/80 text-text-muted/85',
  navActive: 'border-primary-border/60 bg-card/80 text-primary/90',
  input: 'border-border-soft bg-surface-subtle text-text-muted',
};

const PLATFORM_DEPENDENT_KEYS = new Set(['Mod', 'Alt', 'Shift', 'Enter']);

export function ShortcutBadge({
  keys,
  tone = 'subtle',
  sequence = false,
  className,
}: ShortcutBadgeProps) {
  const needsPlatform = keys.some((key) => PLATFORM_DEPENDENT_KEYS.has(key));
  const [mac, setMac] = useState(false);

  useEffect(() => {
    if (!needsPlatform) return;
    queueMicrotask(() => {
      setMac(isMacPlatform());
    });
  }, [needsPlatform]);

  const tokens = keys.map((key) => formatKeyToken(key, mac));
  const label = sequence
    ? tokens.join(' ')
    : mac && keys.length >= 2 && PLATFORM_DEPENDENT_KEYS.has(keys[0])
      ? tokens.join('')
      : tokens.join('+');

  return (
    <kbd
      aria-hidden="true"
      className={cn(
        'pointer-events-none hidden shrink-0 select-none items-center justify-center rounded-md border px-1.5 py-0.5 font-sans text-[10px] font-bold leading-none tracking-tight tabular-nums sm:inline-flex',
        toneClasses[tone],
        className,
      )}
    >
      {label}
    </kbd>
  );
}
