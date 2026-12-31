'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { TrendingUp, X } from 'lucide-react';
import type { InvestorInvestmentDetail, InvestorItem } from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { InvestmentIntelligenceBanner } from '@/components/intelligence/financial-advisor-cards';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { getNextMonthIsoDate } from '@/components/ui/date-picker.helpers';
import {
  PolymetField,
  PolymetPillGroup,
  polymetInputClass,
  polymetTextareaClass,
} from '@/components/ui/polymet-form-primitives';
import { createInvestment } from '@/lib/api/investments';
import { getInvestors } from '@/lib/api/investors';
import { getDrMarketRates, type DrMarketRates } from '@/lib/api/settings';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import { formatCurrencyInput, parseCurrencyInput } from '@/lib/currency';
import { analyzeNewInvestmentOffer, computeFundingCostSnapshot } from '@/lib/financial-intelligence';
import { getApiErrorMessage } from './investor-form.helpers';
import {
  QUICK_INVESTMENT_TERM_MONTHS,
  QUICK_INVESTMENT_TERM_OPTIONS,
  buildCreateInvestmentPayload,
  getInitialQuickInvestmentRate,
} from './quick-new-investment.helpers';

export interface QuickNewInvestmentModalProps {
  open: boolean;
  investor: InvestorItem;
  onOpenChange: (open: boolean) => void;
  onCreated: (created: InvestorInvestmentDetail, options: { openReceipt: boolean }) => void;
}

export function QuickNewInvestmentModal(props: QuickNewInvestmentModalProps) {
  return props.open ? <QuickNewInvestmentForm {...props} /> : null;
}

function QuickNewInvestmentForm({
  open,
  investor,
  onOpenChange,
  onCreated,
}: QuickNewInvestmentModalProps) {
  const [capitalInput, setCapitalInput] = useState('');
  const [rateInput, setRateInput] = useState(() => getInitialQuickInvestmentRate(investor.investments));
  const [term, setTerm] = useState('12m');
  const [startDate, setStartDate] = useState(getNextMonthIsoDate);
  const [notes, setNotes] = useState('');
  const [generateReceipt, setGenerateReceipt] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  const openingReceipt = useRef(false);
  const [funding, setFunding] = useState(() => {
    const investors = readClientCache<InvestorItem[]>('investors')?.data ?? [];
    return { investors, loading: investors.length === 0, error: false };
  });
  const [fundingAttempt, setFundingAttempt] = useState(0);
  const [marketRates, setMarketRates] = useState<DrMarketRates | null>(
    () => readClientCache<DrMarketRates>('dr-market-rates')?.data ?? null,
  );

  useEffect(() => {
    const cached = readClientCache<DrMarketRates>('dr-market-rates');
    if (cached && !cached.stale) return;

    let active = true;
    fetchClientCache('dr-market-rates', () => getDrMarketRates(), 6 * 60 * 60 * 1000)
      .then((rates) => {
        if (active) setMarketRates(rates);
      })
      .catch(() => {
        // Keep cached rates or the explicit reference context when unavailable.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const cached = readClientCache<InvestorItem[]>('investors');
    let active = true;
    const request = cached && cached.data.length > 0 && !cached.stale
      ? Promise.resolve(cached.data)
      : fetchClientCache('investors', () => getInvestors(), 60_000);
    request
      .then((investors) => {
        if (active) setFunding({ investors, loading: false, error: false });
      })
      .catch(() => {
        if (active) setFunding((previous) => ({ ...previous, loading: false, error: true }));
      });
    return () => {
      active = false;
    };
  }, [fundingAttempt]);

  const capital = parseCurrencyInput(capitalInput);
  const rate = Number(rateInput.replace(',', '.'));
  const fundingSnapshot = useMemo(
    () => funding.error && funding.investors.length === 0 ? null : computeFundingCostSnapshot(funding.investors),
    [funding.error, funding.investors],
  );
  const investmentAdvice = useMemo(
    () => analyzeNewInvestmentOffer({ capital, rate, startDate, fundingSnapshot, marketRates }),
    [capital, rate, startDate, fundingSnapshot, marketRates],
  );
  const validRate = Number.isFinite(rate) && rate > 0 && rate <= 100;
  const monthlyPreview =
    Number.isFinite(capital) && capital > 0 && validRate
      ? Number(((capital * rate) / 100).toFixed(2))
      : null;
  const termMonths = QUICK_INVESTMENT_TERM_MONTHS[term];
  const termProjection =
    termMonths != null && monthlyPreview != null ? monthlyPreview * termMonths : null;
  const activeTermLabel = QUICK_INVESTMENT_TERM_OPTIONS.find((option) => option.value === term)?.label;
  const annualRateLabel = validRate ? `${(rate * 12).toFixed(1)}%` : '—';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const result = buildCreateInvestmentPayload({ capitalInput, rateInput, startDate, term, notes });
    if (!result.ok) {
      setError(result.error);
      return;
    }

    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const created = await createInvestment(investor.id, result.payload);
      openingReceipt.current = generateReceipt;
      onCreated(created, { openReceipt: generateReceipt });
      onOpenChange(false);
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo registrar la inversión. Intenta de nuevo.'));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!busy.current) onOpenChange(nextOpen);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
        <Dialog.Content
          onEscapeKeyDown={(event) => {
            if (busy.current) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (busy.current) event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!openingReceipt.current && opener instanceof HTMLElement) opener.focus();
          }}
          className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[min(94vw,540px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-border-soft bg-card shadow-modal focus:outline-none"
        >
          <div className="iwm-investor-hero-gradient relative overflow-hidden p-5 text-white">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-12 size-36 rounded-full bg-white/10"
            />
            <div className="relative z-10 flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-white/18 text-white">
                  <TrendingUp className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <Dialog.Title className="text-lg font-extrabold tracking-tight text-white">
                    Nueva inversión
                  </Dialog.Title>
                  <Dialog.Description className="mt-0.5 truncate text-xs text-white/80">
                    Para {investor.name} · {investor.code}
                  </Dialog.Description>
                </div>
              </div>
              <Dialog.Close
                aria-label="Cerrar"
                disabled={saving}
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-50"
              >
                <X className="size-4" aria-hidden="true" />
              </Dialog.Close>
            </div>
            <div className="relative z-10 mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-white/12 px-4 py-3 backdrop-blur-xs">
              <div>
                <span className="block text-[11px] text-white/75">Rendimiento mensual</span>
                <ScaledMoney
                  value={monthlyPreview ?? 0}
                  decimals={2}
                  className="mt-0.5 block text-lg font-extrabold text-white"
                  prefixClassName="text-white/75"
                  centsClassName="text-white/75"
                />
              </div>
              <div className="text-right">
                <span className="block text-[11px] text-white/75">
                  {termProjection != null ? `Proyección (${activeTermLabel})` : 'Tasa anualizada'}
                </span>
                {termProjection != null ? (
                  <ScaledMoney
                    value={termProjection}
                    decimals={0}
                    className="mt-0.5 block text-base font-bold text-emerald-200"
                    prefixClassName="text-emerald-200/75"
                  />
                ) : (
                  <span className="mt-0.5 block text-base font-bold text-emerald-200 tabular-nums">
                    {annualRateLabel}
                  </span>
                )}
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} noValidate aria-busy={saving} className="space-y-4 p-6">
            <fieldset disabled={saving} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <PolymetField label="Capital inicial (RD$)" htmlFor="quick-inv-capital" required>
                  <div className="flex items-center rounded-xl bg-surface-subtle">
                    <span className="pl-3.5 text-xs font-semibold text-text-muted">RD$</span>
                    <input
                      id="quick-inv-capital"
                      type="text"
                      inputMode="decimal"
                      autoFocus
                      required
                      placeholder="100,000"
                      value={capitalInput}
                      onChange={(event) => setCapitalInput(formatCurrencyInput(event.target.value))}
                      className={`${polymetInputClass} min-w-0 tabular-nums`}
                    />
                  </div>
                </PolymetField>
                <PolymetField label="Tasa mensual (%)" htmlFor="quick-inv-rate" required>
                  <div className="flex items-center rounded-xl bg-surface-subtle">
                    <input
                      id="quick-inv-rate"
                      type="number"
                      step="0.1"
                      min="0.01"
                      max="100"
                      required
                      value={rateInput}
                      onChange={(event) => setRateInput(event.target.value)}
                      className={`${polymetInputClass} min-w-0 tabular-nums`}
                    />
                    <span className="pr-3.5 text-xs font-semibold text-text-muted">%</span>
                  </div>
                </PolymetField>
              </div>
              {funding.loading ? (
                <div role="status" className="h-24 animate-pulse rounded-2xl bg-surface-subtle">
                  <span className="sr-only">Cargando asesor de inversión...</span>
                </div>
              ) : (
                <InvestmentIntelligenceBanner
                  advice={investmentAdvice}
                  onApplyRate={(recommendedRate) => setRateInput(String(recommendedRate))}
                  onSelectCutDay={(day) => {
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return;
                    const [year, month] = startDate.split('-').map(Number);
                    const lastDay = new Date(year, month, 0).getDate();
                    setStartDate(`${startDate.slice(0, 7)}-${String(Math.min(day, lastDay)).padStart(2, '0')}`);
                  }}
                />
              )}
              {funding.error && (
                <p role="alert" className="rounded-2xl bg-state-warning-bg px-3.5 py-2.5 text-xs text-state-warning">
                  No se pudo actualizar el fondeo. {funding.investors.length > 0 ? 'Se usan los últimos datos disponibles.' : 'La guía de tasa usa valores de referencia; no se pudo evaluar la carga de los días.'}{' '}
                  <button type="button" className="rounded-full font-bold underline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => {
                    setFunding((previous) => ({ ...previous, loading: true, error: false }));
                    setFundingAttempt((previous) => previous + 1);
                  }}>Reintentar</button>
                </p>
              )}
              <PolymetField label="Plazo de la inversión">
                <PolymetPillGroup
                  options={QUICK_INVESTMENT_TERM_OPTIONS}
                  value={term}
                  onChange={setTerm}
                  ariaLabel="Plazo de la inversión"
                />
              </PolymetField>
              <PolymetField label="Fecha de inicio" htmlFor="quick-inv-start" required>
                <DatePickerInput id="quick-inv-start" value={startDate} onChange={setStartDate} />
              </PolymetField>
              <PolymetField label="Notas (opcional)" htmlFor="quick-inv-notes">
                <textarea
                  id="quick-inv-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  className={polymetTextareaClass}
                  rows={2}
                  placeholder="Condiciones, acuerdo o referencia..."
                />
              </PolymetField>
              <button
                type="button"
                role="switch"
                aria-checked={generateReceipt}
                aria-labelledby="quick-inv-receipt-label"
                aria-describedby="quick-inv-receipt-description"
                onClick={() => setGenerateReceipt(!generateReceipt)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl bg-surface-subtle/80 px-4 py-3 text-left transition hover:bg-surface-subtle"
              >
                <span>
                  <span id="quick-inv-receipt-label" className="block text-xs font-bold text-text-primary">
                    Generar recibo
                  </span>
                  <span id="quick-inv-receipt-description" className="block text-[11px] text-text-muted">
                    Abrir el recibo de recepción de capital al guardar.
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors ${generateReceipt ? 'bg-action-primary' : 'bg-border-strong-ui'}`}
                >
                  <span
                    className={`size-5 rounded-full bg-white shadow-sm transition-transform ${generateReceipt ? 'translate-x-4' : 'translate-x-0'}`}
                  />
                </span>
              </button>
            </fieldset>
            {error && (
              <div role="alert" className="rounded-2xl bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger">
                {error}
              </div>
            )}
            <div className="flex items-center justify-end gap-2.5 border-t border-border-soft pt-4">
              <Dialog.Close
                type="button"
                disabled={saving}
                className="h-10 rounded-full border border-border-soft bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle disabled:opacity-50"
              >
                Cancelar
              </Dialog.Close>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
              >
                {saving ? 'Guardando...' : 'Guardar inversión'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
