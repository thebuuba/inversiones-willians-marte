'use client';

import { useState } from 'react';
import { AlertTriangle, ChevronDown, ShieldAlert, ShieldCheck } from 'lucide-react';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import {
  getClientIntelligence,
  type ClientIntelligenceReport,
} from '@/lib/api/clients';
import { formatDop } from '@/lib/currency';
import { useClientCache } from '@/lib/use-client-cache';
import { cn } from '@/lib/utils';

export interface ClientCreditIntelligenceCardProps {
  clientId: number;
  variant?: 'compact' | 'full';
  onApplySuggestedAmount?: (amount: number) => void;
  defaultExpanded?: boolean;
}

const trafficLightVisuals: Record<
  ClientIntelligenceReport['trafficLight'],
  { label: string; className: string; Icon: typeof ShieldCheck }
> = {
  GREEN: {
    label: 'Aprobable',
    className: 'bg-state-success-bg text-state-success ring-state-success/20',
    Icon: ShieldCheck,
  },
  YELLOW: {
    label: 'Revisar',
    className: 'bg-state-warning-bg text-state-warning ring-state-warning/25',
    Icon: AlertTriangle,
  },
  RED: {
    label: 'Alto riesgo',
    className: 'bg-state-danger-bg text-state-danger ring-state-danger/20',
    Icon: ShieldAlert,
  },
};

function CardSkeleton({ variant }: { variant: 'compact' | 'full' }) {
  if (variant === 'full') {
    return (
      <section
        aria-busy="true"
        aria-label="Evaluando perfil crediticio"
        className="flex items-center justify-between gap-3 rounded-panel bg-card px-5 py-3.5 shadow-card dark:ring-1 dark:ring-white/5"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <SkeletonBone className="h-5 w-28" />
          <SkeletonBone className="h-7 w-24 rounded-full" />
          <SkeletonBone className="hidden h-7 w-32 rounded-full sm:block" />
        </div>
        <div className="flex items-center gap-3">
          <SkeletonBone className="hidden h-4 w-40 lg:block" />
          <SkeletonBone className="h-8 w-24 rounded-full" />
        </div>
      </section>
    );
  }

  return (
    <section
      aria-busy="true"
      aria-label="Evaluando perfil crediticio"
      className="rounded-2xl bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
    >
      <div className="flex items-center justify-between gap-3">
        <SkeletonBone className="h-7 w-28" />
        <SkeletonBone className="h-7 w-32" />
      </div>
      <SkeletonBone className="mt-4 h-4 w-3/4" />
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="space-y-2 rounded-2xl bg-surface-subtle p-4">
            <SkeletonBone className="h-3 w-24" />
            <SkeletonBone className="h-6 w-28" />
            <SkeletonBone className="h-3 w-20" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function ClientCreditIntelligenceCard({
  clientId,
  variant = 'full',
  onApplySuggestedAmount,
  defaultExpanded = false,
}: ClientCreditIntelligenceCardProps) {
  const [expandedOverrides, setExpandedOverrides] = useState<Record<number, boolean>>({});
  const { data, loading, error, retry } = useClientCache(
    `client-intelligence:${clientId}`,
    () => getClientIntelligence(clientId),
    60_000,
    'No se pudo evaluar el perfil crediticio.',
  );

  if (loading && !data) return <CardSkeleton variant={variant} />;

  if (error || !data) {
    return (
      <section
        role="alert"
        className={cn(
          'border border-state-danger/25 bg-state-danger-bg p-5 text-state-danger',
          variant === 'full' ? 'rounded-panel' : 'rounded-2xl',
        )}
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">Perfil crediticio no disponible</p>
            <p className="mt-1 text-xs leading-relaxed">
              {error || 'No se recibió información para evaluar este cliente.'}
            </p>
            <button
              type="button"
              onClick={retry}
              className="mt-3 inline-flex h-9 items-center rounded-xl bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
            >
              Reintentar
            </button>
          </div>
        </div>
      </section>
    );
  }

  const trafficLight = trafficLightVisuals[data.trafficLight];
  const TrafficIcon = trafficLight.Icon;
  const suggestedAmount = data.metrics.suggestedMaxAmount;
  const isExpanded =
    expandedOverrides[clientId] ?? (variant === 'compact' || defaultExpanded);
  const isFullCollapsed = variant === 'full' && !isExpanded;
  const onTimeSummary =
    data.metrics.onTimeRatePct === null ? 'Sin datos' : `${data.metrics.onTimeRatePct}%`;
  const alertCount = data.riskAlerts.length;
  const hasHighRiskAlert = data.riskAlerts.some((riskAlert) => riskAlert.severity === 'HIGH');

  const toggleExpanded = () => {
    setExpandedOverrides((previous) => ({ ...previous, [clientId]: !isExpanded }));
  };

  return (
    <section
      aria-label="Inteligencia crediticia del cliente"
      className={
        isFullCollapsed
          ? 'rounded-panel bg-card px-5 py-3.5 shadow-card dark:ring-1 dark:ring-white/5'
          : cn(
              'bg-card p-5 text-text-primary shadow-card dark:ring-1 dark:ring-white/5',
              variant === 'full' ? 'rounded-panel' : 'rounded-2xl',
            )
      }
    >
      {isFullCollapsed ? (
        <div className="flex items-center gap-2.5">
          <p className="shrink-0 text-sm font-bold text-text-primary">Perfil crediticio</p>
          <span
            className={cn(
              'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold ring-1 ring-inset',
              trafficLight.className,
            )}
          >
            <TrafficIcon className="size-3.5" aria-hidden="true" />
            {trafficLight.label}
          </span>
          <span className="hidden h-7 shrink-0 items-center rounded-full bg-surface-subtle px-2.5 text-xs font-bold text-text-primary tabular-nums ring-1 ring-inset ring-border-soft sm:inline-flex">
            Grado {data.grade} · {data.score}/100
          </span>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden items-center gap-3 lg:flex">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
                Puntualidad
                <span className="font-bold text-text-primary tabular-nums">{onTimeSummary}</span>
              </span>
              {suggestedAmount !== null ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
                  Máx. sugerido
                  <span className="font-bold text-primary tabular-nums">
                    {formatDop(suggestedAmount, { space: true, decimals: 0 })}
                  </span>
                </span>
              ) : null}
              {alertCount > 0 ? (
                <span
                  className={cn(
                    'inline-flex h-7 items-center rounded-full px-2.5 text-xs font-bold tabular-nums ring-1 ring-inset',
                    hasHighRiskAlert
                      ? 'bg-state-danger-bg text-state-danger ring-state-danger/20'
                      : 'bg-state-warning-bg text-state-warning ring-state-warning/25',
                  )}
                >
                  {alertCount} {alertCount === 1 ? 'alerta' : 'alertas'}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={toggleExpanded}
              aria-expanded={isExpanded}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-surface-subtle px-3 text-xs font-bold text-text-primary ring-1 ring-inset ring-border-soft transition hover:bg-primary-soft hover:text-primary"
            >
              Ver detalle
              <ChevronDown
                className={cn('size-3.5 transition-transform', isExpanded && 'rotate-180')}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-text-muted">
                Perfil crediticio
              </p>
              <p className="mt-1 text-sm font-semibold leading-relaxed text-text-secondary">
                {data.headline}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold ring-1 ring-inset',
                  trafficLight.className,
                )}
              >
                <TrafficIcon className="size-3.5" aria-hidden="true" />
                {trafficLight.label}
              </span>
              <span className="inline-flex h-8 items-center rounded-full bg-surface-subtle px-3 text-xs font-bold text-text-primary tabular-nums ring-1 ring-inset ring-border-soft">
                Grado {data.grade} · {data.score}/100
              </span>
              {variant === 'full' ? (
                <button
                  type="button"
                  onClick={toggleExpanded}
                  aria-expanded={isExpanded}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-subtle px-3 text-xs font-bold text-text-primary ring-1 ring-inset ring-border-soft transition hover:bg-primary-soft hover:text-primary"
                >
                  Ocultar
                  <ChevronDown
                    className={cn('size-3.5 transition-transform', isExpanded && 'rotate-180')}
                    aria-hidden="true"
                  />
                </button>
              ) : null}
            </div>
          </div>

          <div
            className={cn(
              'mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2',
              variant === 'full' && 'xl:grid-cols-4',
            )}
          >
        <div className="rounded-2xl bg-surface-subtle p-4">
          <p className="text-xs font-semibold text-text-muted">Exposición actual</p>
          <p className="mt-2 text-lg font-extrabold text-text-primary tabular-nums">
            {formatDop(data.metrics.currentExposure, { space: true, decimals: 0 })}
          </p>
        </div>

        <div className="rounded-2xl bg-surface-subtle p-4">
          <p className="text-xs font-semibold text-text-muted">Puntualidad</p>
          <p className="mt-2 text-lg font-extrabold text-text-primary tabular-nums">
            {data.metrics.onTimeRatePct === null
              ? 'Sin datos'
              : `${data.metrics.onTimeRatePct}%`}
          </p>
          <p className="mt-1 text-xs text-text-secondary tabular-nums">
            {data.metrics.onTimeInstallments} de {data.metrics.paidInstallments} cuotas a tiempo
          </p>
        </div>

        <div className="rounded-2xl bg-primary-soft p-4">
          <p className="text-xs font-semibold text-text-secondary">Monto máx. sugerido</p>
          <p className="mt-2 text-lg font-extrabold text-primary tabular-nums">
            {suggestedAmount === null
              ? 'Sin sugerencia'
              : formatDop(suggestedAmount, { space: true, decimals: 0 })}
          </p>
          {onApplySuggestedAmount && suggestedAmount !== null && suggestedAmount > 0 ? (
            <button
              type="button"
              onClick={() => onApplySuggestedAmount(suggestedAmount)}
              className="mt-3 inline-flex h-9 items-center rounded-full bg-action-primary px-4 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover"
            >
              Usar monto
            </button>
          ) : null}
        </div>

        <div className="rounded-2xl bg-surface-subtle p-4">
          <p className="text-xs font-semibold text-text-muted">Hábito real de pago</p>
          <p className="mt-2 text-sm font-bold leading-relaxed text-text-primary">
            {data.paymentBehavior.summary}
          </p>
          {data.paymentBehavior.typicalPayDay !== null ? (
            <p className="mt-1 text-xs text-text-secondary tabular-nums">
              Día habitual: {data.paymentBehavior.typicalPayDay}
            </p>
          ) : null}
        </div>
      </div>

      {data.riskAlerts.length > 0 ? (
        <div className="mt-5 border-t border-border-soft pt-5">
          <h3 className="text-sm font-bold text-text-primary">Alertas de riesgo / fraude</h3>
          <div className="mt-3 grid gap-2.5 md:grid-cols-2">
            {data.riskAlerts.map((riskAlert) => {
              const highSeverity = riskAlert.severity === 'HIGH';
              const RiskIcon = highSeverity ? ShieldAlert : AlertTriangle;
              return (
                <div
                  key={`${riskAlert.code}:${riskAlert.message}`}
                  className={cn(
                    'flex items-start gap-2.5 rounded-2xl border p-3 text-xs leading-relaxed',
                    highSeverity
                      ? 'border-state-danger/25 bg-state-danger-bg text-state-danger'
                      : 'border-state-warning/25 bg-state-warning-bg text-state-warning',
                  )}
                >
                  <RiskIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-extrabold">{highSeverity ? 'Riesgo alto' : 'Revisión necesaria'}</p>
                    <p className="mt-0.5 font-medium">{riskAlert.message}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
        </>
      )}
    </section>
  );
}
