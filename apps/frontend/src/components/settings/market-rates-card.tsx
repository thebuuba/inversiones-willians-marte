'use client';

import { RefreshCw, TrendingUp } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { actionMotionClass } from '@/components/ui/visual-system';
import { getDrMarketRates } from '@/lib/api/settings';
import { useClientCache } from '@/lib/use-client-cache';

export function MarketRatesCard() {
  const { data, loading, error, retry } = useClientCache('settings:market-rates:v1', getDrMarketRates, 300_000);

  return (
    <Card className="rounded-panel border border-border-soft/70 bg-card p-5 sm:p-6 shadow-card dark:ring-1 dark:ring-white/5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
            <TrendingUp className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-bold text-text-primary">Tasas de referencia RD (BCRD)</h2>
              {data && (
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${data.source === 'bcrd-live' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'}`}>
                  {data.source === 'bcrd-live' ? 'En vivo · BCRD' : 'Referencia local'}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">Referencia del mercado dominicano para calibrar tasas de préstamos e inversionistas.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={retry}
          disabled={loading}
          className={`inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-sky-100 px-4 text-sm font-semibold text-sky-700 disabled:opacity-50 dark:bg-sky-500/15 dark:text-sky-300 ${actionMotionClass}`}
        >
          <RefreshCw className={`size-4 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
          Actualizar
        </button>
      </div>

      {loading && !data && (
        <div role="status" aria-label="Cargando tasas de referencia" aria-busy="true" className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="space-y-3 rounded-2xl bg-surface-subtle/60 p-4">
              <SkeletonBone className="h-3.5 w-32 max-w-full" />
              <SkeletonBone className="h-7 w-40 max-w-full" />
              <SkeletonBone className="h-3 w-24 max-w-full" />
            </div>
          ))}
        </div>
      )}

      {(error || (!loading && !data)) && (
        <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">
          <p>No pudimos actualizar las tasas de referencia. Inténtalo de nuevo.</p>
          <button type="button" onClick={retry} disabled={loading} className={`inline-flex h-11 items-center rounded-full bg-card px-4 font-semibold disabled:opacity-50 ${actionMotionClass}`}>
            Reintentar
          </button>
        </div>
      )}

      {data && (
        <dl className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <div className="min-w-0 rounded-2xl bg-emerald-50 p-4 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
            <dt className="text-xs font-semibold">Tasa de política (TPM)</dt>
            <dd className="mt-3 break-words text-xl font-bold tabular-nums">{data.tpmAnnual.toFixed(2)}% <span className="text-sm font-medium">anual</span></dd>
            <dd className="mt-2 text-xs leading-relaxed tabular-nums">{data.tpmPeriod ?? 'Período no disponible'}</dd>
          </div>
          <div className="min-w-0 rounded-2xl bg-sky-50 p-4 text-sky-900 dark:bg-sky-500/10 dark:text-sky-200">
            <dt className="text-xs font-semibold">Banca activa / pasiva</dt>
            <dd className="mt-3 break-words text-xl font-bold tabular-nums">{data.activeBankRateAnnual.toFixed(2)}% / {data.passiveBankRateAnnual.toFixed(2)}%</dd>
            <dd className="mt-2 text-xs leading-relaxed tabular-nums">Interbancaria {data.interbankRateAnnual.toFixed(2)}%</dd>
          </div>
          <div className="min-w-0 rounded-2xl bg-violet-50 p-4 text-violet-900 dark:bg-violet-500/10 dark:text-violet-200">
            <dt className="text-xs font-semibold">Dólar USD (RD$)</dt>
            <dd className="mt-3 break-words text-base font-bold tabular-nums">Compra {data.usdBuy.toFixed(2)} · Venta {data.usdSell.toFixed(2)}</dd>
            <dd className="mt-2 text-xs leading-relaxed tabular-nums">{data.exchangeRateDate ?? 'Fecha no disponible'}</dd>
          </div>
          <div className="min-w-0 rounded-2xl bg-amber-50 p-4 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
            <dt className="text-xs font-semibold">Inflación anual</dt>
            <dd className="mt-3 break-words text-xl font-bold tabular-nums">{data.inflationAnnual.toFixed(2)}%</dd>
            <dd className="mt-2 text-xs leading-relaxed tabular-nums">{data.sourceLabel}</dd>
          </div>
        </dl>
      )}
    </Card>
  );
}
