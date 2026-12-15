import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface CardHeaderVisualProps {
  icon?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  iconBg?: string;
  iconColor?: string;
}

type CardHeaderProps = Omit<HTMLAttributes<HTMLDivElement>, 'title'> & CardHeaderVisualProps;

export function Card({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-panel bg-card text-text-primary shadow-card transition-colors dark:ring-1 dark:ring-white/5',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
  icon,
  title,
  subtitle,
  iconBg,
  iconColor,
  ...props
}: CardHeaderProps) {
  return (
    <div className={cn('border-b border-border-soft px-5 py-4', className)} {...props}>
      {children ?? (
        <div className="flex items-start gap-3">
          {icon && (
            <div
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-text-primary',
                iconBg,
                iconColor,
              )}
            >
              {icon}
            </div>
          )}
          <div className="min-w-0 space-y-0.5">
            {title && (
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
                {title}
              </h2>
            )}
            {subtitle && <p className="text-xs leading-5 text-text-muted">{subtitle}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export function CardContent({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('px-5 py-4', className)} {...props}>
      {children}
    </div>
  );
}

export function MetricCard({
  title,
  value,
  subtitle,
  icon,
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: ReactNode;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-text-muted">{title}</p>
          <p className="text-[22px] font-bold leading-tight tracking-[-0.025em] text-text-primary tabular-nums">
            {value}
          </p>
          {subtitle && <p className="text-xs text-text-secondary">{subtitle}</p>}
        </div>
        {icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-text-primary">
            {icon}
          </div>
        )}
      </div>
    </Card>
  );
}
