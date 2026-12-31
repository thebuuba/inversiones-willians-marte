'use client';

import { cn } from '@/lib/utils';

export type PunctualityGrade = 'A' | 'B' | 'C' | 'D' | 'N';

export interface PunctualityMeta {
  grade: PunctualityGrade;
  label: string;
  score: number | null;
  strokeClass: string;
  textClass: string;
  badgeClass: string;
}

export function getPunctualityMeta(score: number | null | undefined): PunctualityMeta {
  if (score == null || Number.isNaN(score)) {
    return {
      grade: 'N',
      label: 'Sin historial',
      score: null,
      strokeClass: 'stroke-text-muted/35',
      textClass: 'text-text-muted',
      badgeClass: 'bg-surface-subtle text-text-muted',
    };
  }
  const normalized = Math.max(0, Math.min(100, Math.round(score)));
  if (normalized >= 85) {
    return {
      grade: 'A',
      label: 'Excelente',
      score: normalized,
      strokeClass: 'stroke-action-primary',
      textClass: 'text-emerald-700 dark:text-emerald-400',
      badgeClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    };
  }
  if (normalized >= 65) {
    return {
      grade: 'B',
      label: 'Confiable',
      score: normalized,
      strokeClass: 'stroke-blue-500',
      textClass: 'text-blue-700 dark:text-blue-400',
      badgeClass: 'bg-blue-500/12 text-blue-700 dark:text-blue-300',
    };
  }
  if (normalized >= 45) {
    return {
      grade: 'C',
      label: 'Irregular',
      score: normalized,
      strokeClass: 'stroke-amber-500',
      textClass: 'text-amber-700 dark:text-amber-400',
      badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    };
  }
  return {
    grade: 'D',
    label: 'Riesgo',
    score: normalized,
    strokeClass: 'stroke-rose-500',
    textClass: 'text-rose-700 dark:text-rose-400',
    badgeClass: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  };
}

export function PunctualityRing({
  score,
  size = 'md',
  showLabel = false,
  className,
  appearance = 'default',
}: {
  score: number | null | undefined;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  className?: string;
  appearance?: 'default' | 'polymet';
}) {
  const meta = getPunctualityMeta(score);
  const dim = size === 'lg' ? 56 : size === 'sm' ? 32 : 36;
  const strokeWidth = size === 'lg' ? 4.5 : 3;
  const radius = appearance === 'polymet' && size === 'md' ? 15.5 : (dim - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = meta.score == null ? 0 : (meta.score / 100) * circumference;
  const dashOffset = circumference - progress;
  const titleText =
    meta.score == null ? 'Sin historial de pagos' : `Puntualidad ${meta.score}/100 · ${meta.label}`;

  return (
    <div
      className={cn(
        'inline-flex items-center',
        appearance === 'polymet' ? 'gap-2' : 'gap-2.5',
        className,
      )}
      title={titleText}
    >
      <div
        className="relative inline-flex shrink-0 items-center justify-center"
        style={{ width: dim, height: dim }}
      >
        <svg
          width={dim}
          height={dim}
          viewBox={`0 0 ${dim} ${dim}`}
          className="-rotate-90"
          aria-hidden="true"
        >
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            className={
              appearance === 'polymet'
                ? 'stroke-surface-subtle'
                : 'stroke-border-soft dark:stroke-white/10'
            }
          />
          {meta.score != null && (
            <circle
              cx={dim / 2}
              cy={dim / 2}
              r={radius}
              fill="none"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className={meta.strokeClass}
            />
          )}
        </svg>
        <span
          className={cn(
            'absolute leading-none tabular-nums',
            appearance === 'polymet' ? 'font-bold' : 'font-extrabold',
            size === 'lg' ? 'text-sm' : 'text-[11px]',
            appearance === 'polymet'
              ? meta.textClass
              : meta.score == null
                ? 'text-text-muted'
                : 'text-text-primary',
          )}
        >
          {meta.grade === 'N' ? '—' : meta.grade}
        </span>
      </div>
      {showLabel ? (
        <span
          className={cn(
            'font-semibold whitespace-nowrap',
            appearance === 'polymet'
              ? 'hidden text-[11px] text-text-muted lg:block'
              : cn('text-xs', meta.textClass),
          )}
        >
          {meta.label}
        </span>
      ) : null}
    </div>
  );
}
