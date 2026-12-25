import {
  calculateIndefiniteInterest,
  calculateProratedIndefiniteInterest,
  roundInstallmentToHundred,
  roundToNearestPeso,
} from './indefinite-loan';

describe('indefinite loan calculations', () => {
  it('rounds positive installments to multiples of RD$100 with a minimum of RD$100', () => {
    expect(roundInstallmentToHundred(14906)).toBe(14900);
    expect(roundInstallmentToHundred(140)).toBe(100);
    expect(roundInstallmentToHundred(150)).toBe(200);
    expect(roundInstallmentToHundred(1650)).toBe(1700);
    expect(roundInstallmentToHundred(51)).toBe(100);
    expect(roundInstallmentToHundred(0)).toBe(0);
    expect(roundInstallmentToHundred(-100)).toBe(0);
    expect(roundInstallmentToHundred(Number.NaN)).toBe(0);
  });

  it('rounds positive values to exact pesos and sub-peso amounts to cents via roundToNearestPeso', () => {
    expect(roundToNearestPeso(0)).toBe(0);
    expect(roundToNearestPeso(-25)).toBe(0);
    expect(roundToNearestPeso(Number.NaN)).toBe(0);
    expect(roundToNearestPeso(0.336)).toBe(0.34);
    expect(roundToNearestPeso(51)).toBe(51);
    expect(roundToNearestPeso(591.06)).toBe(591);
  });

  it('rounds the recurring interest payment to a whole hundred (minimum RD$100)', () => {
    expect(calculateIndefiniteInterest(39404, 18, 'MONTHLY')).toBe(600);
    expect(calculateIndefiniteInterest(2000, 84, 'MONTHLY')).toBe(100);
    expect(calculateIndefiniteInterest(2500, 72, 'MONTHLY')).toBe(200);
    expect(calculateIndefiniteInterest(22000, 90, 'MONTHLY')).toBe(1700);
    expect(calculateIndefiniteInterest(850, 72, 'MONTHLY')).toBe(100);
    expect(calculateIndefiniteInterest(0, 84, 'MONTHLY')).toBe(0);
  });

  it('prorates capital additions inside the current period', () => {
    expect(
      calculateProratedIndefiniteInterest({
        currentPrincipal: 8000,
        annualRate: 120,
        frequency: 'MONTHLY',
        periodStart: new Date('2026-05-25T00:00:00.000Z'),
        periodEnd: new Date('2026-06-25T00:00:00.000Z'),
        capitalMovements: [{ amount: 3000, effectiveDate: new Date('2026-06-20T00:00:00.000Z') }],
      }),
    ).toBe(500);
  });
  it.each([
    ['2026-04-25T12:00:00Z', '2026-04-25T00:00:00Z', '2026-05-25T00:00:00Z', 2500],
    ['2026-04-25T00:00:00Z', '2026-04-25T12:00:00Z', '2026-05-25T12:00:00Z', 2500],
    ['2026-05-25T00:00:00Z', '2026-04-25T12:00:00Z', '2026-05-25T12:00:00Z', 2000],
    ['2026-05-25T12:00:00Z', '2026-04-25T00:00:00Z', '2026-05-25T00:00:00Z', 2000],
  ])(
    'compares capital movement %s at UTC calendar-day boundaries',
    (movementDate, start, end, expected) => {
      expect(
        calculateProratedIndefiniteInterest({
          currentPrincipal: 25000,
          annualRate: 120,
          frequency: 'MONTHLY',
          periodStart: new Date(start),
          periodEnd: new Date(end),
          capitalMovements: [{ amount: 5000, effectiveDate: new Date(movementDate) }],
        }),
      ).toBe(expected);
    },
  );
});
