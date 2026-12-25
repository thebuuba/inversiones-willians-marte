export interface DrMarketRates {
  source: 'bcrd-live' | 'fallback';
  sourceLabel: string;
  fetchedAt: string;
  tpmAnnual: number;
  activeBankRateAnnual: number;
  passiveBankRateAnnual: number;
  interbankRateAnnual: number;
  inflationAnnual: number;
  usdBuy: number;
  usdSell: number;
  tpmPeriod: string | null;
  bankRatesPeriod: string | null;
  exchangeRateDate: string | null;
}

export const FALLBACK_DR_MARKET_RATES: DrMarketRates = {
  source: 'fallback',
  sourceLabel: 'Banco Central RD (referencia local)',
  fetchedAt: '',
  tpmAnnual: 5.5,
  activeBankRateAnnual: 13.65,
  passiveBankRateAnnual: 7.22,
  interbankRateAnnual: 8.39,
  inflationAnnual: 3.76,
  usdBuy: 61.5811,
  usdSell: 62.0488,
  tpmPeriod: 'Diciembre 2026',
  bankRatesPeriod: 'Noviembre 2026',
  exchangeRateDate: '15 de Diciembre 2026',
};

const BCRD_URL = 'https://www.bancentral.gov.do/';
const REQUEST_TIMEOUT_MS = 6000;
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const FALLBACK_TTL_MS = 15 * 60 * 1000;

const TPM_MIN = 0;
const TPM_MAX = 30;
const ANNUAL_RATE_MIN = 0;
const ANNUAL_RATE_MAX = 100;
const INFLATION_MIN = -20;
const INFLATION_MAX = 100;
const FX_MIN = 10;
const FX_MAX = 500;

interface CacheEntry {
  rates: DrMarketRates;
  expiresAt: number;
}

let cached: CacheEntry | null = null;
let inFlight: Promise<DrMarketRates> | null = null;

export function resetBcrdMarketRatesCache(): void {
  cached = null;
  if (process.env.CLOUDFLARE_WORKER !== 'true') inFlight = null;
}

function startLiveRatesRefresh(): Promise<DrMarketRates> {
  if (process.env.CLOUDFLARE_WORKER === 'true') return loadLiveRates();
  if (inFlight) return inFlight;
  const refresh = loadLiveRates().finally(() => {
    if (inFlight === refresh) inFlight = null;
  });
  inFlight = refresh;
  return refresh;
}

function normalizeHtml(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toBoundedNumber(raw: string | undefined, min: number, max: number): number | null {
  if (raw === undefined) {
    return null;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return null;
  }
  if (value < min || value > max) {
    return null;
  }
  return value;
}

export function parseBcrdMarketRatesHtml(html: string): Partial<DrMarketRates> {
  const result: Partial<DrMarketRates> = {};
  if (!html || typeof html !== 'string') {
    return result;
  }

  const text = normalizeHtml(html);

  const tpmMatch = text.match(
    /Tasa de pol[ií]tica monetaria\s+([A-Za-záéíóúñÁÉÍÓÚÑ]+\s+\d{4})?\s*(\d{1,2}(?:\.\d{1,2})?)%/i,
  );
  if (tpmMatch) {
    const tpmAnnual = toBoundedNumber(tpmMatch[2], TPM_MIN, TPM_MAX);
    if (tpmAnnual !== null) {
      result.tpmAnnual = tpmAnnual;
      if (tpmMatch[1]) {
        result.tpmPeriod = tpmMatch[1].trim();
      }
    }
  }

  const bankPeriodMatch = text.match(
    /Tasas de inter[eé]s\s*\(promedio ponderado\)\s+([A-Za-záéíóúñÁÉÍÓÚÑ]+\s+\d{4})/i,
  );
  if (bankPeriodMatch && bankPeriodMatch[1]) {
    result.bankRatesPeriod = bankPeriodMatch[1].trim();
  }

  const interbank = toBoundedNumber(
    text.match(/Interb\.\s*Total\s*(\d{1,2}(?:\.\d{1,2})?)%/i)?.[1],
    ANNUAL_RATE_MIN,
    ANNUAL_RATE_MAX,
  );
  if (interbank !== null) {
    result.interbankRateAnnual = interbank;
  }

  const active = toBoundedNumber(
    text.match(/Activa\s+B\.M\.\s*(\d{1,2}(?:\.\d{1,2})?)%/i)?.[1],
    ANNUAL_RATE_MIN,
    ANNUAL_RATE_MAX,
  );
  if (active !== null) {
    result.activeBankRateAnnual = active;
  }

  const passive = toBoundedNumber(
    text.match(/Pasiva\s+B\.M\.\s*(\d{1,2}(?:\.\d{1,2})?)%/i)?.[1],
    ANNUAL_RATE_MIN,
    ANNUAL_RATE_MAX,
  );
  if (passive !== null) {
    result.passiveBankRateAnnual = passive;
  }

  const inflation = toBoundedNumber(
    text.match(/(?:Interanual|a)\s+(\d{1,2}(?:\.\d{1,2})?)%\s+Mensual/i)?.[1],
    INFLATION_MIN,
    INFLATION_MAX,
  );
  if (inflation !== null) {
    result.inflationAnnual = inflation;
  }

  const fxMatch = text.match(
    /Tipo de cambio\s+(\d{1,2}\s+de\s+[A-Za-záéíóúñÁÉÍÓÚÑ]+\s+\d{4})?\s*Compra\s*(\d{2,3}(?:\.\d{1,4})?)\s*Venta\s*(\d{2,3}(?:\.\d{1,4})?)/i,
  );
  if (fxMatch) {
    const usdBuy = toBoundedNumber(fxMatch[2], FX_MIN, FX_MAX);
    const usdSell = toBoundedNumber(fxMatch[3], FX_MIN, FX_MAX);
    if (usdBuy !== null && usdSell !== null) {
      result.usdBuy = usdBuy;
      result.usdSell = usdSell;
      if (fxMatch[1]) {
        result.exchangeRateDate = fxMatch[1].trim();
      }
    }
  }

  return result;
}

async function loadLiveRates(): Promise<DrMarketRates> {
  try {
    const response = await fetch(BCRD_URL, {
      headers: { 'User-Agent': 'InversionesWilliansMarte/1.0' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`BCRD responded with status ${response.status}`);
    }

    const html = await response.text();
    const parsed = parseBcrdMarketRatesHtml(html);
    const hasTpm = typeof parsed.tpmAnnual === 'number';
    const hasBankRates =
      typeof parsed.activeBankRateAnnual === 'number' &&
      typeof parsed.passiveBankRateAnnual === 'number';

    if (!hasTpm && !hasBankRates) {
      throw new Error('BCRD HTML did not contain market rate data');
    }

    const live: DrMarketRates = {
      ...FALLBACK_DR_MARKET_RATES,
      ...parsed,
      source: 'bcrd-live',
      sourceLabel: 'Banco Central RD (en vivo)',
      fetchedAt: new Date().toISOString(),
    };
    cached = { rates: live, expiresAt: Date.now() + CACHE_TTL_MS };
    return live;
  } catch {
    if (cached) {
      return cached.rates;
    }
    const fallback: DrMarketRates = {
      ...FALLBACK_DR_MARKET_RATES,
      source: 'fallback',
      sourceLabel: 'Banco Central RD (referencia local)',
      fetchedAt: new Date().toISOString(),
    };
    cached = { rates: fallback, expiresAt: Date.now() + FALLBACK_TTL_MS };
    return fallback;
  }
}

export async function fetchLiveBcrdMarketRates(options?: {
  forceRefresh?: boolean;
}): Promise<DrMarketRates> {
  const forceRefresh = options?.forceRefresh === true;

  if (!forceRefresh) {
    if (cached) {
      if (cached.expiresAt <= Date.now()) {
        void startLiveRatesRefresh();
      }
      return cached.rates;
    }
    if (process.env.IWM_DESKTOP === 'true') {
      const fallback: DrMarketRates = {
        ...FALLBACK_DR_MARKET_RATES,
        fetchedAt: new Date().toISOString(),
      };
      cached = { rates: fallback, expiresAt: Date.now() + FALLBACK_TTL_MS };
      void startLiveRatesRefresh();
      return fallback;
    }
  }

  return startLiveRatesRefresh();
}
