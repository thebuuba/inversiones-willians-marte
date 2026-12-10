import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Card } from './card';

interface StatCardProps {
  icon?: ReactNode;
  label: ReactNode;
  value: ReactNode;
  detail?: ReactNode;
  accentClassName?: string;
  className?: string;
}

export function StatCard({
  icon,
  label,
  value,
  detail,
  accentClassName,
  className,
}: StatCardProps) {
  return (
    <Card className={cn('p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-text-muted">{label}</p>
          <p className="text-[22px] font-bold leading-tight tracking-[-0.025em] text-text-primary tabular-nums">
            {value}
          </p>
          {detail && <p className="text-xs font-medium text-text-secondary">{detail}</p>}
        </div>
        {icon && (
          <div
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-text-primary',
              accentClassName,
            )}
          >
            {icon}
          </div>
        )}
      </div>
    </Card>
  );
}
