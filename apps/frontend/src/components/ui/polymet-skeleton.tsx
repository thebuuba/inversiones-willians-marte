import { cn } from '@/lib/utils';

type SkeletonTone = 'client' | 'investor' | 'collection';
type SkeletonVariant =
  | 'dashboard'
  | 'directory'
  | 'kpi-directory'
  | 'hero-kpi-table'
  | 'cash'
  | 'reports'
  | 'cobranza'
  | 'card-grid'
  | 'detail'
  | 'form';

const heroToneClass: Record<SkeletonTone, string> = {
  client: 'iwm-client-hero-gradient shadow-card',
  investor: 'iwm-investor-hero-gradient shadow-card',
  collection: 'iwm-collection-hero-gradient shadow-card',
};

export function SkeletonBone({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('iwm-shimmer block rounded-full', className)} />;
}

export function HeroSkeletonBone({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('iwm-shimmer-hero block rounded-full', className)} />
  );
}

export function TableRowSkeleton({
  rows = 5,
  withAvatar = true,
}: {
  rows?: number;
  withAvatar?: boolean;
}) {
  return (
    <div className="divide-y divide-border-soft">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            {withAvatar && <SkeletonBone className="size-10 shrink-0 rounded-full" />}
            <div className="min-w-0 flex-1 space-y-2">
              <SkeletonBone className="h-3.5 w-44 max-w-[65%]" />
              <SkeletonBone className="h-3 w-32 max-w-[45%]" />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <SkeletonBone className="hidden h-3.5 w-24 sm:block" />
            <SkeletonBone className="h-6 w-20 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function PlainHeaderSkeleton() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 py-2">
      <SkeletonBone className="h-8 w-40" />
      <SkeletonBone className="h-10 w-36" />
    </div>
  );
}

function HeroCardSkeleton({ tone, compact = false, metrics = false }: { tone: SkeletonTone; compact?: boolean; metrics?: boolean }) {
  return (
    <div className={cn('rounded-panel p-6', heroToneClass[tone])}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-3">
          <HeroSkeletonBone className="h-7 w-44" />
          {!compact && <HeroSkeletonBone className="h-3.5 w-36" />}
        </div>
        <HeroSkeletonBone className="h-10 w-32" />
      </div>
      {metrics ? (
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-text-inverse/15 pt-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="space-y-2 rounded-2xl bg-text-inverse/10 p-3">
              <HeroSkeletonBone className="h-3 w-16" />
              <HeroSkeletonBone className="h-6 w-20" />
            </div>
          ))}
        </div>
      ) : !compact && (
        <div className="mt-6 space-y-4">
          <HeroSkeletonBone className="h-10 w-44" />
          <HeroSkeletonBone className="h-3 w-32" />
          <HeroSkeletonBone className="h-16 w-full rounded-2xl" />
        </div>
      )}
    </div>
  );
}

function KpiCards({ count = 4, className }: { count?: number; className: string }) {
  return (
    <div className={cn('grid', className)}>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="min-w-0 space-y-3 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <div className="flex items-center justify-between gap-2">
            <SkeletonBone className="h-3 w-24 max-w-full" />
            <SkeletonBone className="size-8 shrink-0" />
          </div>
          <SkeletonBone className="h-7 w-28 max-w-full" />
          <SkeletonBone className="h-3 w-20" />
        </div>
      ))}
    </div>
  );
}

function TableCardSkeleton() {
  return (
    <div className="min-w-0 overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft p-5">
        <div className="flex gap-2">
          <SkeletonBone className="h-8 w-20" />
          <SkeletonBone className="h-8 w-20" />
        </div>
        <SkeletonBone className="h-9 w-48 max-w-full" />
      </div>
      <TableRowSkeleton />
    </div>
  );
}

function SummaryCardSkeleton() {
  return (
    <div className="space-y-5 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
      <SkeletonBone className="h-4 w-36" />
      <SkeletonBone className="h-8 w-40" />
      <div className="space-y-4 border-t border-border-soft pt-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="flex items-center justify-between gap-3">
            <SkeletonBone className="h-3 w-24" />
            <SkeletonBone className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

function ChartSkeleton({ donut = false }: { donut?: boolean }) {
  return (
    <div className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
      <div className="flex items-center justify-between gap-3">
        <SkeletonBone className="h-4 w-36" />
        <SkeletonBone className="h-7 w-20" />
      </div>
      {donut ? (
        <div className="mt-6 flex min-h-44 flex-wrap items-center justify-center gap-6">
          <div className="relative size-36 shrink-0">
            <SkeletonBone className="size-full" />
            <span aria-hidden="true" className="absolute inset-6 rounded-full bg-card" />
          </div>
          <div className="space-y-4">
            <SkeletonBone className="h-3 w-24" />
            <SkeletonBone className="h-3 w-20" />
            <SkeletonBone className="h-3 w-24" />
          </div>
        </div>
      ) : (
        <div className="mt-6 flex h-44 items-end gap-3 border-b border-border-soft px-2">
          {['h-[52%]', 'h-[74%]', 'h-[42%]', 'h-[88%]', 'h-[65%]', 'h-[92%]', 'h-[58%]'].map((height, index) => (
            <SkeletonBone key={index} className={cn('flex-1 rounded-t-xl rounded-b-md', height)} />
          ))}
        </div>
      )}
    </div>
  );
}

export function PagePanelSkeleton({
  variant = 'directory',
  tone = 'client',
  label = 'Cargando contenido',
  embedded = false,
}: {
  variant?: SkeletonVariant;
  tone?: SkeletonTone;
  label?: string;
  embedded?: boolean;
}) {
  const containerClass = embedded
    ? 'w-full space-y-4 font-sans'
    : 'min-h-screen w-full space-y-5 bg-page px-4 pb-10 pt-2 font-sans sm:px-6 xl:px-8';

  if (variant === 'dashboard') {
    return (
      <div role="status" aria-busy="true" aria-label={label} className={containerClass}>
        <span className="sr-only">{label}...</span>
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-6">
            <SkeletonBone className="h-8 w-44" />
            <KpiCards count={3} className="grid-cols-1 gap-4 sm:grid-cols-3" />
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <ChartSkeleton donut />
              <HeroCardSkeleton tone="investor" />
            </div>
            <ChartSkeleton />
          </div>
          <div className="min-w-0 space-y-6">
            <HeroCardSkeleton tone="client" />
            <div className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
              <div className="space-y-4 p-5">
                <SkeletonBone className="h-4 w-36" />
                <SkeletonBone className="h-8 w-40" />
                <SkeletonBone className="h-10 w-full" />
              </div>
              <TableRowSkeleton rows={4} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'kpi-directory' || variant === 'hero-kpi-table') {
    return (
      <div role="status" aria-busy="true" aria-label={label} className={containerClass}>
        <span className="sr-only">{label}...</span>
        {variant === 'kpi-directory' ? <PlainHeaderSkeleton /> : <HeroCardSkeleton tone={tone} compact />}
        <KpiCards className={variant === 'kpi-directory' ? 'grid-cols-2 gap-4 xl:grid-cols-4' : 'grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4'} />
        <TableCardSkeleton />
      </div>
    );
  }

  if (variant === 'cash') {
    return (
      <div role="status" aria-busy="true" aria-label={label} className={containerClass}>
        <span className="sr-only">{label}...</span>
        <HeroCardSkeleton tone={tone} />
        <KpiCards className="grid-cols-2 gap-4 xl:grid-cols-4" />
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <TableCardSkeleton />
          <div className="space-y-6">
            <SummaryCardSkeleton />
            <SummaryCardSkeleton />
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'reports') {
    return (
      <div role="status" aria-busy="true" aria-label={label} className={containerClass}>
        <span className="sr-only">{label}...</span>
        <HeroCardSkeleton tone={tone} metrics />
        <KpiCards className="grid-cols-2 gap-4 xl:grid-cols-4" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7"><ChartSkeleton /></div>
          <div className="min-w-0 lg:col-span-5"><ChartSkeleton donut /></div>
        </div>
        <ChartSkeleton />
      </div>
    );
  }

  if (variant === 'cobranza') {
    return (
      <div role="status" aria-busy="true" aria-label={label} className={containerClass}>
        <span className="sr-only">{label}...</span>
        <PlainHeaderSkeleton />
        <div className="flex flex-wrap gap-2">
          <SkeletonBone className="h-9 w-28" />
          <SkeletonBone className="h-9 w-28" />
          <SkeletonBone className="h-9 w-24" />
        </div>
        <div className="overflow-x-auto rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <div className="grid min-w-[560px] grid-cols-7 gap-3">
            {Array.from({ length: 7 }).map((_, index) => (
              <div key={index} className="space-y-3 rounded-2xl bg-surface-subtle p-3">
                <SkeletonBone className="h-3 w-10" />
                <SkeletonBone className="h-7 w-10" />
                <SkeletonBone className="h-3 w-full" />
              </div>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <TableCardSkeleton />
          <ChartSkeleton donut />
        </div>
      </div>
    );
  }

  if (variant === 'card-grid') {
    return (
      <div role="status" aria-busy="true" aria-label={label} className={containerClass}>
        <span className="sr-only">{label}...</span>
        <HeroCardSkeleton tone={tone} metrics />
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="space-y-5 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
              <div className="flex items-center justify-between gap-3">
                <SkeletonBone className="size-11 shrink-0" />
                <SkeletonBone className="h-6 w-20" />
              </div>
              <SkeletonBone className="h-5 w-40" />
              <SkeletonBone className="h-8 w-32" />
              <SkeletonBone className="h-3 w-full" />
              <div className="flex justify-between gap-3 border-t border-border-soft pt-4">
                <SkeletonBone className="h-4 w-24" />
                <SkeletonBone className="h-8 w-24" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'form') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className={containerClass}
      >
        <span className="sr-only">{label}...</span>
        {!embedded && (
          <div className="flex items-center justify-between gap-4 py-2">
            <div className="flex items-center gap-3">
              <SkeletonBone className="h-9 w-24" />
              <SkeletonBone className="h-7 w-44" />
            </div>
          </div>
        )}
        <div className={embedded ? 'space-y-4' : 'grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]'}>
          <div className="space-y-4">
            <div className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
              <SkeletonBone className="h-4 w-40" />
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="space-y-2">
                    <SkeletonBone className="h-3 w-24" />
                    <SkeletonBone className="h-11 w-full rounded-2xl" />
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
              <SkeletonBone className="h-4 w-36" />
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <SkeletonBone className="h-11 w-full rounded-2xl" />
                <SkeletonBone className="h-11 w-full rounded-2xl" />
              </div>
            </div>
          </div>
          {!embedded && (
            <div className="space-y-4">
              <div className={cn('rounded-panel p-5', heroToneClass[tone])}>
                <HeroSkeletonBone className="h-3.5 w-28" />
                <HeroSkeletonBone className="mt-3 h-9 w-40" />
                <div className="mt-5 space-y-2.5 border-t border-text-inverse/15 pt-4">
                  <HeroSkeletonBone className="h-3.5 w-full" />
                  <HeroSkeletonBone className="h-3.5 w-4/5" />
                </div>
              </div>
              <div className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
                <SkeletonBone className="h-11 w-full rounded-full" />
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const isDetail = variant === 'detail';

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={containerClass}
    >
      <span className="sr-only">{label}...</span>
      {isDetail && (
        <div className="flex items-center gap-2 py-1">
          <SkeletonBone className="h-7 w-24" />
        </div>
      )}
      <div className={cn('rounded-panel p-6', heroToneClass[tone])}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {isDetail && <HeroSkeletonBone className="size-13 shrink-0 rounded-[18px]" />}
            <div className="space-y-2">
              <HeroSkeletonBone className="h-6 w-48" />
              <HeroSkeletonBone className="h-3.5 w-36" />
            </div>
          </div>
          <div className="flex gap-2">
            <HeroSkeletonBone className="h-9 w-28" />
            <HeroSkeletonBone className="h-9 w-32" />
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-text-inverse/15 pt-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="space-y-2 rounded-2xl bg-text-inverse/10 p-3">
              <HeroSkeletonBone className="h-3 w-20" />
              <HeroSkeletonBone className="h-5 w-24" />
            </div>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft px-5 py-4">
          <div className="flex gap-2">
            <SkeletonBone className="h-8 w-24" />
            <SkeletonBone className="h-8 w-24" />
            <SkeletonBone className="h-8 w-20" />
          </div>
          <SkeletonBone className="h-9 w-48" />
        </div>
        <TableRowSkeleton rows={isDetail ? 4 : 5} />
      </div>
    </div>
  );
}
