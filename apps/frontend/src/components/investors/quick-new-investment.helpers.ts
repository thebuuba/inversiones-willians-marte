import { parseCurrencyInput } from '../../lib/currency.ts';

export const QUICK_INVESTMENT_TERM_OPTIONS = [
  { value: '6m', label: '6 meses' },
  { value: '12m', label: '12 meses' },
  { value: '18m', label: '18 meses' },
  { value: '24m', label: '24 meses' },
  { value: 'indefinido', label: 'Indefinido' },
] as const;

export const QUICK_INVESTMENT_TERM_MONTHS: Record<string, number | null> = {
  '6m': 6,
  '12m': 12,
  '18m': 18,
  '24m': 24,
  indefinido: null,
};

interface QuickInvestmentSummary {
  status: string;
  rate: number | string;
}

function findPositiveRate(investments?: Array<QuickInvestmentSummary> | null): number | null {
  if (!investments) return null;

  for (const investment of investments) {
    const rate = Number(investment.rate);
    if (Number.isFinite(rate) && rate > 0) return rate;
  }

  return null;
}

export function getInitialQuickInvestmentRate(
  investments?: Array<{ status: string; rate: number | string }> | null,
): string {
  if (investments && investments.length > 0) {
    const activeRate = findPositiveRate(investments.filter((investment) => investment.status === 'ACTIVE'));
    if (activeRate !== null) return String(activeRate);

    const fallbackRate = findPositiveRate(investments);
    if (fallbackRate !== null) return String(fallbackRate);
  }

  return '3';
}

export interface CreateInvestmentPayload {
  capital: number;
  rate: number;
  monthlyPayment: number;
  startDate: string;
  term: string;
  notes?: string;
}

export type CreateInvestmentResult =
  | { ok: true; payload: CreateInvestmentPayload }
  | { ok: false; error: string };

export function buildCreateInvestmentPayload(input: {
  capitalInput: string;
  rateInput: string;
  startDate: string;
  term: string;
  notes?: string;
}): CreateInvestmentResult {
  const capital = parseCurrencyInput(input.capitalInput);
  if (!Number.isFinite(capital) || capital <= 0) {
    return { ok: false, error: 'Ingresa un capital inicial válido mayor que cero.' };
  }

  const rate = Number(input.rateInput.replace(',', '.'));
  if (!Number.isFinite(rate) || rate <= 0 || rate > 100) {
    return { ok: false, error: 'Ingresa una tasa mensual válida entre 0.01% y 100%.' };
  }

  const startDate = input.startDate.trim();
  if (!startDate) {
    return { ok: false, error: 'Selecciona la fecha de inicio de la inversión.' };
  }

  const monthlyPayment = Number(((capital * rate) / 100).toFixed(2));
  const trimmedNotes = input.notes?.trim();

  return {
    ok: true,
    payload: {
      capital,
      rate,
      monthlyPayment,
      startDate,
      term: input.term || '12m',
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
    },
  };
}
