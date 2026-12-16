import { FALLBACK_DR_MARKET_RATES, parseBcrdMarketRatesHtml } from './bcrd-market-rates';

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
