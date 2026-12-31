'use client';

import { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import type { InvestorItem } from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { formatDop } from '@/lib/currency';
import {
  computeFundingCostSnapshot,
  type AdviceTone,
  type InvestmentOfferAdvice,
  type LoanOfferAdvice,
  type LoanPresetOption,
} from '@/lib/financial-intelligence';
import { cn } from '@/lib/utils';

const tones: Record<AdviceTone, { pill: string; text: string; tint: string; label: string }> = {
  optimal: {
    pill: 'bg-state-success-bg text-state-success',
    text: 'text-state-success',
    tint: 'border-emerald-500/20 bg-emerald-500/8',
    label: 'Saludable',
  },
  watch: {
    pill: 'bg-state-warning-bg text-state-warning',
    text: 'text-state-warning',
    tint: 'border-amber-400/30 bg-amber-400/10',
    label: 'Revisar',
  },
  danger: {
    pill: 'bg-state-danger-bg text-state-danger',
    text: 'text-state-danger',
    tint: 'border-rose-500/25 bg-rose-500/10',
    label: 'Riesgo alto',
  },
};

const frequencyUnits = { MONTHLY: 'meses', FORTNIGHTLY: 'quincenas', WEEKLY: 'semanas' };
const actionFocus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card';

export function LoanIntelligenceCard({
  advice,
  onApplyPreset,
}: {
  advice: LoanOfferAdvice;
  onApplyPreset: (preset: LoanPresetOption) => void;
}) {
  const tone = tones[advice.tone];
  const recommendedPreset = advice.presets.find((p) => p.id === 'recommended') ?? advice.presets[0];
  return (
    <AnimatePresence mode="wait">
      <motion.section
        key={`${advice.tone}:${advice.netSpreadMonthlyPct}:${advice.recommendedRate}:${advice.affordabilityWarning ? 'warn' : 'ok'}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.28, ease: 'easeOut' }}
        aria-label="Asesor financiero RD"
        className={cn('space-y-1.5 rounded-2xl border px-3.5 py-2.5 text-xs backdrop-blur-md', tone.tint)}
      >
        <div className="flex items-center gap-2">
          <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className={cn('rounded-full px-2 py-0.5 text-[10.5px] font-bold', tone.pill)}>{tone.label}</span>
          <span className={cn('ml-auto text-xs font-extrabold tabular-nums', tone.text)}>
            {advice.netSpreadMonthlyPct >= 0 ? '+' : ''}{advice.netSpreadMonthlyPct}%/mes
          </span>
        </div>
        {advice.affordabilityWarning ? (
          <p className="font-medium text-state-warning">Cuota alta para el ingreso del cliente.</p>
        ) : advice.tone === 'optimal' ? (
          <p className="text-text-secondary tabular-nums">Margen sano sobre fondeo ({advice.fundingCostMonthlyPct}%).</p>
        ) : (
          <p className="text-text-secondary tabular-nums">
            Sugerido: <strong className="font-bold text-text-primary">{advice.recommendedRate}%/mes</strong> · mín. {advice.breakEvenMonthlyPct}%
          </p>
        )}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="truncate text-[10.5px] text-text-muted tabular-nums">
            {advice.marketContextLabel.split(' · ').slice(0, 2).join(' · ')}
          </span>
          {advice.tone !== 'optimal' && recommendedPreset && (
            <button
              type="button"
              onClick={() => onApplyPreset(recommendedPreset)}
              aria-label={`Aplicar sugerencia ${recommendedPreset.rate}%, ${recommendedPreset.term} ${frequencyUnits[recommendedPreset.frequency]}`}
              className={cn('shrink-0 rounded-full bg-card/90 px-2.5 py-1 text-[10.5px] font-bold text-primary shadow-soft transition hover:bg-action-primary-hover hover:text-action-foreground tabular-nums', actionFocus)}
            >
              Usar {recommendedPreset.rate}%
            </button>
          )}
        </div>
      </motion.section>
    </AnimatePresence>
  );
}

export function InvestmentIntelligenceBanner({
  advice,
  onApplyRate,
  onSelectCutDay,
}: {
  advice: InvestmentOfferAdvice;
  onApplyRate: (rate: number) => void;
  onSelectCutDay?: (day: number) => void;
}) {
  return (
    <section aria-label="Asesor de inversión" className={cn('space-y-2.5 rounded-2xl p-3.5 text-xs', tones[advice.tone].tint)}>
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <p className="min-w-0 flex-1 font-bold text-text-primary">{advice.headline}</p>
        {advice.tone !== 'optimal' && (
          <button type="button" onClick={() => onApplyRate(advice.recommendedRate)} className={cn('rounded-full bg-card px-2.5 py-1 text-[11px] font-bold text-primary shadow-soft transition hover:bg-action-primary-hover hover:text-action-foreground tabular-nums', actionFocus)}>
            Usar {advice.recommendedRate}%
          </button>
        )}
      </div>
      <p className="leading-relaxed text-text-secondary">
        {advice.detail}{' '}
        {advice.annualDeltaVsRecommended > 0 && (
          <strong className="font-semibold tabular-nums">(+{formatDop(advice.annualDeltaVsRecommended, { space: true })}/año vs {advice.recommendedRate}%)</strong>
        )}
      </p>
      <p className="text-[11px] font-medium text-text-muted tabular-nums">{advice.bankBenchmarkLabel}</p>
      {advice.cutDayCongested && advice.cutDayLoad && onSelectCutDay && (
        <div className="space-y-2 rounded-2xl bg-state-warning-bg px-3 py-2 text-state-warning">
          <p className="leading-relaxed tabular-nums">Día {advice.cutDayLoad.day} ya concentra {formatDop(advice.cutDayLoad.monthlyAmount, { space: true })} ({advice.cutDayLoad.sharePct}% del mes). Días más livianos:</p>
          <div className="flex flex-wrap gap-2">
            {advice.suggestedCutDays.map((day) => (
              <button key={day} type="button" onClick={() => onSelectCutDay(day)} className={cn('rounded-full bg-card px-2.5 py-1 text-[11px] font-bold text-primary shadow-soft transition hover:bg-action-primary-hover hover:text-action-foreground tabular-nums', actionFocus)}>Día {day}</button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function InvestorPortfolioIntelligenceStrip({ investors }: { investors: InvestorItem[] }) {
  const snapshot = useMemo(() => computeFundingCostSnapshot(investors), [investors]);
  if (snapshot.activeInvestmentsCount === 0) return null;

  return (
    <section aria-label="Inteligencia financiera RD" className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
      <header className="flex flex-wrap items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"><Sparkles className="size-4" aria-hidden="true" /></span>
        <h2 className="text-[15px] font-bold text-text-primary">Inteligencia financiera RD</h2>
        <span className="ml-auto rounded-full bg-surface-subtle px-2.5 py-1 text-[11px] font-medium text-text-secondary tabular-nums">Bancos RD: 8%–11% anual</span>
      </header>
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="space-y-2 text-xs">
          <h3 className="font-semibold text-text-secondary">Costo efectivo del fondeo</h3>
          <p className="text-lg font-bold text-text-primary tabular-nums">{snapshot.effectiveMonthlyCostPct}%/mes <span className="text-xs font-medium text-text-muted">({snapshot.effectiveAnnualCostPct}% anual)</span></p>
          <p className="leading-relaxed text-text-muted tabular-nums">Prestar ≥ {(snapshot.effectiveMonthlyCostPct + 3).toFixed(1)}%/mes para margen sano</p>
        </div>
        <div className="space-y-2 text-xs">
          <h3 className="font-semibold text-text-secondary">Picos de liquidez del mes</h3>
          {snapshot.peakDays.length > 0 ? (
            <ul className="space-y-1.5 font-semibold text-text-primary tabular-nums">
              {snapshot.peakDays.slice(0, 2).map((load) => (
                <li key={load.day}>Día {load.day} · <ScaledMoney value={load.monthlyAmount} decimals={0} /> <span className="font-medium text-text-muted">({load.sharePct}%)</span></li>
              ))}
            </ul>
          ) : <p className="text-text-muted">Sin cortes mensuales registrados.</p>}
          {snapshot.lightestDays.length > 0 && <p className="text-text-muted tabular-nums">Días más libres: {snapshot.lightestDays.slice(0, 3).join(', ')}</p>}
        </div>
        <div className="space-y-2 text-xs">
          <h3 className="font-semibold text-text-secondary">Oportunidad de ahorro en tasas</h3>
          {snapshot.highRateCount > 0 ? (
            <>
              <p className="font-bold text-state-warning tabular-nums">{snapshot.highRateCount} acuerdos sobre 3%/mes</p>
              <p className="leading-relaxed text-text-secondary tabular-nums"><strong className="font-bold text-primary">{formatDop(snapshot.potentialMonthlySavingsAtThreePct, { space: true })}/mes</strong> de ahorro potencial al ajustar a 3%.</p>
            </>
          ) : <p className="font-semibold leading-relaxed text-state-success tabular-nums">Todas las tasas están dentro del techo saludable (≤ 3%/mes)</p>}
        </div>
      </div>
    </section>
  );
}
