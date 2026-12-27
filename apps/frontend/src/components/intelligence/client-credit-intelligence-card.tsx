'use client';

import { AlertTriangle, ShieldAlert, ShieldCheck } from 'lucide-react';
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
  return (
    <section
      aria-busy="true"
      aria-label="Evaluando perfil crediticio"
      className={cn(
        'bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5',
        variant === 'full' ? 'rounded-panel' : 'rounded-2xl',
      )}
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
}: ClientCreditIntelligenceCardProps) {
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

  return (
    <section
      aria-label="Inteligencia crediticia del cliente"
      className={cn(
        'bg-card p-5 text-text-primary shadow-card dark:ring-1 dark:ring-white/5',
        variant === 'full' ? 'rounded-panel' : 'rounded-2xl',
      )}
    >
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
              className="mt-3 inline-flex h-9 items-center rounded-full bg-primary px-4 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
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
    </section>
  );
}
