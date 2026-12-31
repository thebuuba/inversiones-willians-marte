'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export const polymetInputClass =
  'h-11 w-full rounded-xl border border-transparent bg-surface-subtle px-3.5 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15';

export const polymetTextareaClass =
  'min-h-[104px] w-full resize-y rounded-xl border border-transparent bg-surface-subtle px-3.5 py-3 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15';

export type PolymetIconTone = 'teal' | 'violet' | 'emerald' | 'amber' | 'rose';

const iconTones: Record<PolymetIconTone, string> = {
  teal: 'bg-primary-soft text-primary',
  violet: 'bg-violet-500/12 text-violet-600 dark:text-violet-300',
  emerald: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  amber: 'bg-amber-400/20 text-amber-800 dark:text-amber-300',
  rose: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
};

export function PolymetFormHeader({
  backHref,
  backLabel,
  title,
  actions,
}: {
  backHref: string;
  backLabel: string;
  title: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary transition hover:text-primary-hover"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        {backLabel}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-text-primary">{title}</h1>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>
    </div>
  );
}

export function PolymetFormSection({
  id,
  icon,
  tone = 'teal',
  title,
  subtitle,
  action,
  children,
  className,
}: {
  id?: string;
  icon: ReactNode;
  tone?: PolymetIconTone;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      className={cn('scroll-mt-24 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5', className)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              'flex size-10 shrink-0 items-center justify-center rounded-full',
              iconTones[tone],
            )}
            aria-hidden="true"
          >
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold tracking-tight text-text-primary">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-xs text-text-muted">{subtitle}</p> : null}
          </div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function PolymetCollapsibleSection({
  id,
  icon,
  tone = 'teal',
  title,
  subtitle,
  filled,
  defaultOpen = false,
  children,
}: {
  id?: string;
  icon: ReactNode;
  tone?: PolymetIconTone;
  title: string;
  subtitle?: string;
  filled?: boolean;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? (defaultOpen || Boolean(filled));

  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5"
    >
      <button
        type="button"
        onClick={() => setUserOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 text-left"
      >
        <span
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-full',
            iconTones[tone],
          )}
          aria-hidden="true"
        >
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold tracking-tight text-text-primary">{title}</span>
          {subtitle ? <span className="mt-0.5 block text-xs text-text-muted">{subtitle}</span> : null}
        </span>
        <span
          className={cn(
            'inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold',
            filled ? 'bg-emerald-500/12 text-state-success' : 'bg-surface-subtle text-text-muted',
          )}
        >
          {filled ? 'Completado' : 'Opcional'}
        </span>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary">
          <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </span>
      </button>
      {open && <div className="mt-5 border-t border-border-soft pt-5">{children}</div>}
    </section>
  );
}

export function PolymetField({
  label,
  htmlFor,
  required,
  helper,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  helper?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-xs font-semibold text-text-secondary">
        {label}
        {required ? (
          <span className="ml-0.5 text-state-danger" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children}
      {helper ? <p className="text-xs text-text-muted">{helper}</p> : null}
    </div>
  );
}

export function PolymetPillGroup<T extends string>({
  options,
  value,
  onChange,
  allowDeselect = false,
  ariaLabel,
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: string;
  onChange: (next: string) => void;
  allowDeselect?: boolean;
  ariaLabel?: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(active && allowDeselect ? '' : option.value)}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
              active
                ? 'bg-action-primary text-action-foreground shadow-sm'
                : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function PolymetErrorBanner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-center gap-2.5 rounded-panel border border-state-danger/25 bg-state-danger-bg px-5 py-3.5 text-sm font-medium text-state-danger"
    >
      <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
