import { Test, TestingModule } from '@nestjs/testing';
import { AmortizationService } from './amortization.service';

describe('AmortizationService', () => {
  let service: AmortizationService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [AmortizationService],
    }).compile();

    service = module.get<AmortizationService>(AmortizationService);
  });

  const baseParams = {
    principal: 10000,
    interestRate: 12,
    paymentFrequency: 'MONTHLY' as const,
    term: 12,
    startDate: new Date('2026-01-01'),
  };

  describe('FLAT interest', () => {
    it.each([1, 10, 100, 200])(
      'amortizes small principal %s without zero or negative installments',
      (principal) => {
        const schedule = service.calculate({
          ...baseParams,
          principal,
          term: 3,
          interestType: 'FLAT',
        });

        for (const row of schedule) {
          expect(row.amount).toBeGreaterThan(0);
          expect(row.principalPart).toBeGreaterThanOrEqual(0);
          expect(row.interestPart).toBeGreaterThanOrEqual(0);
          expect(row.amount).toBeCloseTo(row.principalPart + row.interestPart, 2);
        }
        expect(schedule.reduce((sum, row) => sum + row.principalPart, 0)).toBeCloseTo(principal, 2);
        expect(schedule.reduce((sum, row) => sum + row.interestPart, 0)).toBeCloseTo(
          principal * 0.03,
          2,
        );
        expect(schedule.at(-1)?.balanceAfter).toBe(0);
      },
    );

    it('uses an explicit first payment date without changing the loan start date', () => {
      const schedule = service.calculate({
        ...baseParams,
        interestType: 'FLAT',
        firstPaymentDate: new Date('2025-12-15T00:00:00.000Z'),
      });

      expect(schedule[0].dueDate.toISOString().slice(0, 10)).toBe('2025-12-15');
      expect(schedule[1].dueDate.toISOString().slice(0, 10)).toBe('2026-01-15');
    });

    it('should calculate correct flat amortization schedule', () => {
      const schedule = service.calculate({ ...baseParams, interestType: 'FLAT' });

      expect(schedule).toHaveLength(12);
      expect(schedule[0].installment).toBe(1);
      expect(schedule[11].installment).toBe(12);

      const totalPrincipal = schedule.reduce((sum, r) => sum + r.principalPart, 0);
      const totalInterest = schedule.reduce((sum, r) => sum + r.interestPart, 0);

      expect(totalPrincipal).toBeCloseTo(baseParams.principal, 0);
      expect(totalInterest).toBeCloseTo(1200, 0);
    });

    it('each installment (except last) should have same amount in flat rate', () => {
      const schedule = service.calculate({ ...baseParams, interestType: 'FLAT' });
      const amounts = schedule.map((r) => r.amount);

      for (let i = 1; i < amounts.length - 1; i++) {
        expect(amounts[i]).toBeCloseTo(amounts[0], 1);
      }
    });
  });

  describe('REDUCING interest', () => {
    it('rounds every automatic installment to the nearest peso, including the final adjustment', () => {
      const schedule = service.calculate({
        principal: 100000,
        interestRate: 36,
        paymentFrequency: 'MONTHLY',
        term: 12,
        startDate: new Date('2026-08-15'),
        interestType: 'REDUCING',
      });

      expect(schedule.slice(0, -1).map((row) => row.amount)).toEqual(
        Array.from({ length: 11 }, () => 10046),
      );
      expect(schedule.at(-1)?.amount).toBe(10049);
      expect(schedule.every((row) => Number.isInteger(row.amount))).toBe(true);
      expect(schedule.reduce((sum, row) => sum + row.principalPart, 0)).toBeCloseTo(100000, 1);
      expect(schedule.at(-1)?.balanceAfter).toBe(0);
    });

    it('creates a finite no-interest schedule when the reducing rate is zero', () => {
      const schedule = service.calculate({
        ...baseParams,
        principal: 1000,
        interestRate: 0,
        term: 3,
        interestType: 'REDUCING',
      });

      expect(schedule).toHaveLength(3);
      expect(schedule.every((row) => Number.isFinite(row.amount))).toBe(true);
      expect(schedule.reduce((sum, row) => sum + row.amount, 0)).toBe(1000);
      expect(schedule.at(-1)?.balanceAfter).toBe(0);
    });

    it('should calculate reducing balance schedule', () => {
      const schedule = service.calculate({ ...baseParams, interestType: 'REDUCING' });

      expect(schedule).toHaveLength(12);
      expect(schedule[0].balanceAfter).toBeLessThan(baseParams.principal);
    });

    it('interest part should decrease over time', () => {
      const schedule = service.calculate({ ...baseParams, interestType: 'REDUCING' });

      for (let i = 1; i < schedule.length - 1; i++) {
        expect(schedule[i].interestPart).toBeLessThanOrEqual(schedule[i - 1].interestPart);
      }
    });

    it('total paid should be greater than principal', () => {
      const schedule = service.calculate({ ...baseParams, interestType: 'REDUCING' });
      const totalPaid = schedule.reduce((sum, r) => sum + r.amount, 0);

      expect(totalPaid).toBeGreaterThan(baseParams.principal);
    });
  });

  describe('COMPOUND interest', () => {
    it('should calculate compound interest schedule', () => {
      const schedule = service.calculate({ ...baseParams, interestType: 'COMPOUND' });

      expect(schedule).toHaveLength(12);
      expect(schedule[0].balanceAfter).toBeLessThan(baseParams.principal);
    });
  });

  describe('FIXED interest', () => {
    it('keeps the same exact-peso payment through the final installment', () => {
      const schedule = service.calculate({
        principal: 100000,
        interestRate: 36,
        paymentFrequency: 'MONTHLY',
        term: 12,
        startDate: new Date('2026-08-15'),
        interestType: 'FIXED',
      });

      expect(new Set(schedule.map((row) => row.amount))).toEqual(new Set([11333]));
      expect(schedule.every((row) => Number.isInteger(row.amount))).toBe(true);
      expect(schedule.reduce((sum, row) => sum + row.principalPart, 0)).toBeCloseTo(100000, 2);
      expect(schedule.at(-1)?.balanceAfter).toBe(0);
    });

    it('supports exact non-hundred payments like RD$340 (200 capital + 140 interest)', () => {
      const schedule = service.calculate({
        principal: 2000,
        interestRate: 84,
        paymentFrequency: 'MONTHLY',
        term: 10,
        startDate: new Date('2026-08-15'),
        interestType: 'FIXED',
      });

      expect(schedule).toHaveLength(10);
      expect(new Set(schedule.map((row) => row.amount))).toEqual(new Set([340]));
      expect(new Set(schedule.map((row) => row.interestPart))).toEqual(new Set([140]));
      expect(schedule.reduce((sum, row) => sum + row.principalPart, 0)).toBe(2000);
      expect(schedule.at(-1)?.balanceAfter).toBe(0);
    });

    it('should calculate fixed interest schedule', () => {
      const schedule = service.calculate({ ...baseParams, interestType: 'FIXED' });

      expect(schedule).toHaveLength(12);
      schedule.forEach((row) => {
        expect(row.principalPart + row.interestPart).toBeCloseTo(row.amount, 2);
      });
    });

    it('each installment should have same interest part', () => {
      const schedule = service.calculate({ ...baseParams, interestType: 'FIXED' });
      const interests = schedule.map((r) => r.interestPart);

      for (let i = 1; i < interests.length - 1; i++) {
        expect(interests[i]).toBeCloseTo(interests[0], 1);
      }
    });
  });

  describe('INDEFINITE interest', () => {
    it('calculates exact-peso indefinite interest or honors customPayment when provided', () => {
      const automatic = service.calculate({
        principal: 2000,
        interestRate: 84,
        interestType: 'INDEFINITE',
        paymentFrequency: 'MONTHLY',
        term: 1,
        startDate: new Date('2026-08-01'),
      });
      expect(automatic).toEqual([
        {
          installment: 1,
          dueDate: new Date('2026-09-01'),
          amount: 140,
          principalPart: 0,
          interestPart: 140,
          balanceAfter: 2000,
        },
      ]);

      const customSmall = service.calculate({
        principal: 2000,
        interestRate: 96,
        interestType: 'INDEFINITE',
        paymentFrequency: 'MONTHLY',
        term: 1,
        startDate: new Date('2026-08-01'),
        customPayment: 140,
      });
      expect(customSmall[0]).toMatchObject({ amount: 140, interestPart: 140, principalPart: 0 });

      const customMedium = service.calculate({
        principal: 22000,
        interestRate: 96,
        interestType: 'INDEFINITE',
        paymentFrequency: 'MONTHLY',
        term: 1,
        startDate: new Date('2026-08-01'),
        customPayment: 1650,
      });
      expect(customMedium[0]).toMatchObject({
        amount: 1650,
        interestPart: 1650,
        principalPart: 0,
      });
    });
  });

  describe('custom payments', () => {
    it('keeps regular custom payments and adjusts the final installment to close the balance', () => {
      const schedule = service.calculate({
        principal: 30000,
        interestRate: 48,
        interestType: 'FIXED',
        paymentFrequency: 'MONTHLY',
        term: 12,
        startDate: new Date('2026-08-09'),
        customPayment: 2000,
      });

      expect(schedule).toHaveLength(12);
      expect(schedule.slice(0, -1).map((row) => row.amount)).toEqual(
        Array.from({ length: 11 }, () => 2000),
      );
      expect(schedule[2]).toMatchObject({
        amount: 2000,
        interestPart: 1135,
        principalPart: 865,
        balanceAfter: 27503,
      });
      expect(schedule[11].amount).toBeGreaterThan(2000);
      expect(Number.isInteger(schedule[11].amount)).toBe(true);
      expect(schedule[11].balanceAfter).toBe(0);
    });
  });

  describe('short first-period interest', () => {
    const params = {
      ...baseParams,
      principal: 15000,
      interestRate: 48,
      firstPaymentDate: new Date('2026-01-06'),
      prorateFirstPeriodInterest: true,
    };

    it.each(['FIXED', 'FLAT', 'REDUCING', 'COMPOUND'] as const)(
      'prepends an interest-only adjustment and preserves all %s installments',
      (interestType) => {
        const regular = service.calculate({
          ...params,
          interestType,
          prorateFirstPeriodInterest: false,
        });
        const result = service.calculate({ ...params, interestType });

        expect(result).toHaveLength(13);
        expect(result[0]).toEqual({
          installment: 1,
          dueDate: new Date('2026-01-06'),
          amount: 100,
          principalPart: 0,
          interestPart: 100,
          balanceAfter: 15000,
        });
        expect(result.map((row) => row.installment)).toEqual(
          Array.from({ length: 13 }, (_, index) => index + 1),
        );
        expect(result[1].dueDate).toEqual(new Date('2026-02-06'));
        expect(result[12].dueDate).toEqual(new Date('2027-01-06'));
        expect(
          result.slice(1).map(({ amount, principalPart, interestPart, balanceAfter }) => ({
            amount,
            principalPart,
            interestPart,
            balanceAfter,
          })),
        ).toEqual(
          regular.map(({ amount, principalPart, interestPart, balanceAfter }) => ({
            amount,
            principalPart,
            interestPart,
            balanceAfter,
          })),
        );
      },
    );

    it('preserves twelve custom installments after the five-day adjustment', () => {
      const result = service.calculate({ ...params, interestType: 'FIXED', customPayment: 1600 });

      expect(result).toHaveLength(13);
      expect(result[0]).toMatchObject({ amount: 100, interestPart: 100, principalPart: 0 });
      expect(result.slice(1, -1).every((row) => row.amount === 1600)).toBe(true);
      expect(result[1].dueDate).toEqual(new Date('2026-02-06'));
      expect(result.at(-1)?.balanceAfter).toBe(0);
      expect(result.reduce((sum, row) => sum + row.principalPart, 0)).toBeCloseTo(15000, 2);
    });

    it('returns only prorated interest and preserves capital for an indefinite loan', () => {
      expect(service.calculate({ ...params, interestType: 'INDEFINITE' })).toEqual([
        {
          installment: 1,
          dueDate: new Date('2026-01-06'),
          amount: 100,
          principalPart: 0,
          interestPart: 100,
          balanceAfter: 15000,
        },
      ]);
    });

    it('uses UTC calendar days and exact-peso or sub-peso rounding without RD$50 minimum', () => {
      const subPeso = service.calculate({
        ...params,
        principal: 1000,
        interestRate: 12,
        interestType: 'FIXED',
        startDate: new Date('2026-01-01T23:59:00Z'),
        firstPaymentDate: new Date('2026-01-02T00:01:00Z'),
      });
      expect(subPeso).toHaveLength(13);
      expect(subPeso[0].amount).toBe(0.33);

      const exactPeso = service.calculate({
        ...params,
        principal: 2000,
        interestRate: 84,
        interestType: 'FIXED',
        startDate: new Date('2026-01-01T00:00:00Z'),
        firstPaymentDate: new Date('2026-01-06T00:00:00Z'),
      });
      expect(exactPeso[0].amount).toBe(23);
    });

    it.each([
      { prorateFirstPeriodInterest: false },
      { prorateFirstPeriodInterest: undefined },
      { firstPaymentDate: undefined },
      { firstPaymentDate: new Date('2026-01-01') },
      { firstPaymentDate: new Date('2025-12-31') },
      { firstPaymentDate: new Date('2026-01-31') },
      { firstPaymentDate: new Date('2026-02-01') },
      { interestRate: 0 },
    ])('leaves the regular schedule unchanged outside eligible periods: %j', (overrides) => {
      const input = { ...params, interestType: 'FIXED' as const, ...overrides };
      expect(service.calculate(input)).toEqual(
        service.calculate({ ...input, prorateFirstPeriodInterest: false }),
      );
    });
  });

  describe('non-working days', () => {
    it('shifts monthly installments that fall on Sundays or Dominican holidays', () => {
      const schedule = service.calculate({
        principal: 12000,
        interestRate: 0,
        interestType: 'REDUCING',
        paymentFrequency: 'MONTHLY',
        term: 3,
        startDate: new Date('2026-01-01'),
        firstPaymentDate: new Date('2026-01-06'),
        skipNonWorkingDays: true,
      });

      // 2026-01-06 is Día de los Santos Reyes; 2026-02-06 is Friday (working)
      // 2026-03-06 is Friday (working).
      expect(schedule.map((row) => row.dueDate.toISOString().slice(0, 10))).toEqual([
        '2026-01-07',
        '2026-02-06',
        '2026-03-06',
      ]);
    });

    it('moves Sunday due dates to Monday and respects custom holidays', () => {
      const schedule = service.calculate({
        principal: 3000,
        interestRate: 0,
        interestType: 'REDUCING',
        paymentFrequency: 'MONTHLY',
        term: 2,
        startDate: new Date('2026-01-01'),
        skipNonWorkingDays: true,
        holidays: ['2026-02-02'],
      });

      // 2026-02-01 is Sunday, 2026-02-02 is custom holiday -> Tuesday 02-03.
      expect(schedule.map((row) => row.dueDate.toISOString().slice(0, 10))).toEqual([
        '2026-02-03',
        '2026-03-02',
      ]);
    });

    it('keeps daily due dates strictly ascending across Sundays and holidays', () => {
      const schedule = service.calculate({
        principal: 500,
        interestRate: 0,
        interestType: 'REDUCING',
        paymentFrequency: 'DAILY',
        term: 5,
        startDate: new Date('2026-01-02'),
        skipNonWorkingDays: true,
        holidays: ['2026-01-07'],
      });

      const dates = schedule.map((row) => row.dueDate.toISOString().slice(0, 10));
      expect(dates).toEqual(['2026-01-03', '2026-01-05', '2026-01-08', '2026-01-09', '2026-01-10']);
      for (let i = 1; i < dates.length; i += 1) {
        expect(dates[i] > dates[i - 1]).toBe(true);
      }
      // Every adjusted date is neither Sunday nor a holiday.
      expect(dates.every((date) => new Date(`${date}T00:00:00Z`).getUTCDay() !== 0)).toBe(true);
      expect(dates.includes('2026-01-07')).toBe(false);
    });

    it('preserves original dates when skipNonWorkingDays is not enabled', () => {
      const schedule = service.calculate({
        principal: 1000,
        interestRate: 0,
        interestType: 'REDUCING',
        paymentFrequency: 'MONTHLY',
        term: 2,
        startDate: new Date('2026-01-01'),
      });

      expect(schedule.map((row) => row.dueDate.toISOString().slice(0, 10))).toEqual([
        '2026-02-01',
        '2026-03-01',
      ]);
    });
  });

  describe('edge cases', () => {
    it('calculates date-only monthly installments independently of the server timezone', () => {
      const schedule = service.calculate({
        principal: 1000,
        interestRate: 0,
        interestType: 'REDUCING',
        paymentFrequency: 'MONTHLY',
        term: 2,
        startDate: new Date('2026-01-01'),
      });

      expect(schedule.map((row) => row.dueDate.toISOString().slice(0, 10))).toEqual([
        '2026-02-01',
        '2026-03-01',
      ]);
    });

    it('should handle 1-term loan', () => {
      const schedule = service.calculate({
        ...baseParams,
        interestType: 'FLAT',
        term: 1,
      });

      expect(schedule).toHaveLength(1);
      expect(schedule[0].balanceAfter).toBe(0);
    });

    it('should handle daily frequency', () => {
      const schedule = service.calculate({
        ...baseParams,
        interestType: 'FLAT',
        paymentFrequency: 'DAILY',
        term: 30,
      });

      expect(schedule).toHaveLength(30);
    });

    it('should handle weekly frequency', () => {
      const schedule = service.calculate({
        ...baseParams,
        interestType: 'FLAT',
        paymentFrequency: 'WEEKLY',
        term: 4,
      });

      expect(schedule).toHaveLength(4);
    });
  });
});
