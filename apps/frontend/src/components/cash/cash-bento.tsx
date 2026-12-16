import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type TagTone = 'green' | 'orange' | 'blue' | 'purple' | 'yellow' | 'gray';

const TAG_STYLES: Record<TagTone, string> = {
  green: 'bg-emerald-500/12 text-state-success',
  orange: 'bg-amber-400/20 text-amber-800 dark:text-amber-300',
  blue: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
  purple: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
  yellow: 'bg-amber-400/20 text-amber-800 dark:text-amber-300',
  gray: 'bg-surface-subtle text-text-secondary',
};

export function categoryTone(category: string): TagTone {
  const tones: Record<string, TagTone> = {
    'Pago de préstamo': 'green',
    'Entrada manual': 'green',
    Desembolso: 'orange',
    'Salida manual': 'orange',
    'Gasto operativo': 'blue',
    'Ingreso de inversionista': 'purple',
    'Pago a inversionista': 'yellow',
    'Retiro de socio': 'yellow',
  };
  return tones[category] ?? 'gray';
}

export function Tag({ label, tone }: { label: string; tone: TagTone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
        TAG_STYLES[tone],
      )}
    >
      {label}
    </span>
  );
}

export function BentoCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        'rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 transition-colors',
        className,
      )}
    >
      {children}
    </section>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('block animate-pulse rounded-xl bg-surface-subtle', className)}
    />
  );
}
