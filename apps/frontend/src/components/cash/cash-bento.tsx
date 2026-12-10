import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type TagTone = 'green' | 'orange' | 'blue' | 'purple' | 'yellow' | 'gray';

const TAG_STYLES: Record<TagTone, string> = {
  green: 'bg-primary-soft text-primary',
  orange: 'bg-state-warning-bg text-state-warning',
  blue: 'bg-state-info-bg text-state-info',
  purple: 'bg-surface-muted-ui text-text-secondary',
  yellow: 'bg-state-warning-bg text-state-warning',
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
        'rounded-[20px] border border-border-soft bg-card shadow-card transition-colors',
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
      className={cn('block animate-pulse rounded-xl bg-surface-muted-ui', className)}
    />
  );
}
