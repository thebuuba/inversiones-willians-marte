import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface PanelHeaderProps {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PanelHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: PanelHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0 space-y-0.5">
        {eyebrow && (
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
            {eyebrow}
          </div>
        )}
        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-text-primary sm:text-[24px]">
          {title}
        </h1>
        {description && (
          <p className="max-w-3xl text-xs font-medium leading-5 text-text-secondary sm:text-sm">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
