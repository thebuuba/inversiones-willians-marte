import {
  FALLBACK_DR_MARKET_RATES,
  fetchLiveBcrdMarketRates,
  parseBcrdMarketRatesHtml,
  resetBcrdMarketRatesCache,
} from './bcrd-market-rates';

const BCRD_HTML_SNIPPET = `<!DOCTYPE html>
<html>
  <head>
    <style>.hidden { display: none; }</style>
    <script>window.junk = 'Tasa de política monetaria 99.99%';</script>
  </head>
  <body>
    <section class="indicadores">
      <p>Tasa de política monetaria Diciembre 2026 5.5%</p>
      <p>Tasas de interés (promedio ponderado) Noviembre 2026</p>
      <table>
        <tr><td>Interb. Total</td><td>8.39%</td></tr>
        <tr><td>Activa B.M.</td><td>13.65%</td></tr>
        <tr><td>Pasiva B.M.</td><td>7.22%</td></tr>
      </table>
      <p>Interanual 3.76% Mensual 0.45%</p>
      <p>Tipo de cambio 15 de Diciembre 2026 Compra&nbsp;61.5811 Venta 62.0488</p>
    </section>
  </body>
</html>`;

describe('parseBcrdMarketRatesHtml', () => {
  it('extracts the official BCRD market rates from HTML', () => {
    const rates = parseBcrdMarketRatesHtml(BCRD_HTML_SNIPPET);

    expect(rates.tpmAnnual).toBe(5.5);
    expect(rates.activeBankRateAnnual).toBe(13.65);
    expect(rates.passiveBankRateAnnual).toBe(7.22);
    expect(rates.interbankRateAnnual).toBe(8.39);
    expect(rates.inflationAnnual).toBe(3.76);
    expect(rates.usdBuy).toBe(61.5811);
    expect(rates.usdSell).toBe(62.0488);
    expect(rates.tpmPeriod).toBe('Diciembre 2026');
    expect(rates.bankRatesPeriod).toBe('Noviembre 2026');
    expect(rates.exchangeRateDate).toBe('15 de Diciembre 2026');
  });

  it('returns an empty partial for unrelated or malformed HTML', () => {
    expect(
      parseBcrdMarketRatesHtml('<html><body><h1>Hola</h1><p>Sin datos aqui</p></body></html>'),
    ).toEqual({});
    expect(parseBcrdMarketRatesHtml('<<<>>> %% 999% 0.00')).toEqual({});
    expect(parseBcrdMarketRatesHtml('')).toEqual({});
  });

  it('exposes the verified fallback reference values', () => {
    expect(FALLBACK_DR_MARKET_RATES.tpmAnnual).toBe(5.5);
    expect(FALLBACK_DR_MARKET_RATES.activeBankRateAnnual).toBe(13.65);
    expect(FALLBACK_DR_MARKET_RATES.passiveBankRateAnnual).toBe(7.22);
    expect(FALLBACK_DR_MARKET_RATES.interbankRateAnnual).toBe(8.39);
    expect(FALLBACK_DR_MARKET_RATES.inflationAnnual).toBe(3.76);
    expect(FALLBACK_DR_MARKET_RATES.usdBuy).toBe(61.5811);
    expect(FALLBACK_DR_MARKET_RATES.usdSell).toBe(62.0488);
    expect(FALLBACK_DR_MARKET_RATES.tpmPeriod).toBe('Diciembre 2026');
    expect(FALLBACK_DR_MARKET_RATES.bankRatesPeriod).toBe('Noviembre 2026');
    expect(FALLBACK_DR_MARKET_RATES.exchangeRateDate).toBe('15 de Diciembre 2026');
  });
});

describe('fetchLiveBcrdMarketRates', () => {
  const originalFetch = global.fetch;
  const originalDesktop = process.env.IWM_DESKTOP;

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalDesktop === undefined) delete process.env.IWM_DESKTOP;
    else process.env.IWM_DESKTOP = originalDesktop;
    resetBcrdMarketRatesCache();
  });

  it('returns cached rates immediately and refreshes in the background once expired', async () => {
    resetBcrdMarketRatesCache();
    let now = 1_700_000_000_000;
    const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      const fetchMock = jest.fn();
      global.fetch = fetchMock as typeof fetch;
      fetchMock.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(BCRD_HTML_SNIPPET),
      });
      const cachedRates = await fetchLiveBcrdMarketRates({ forceRefresh: true });

      // Fresh cache does not hit BCRD again.
      await expect(fetchLiveBcrdMarketRates()).resolves.toBe(cachedRates);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Once expired, returns stale cached rates immediately while deduplicating a single background refresh.
      now += 13 * 60 * 60 * 1000;
      let finishRefresh!: (response: { ok: boolean; text: () => Promise<string> }) => void;
      fetchMock.mockReturnValueOnce(new Promise((resolve) => (finishRefresh = resolve)));

      await expect(fetchLiveBcrdMarketRates()).resolves.toBe(cachedRates);
      await expect(fetchLiveBcrdMarketRates()).resolves.toBe(cachedRates);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      finishRefresh({
        ok: true,
        text: () => Promise.resolve(BCRD_HTML_SNIPPET.replace('5.5%', '6.0%')),
      });
      await new Promise((resolve) => setImmediate(resolve));
      await expect(fetchLiveBcrdMarketRates()).resolves.toEqual(
        expect.objectContaining({ tpmAnnual: 6 }),
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('returns a non-blocking desktop fallback on a cold cache while live loading continues', async () => {
    resetBcrdMarketRatesCache();
    process.env.IWM_DESKTOP = 'true';
    let finishDesktopFetch!: (response: { ok: boolean; text: () => Promise<string> }) => void;
    const fetchMock = jest.fn(() => new Promise((resolve) => (finishDesktopFetch = resolve)));
    global.fetch = fetchMock as typeof fetch;

    await expect(fetchLiveBcrdMarketRates()).resolves.toEqual({
      ...FALLBACK_DR_MARKET_RATES,
      fetchedAt: expect.any(String),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    finishDesktopFetch({
      ok: true,
      text: () => Promise.resolve(BCRD_HTML_SNIPPET.replace('5.5%', '6.25%')),
    });
    await new Promise((resolve) => setImmediate(resolve));
    await expect(fetchLiveBcrdMarketRates()).resolves.toEqual(
      expect.objectContaining({ source: 'bcrd-live', tpmAnnual: 6.25 }),
    );
  });

  it('refreshes independently in Workers and still caches resolved rates', async () => {
    const original = process.env.CLOUDFLARE_WORKER;
    process.env.CLOUDFLARE_WORKER = 'true';
    resetBcrdMarketRatesCache();
    try {
      type ResponseStub = { ok: boolean; text: () => Promise<string> };
      let finishFirst!: (response: ResponseStub) => void;
      let finishSecond!: (response: ResponseStub) => void;
      const fetchMock = jest
        .fn()
        .mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)))
        .mockImplementationOnce(() => new Promise((resolve) => (finishSecond = resolve)));
      global.fetch = fetchMock as typeof fetch;

      const first = fetchLiveBcrdMarketRates({ forceRefresh: true });
      const second = fetchLiveBcrdMarketRates({ forceRefresh: true });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      finishSecond({ ok: true, text: () => Promise.resolve(BCRD_HTML_SNIPPET) });
      const rates = await second;
      expect(rates.source).toBe('bcrd-live');
      expect(await fetchLiveBcrdMarketRates()).toBe(rates);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      finishFirst({ ok: true, text: () => Promise.resolve(BCRD_HTML_SNIPPET) });
      expect(await first).toEqual(expect.objectContaining({ source: 'bcrd-live', tpmAnnual: 5.5 }));
    } finally {
      if (original === undefined) delete process.env.CLOUDFLARE_WORKER;
      else process.env.CLOUDFLARE_WORKER = original;
    }
  });
});
