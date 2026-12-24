import {
  calculateIndefiniteInterest,
  calculateProratedIndefiniteInterest,
  roundToNearestPeso,
} from './indefinite-loan';

describe('indefinite loan calculations', () => {
  it('rounds positive values to exact pesos and sub-peso amounts to cents', () => {
    expect(roundToNearestPeso(0)).toBe(0);
    expect(roundToNearestPeso(-25)).toBe(0);
    expect(roundToNearestPeso(Number.NaN)).toBe(0);
    expect(roundToNearestPeso(0.336)).toBe(0.34);
    expect(roundToNearestPeso(51)).toBe(51);
    expect(roundToNearestPeso(591.06)).toBe(591);
  });

  it('calculates exact-peso recurring interest without forcing multiples of RD$100', () => {
    expect(calculateIndefiniteInterest(2000, 84, 'MONTHLY')).toBe(140);
    expect(calculateIndefiniteInterest(2000, 78, 'MONTHLY')).toBe(130);
    expect(calculateIndefiniteInterest(2500, 72, 'MONTHLY')).toBe(150);
    expect(calculateIndefiniteInterest(22000, 90, 'MONTHLY')).toBe(1650);
    expect(calculateIndefiniteInterest(1000, 84, 'MONTHLY')).toBe(70);
    expect(calculateIndefiniteInterest(850, 72, 'MONTHLY')).toBe(51);
    expect(calculateIndefiniteInterest(39404, 18, 'MONTHLY')).toBe(591);
  });

  it('prorates capital additions inside the current period to the nearest peso', () => {
    expect(
      calculateProratedIndefiniteInterest({
        currentPrincipal: 8000,
        annualRate: 120,
        frequency: 'MONTHLY',
        periodStart: new Date('2026-05-25T00:00:00.000Z'),
        periodEnd: new Date('2026-06-25T00:00:00.000Z'),
        capitalMovements: [{ amount: 3000, effectiveDate: new Date('2026-06-20T00:00:00.000Z') }],
      }),
    ).toBe(548);
  });
});
