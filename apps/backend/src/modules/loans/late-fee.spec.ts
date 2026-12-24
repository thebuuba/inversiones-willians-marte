import { calculateLateFee, roundLateFee, syncLoanLateFees } from './late-fee';

function makeLateFeeDb(loan: unknown) {
  const deleteMany = jest.fn().mockResolvedValue({ count: 0 });
  const upsert = jest.fn().mockResolvedValue({});
  const db = {
    loan: { findUnique: jest.fn().mockResolvedValue(loan) },
    lateFee: { deleteMany, upsert },
  };
  return { db, deleteMany, upsert };
}

describe('roundLateFee', () => {
  it('rounds every positive late fee to an integer multiple of RD$ 50', () => {
    expect(roundLateFee(0)).toBe(0);
    expect(roundLateFee(-10)).toBe(0);
    expect(roundLateFee(Number.NaN)).toBe(0);
    expect(roundLateFee(10)).toBe(50);
    expect(roundLateFee(30)).toBe(50);
    expect(roundLateFee(45)).toBe(50);
    expect(roundLateFee(50)).toBe(50);
    expect(roundLateFee(70)).toBe(50);
    expect(roundLateFee(75)).toBe(100);
    expect(roundLateFee(80)).toBe(100);
    expect(roundLateFee(99)).toBe(100);
    expect(roundLateFee(125)).toBe(150);
    expect(roundLateFee(180)).toBe(200);
  });
});

describe('calculateLateFee', () => {
  const base = {
    installmentAmount: 1000,
    dueDate: new Date('2026-07-01T00:00:00.000Z'),
    asOfDate: new Date('2026-07-09T00:00:00.000Z'),
    graceDays: 5,
    value: 5,
  };

  it('calculates fees rounded to multiples of 50 per installment or per late day', () => {
    expect(calculateLateFee({ ...base, mode: 'PER_INSTALLMENT', calculation: 'PERCENTAGE' })).toBe(
      50,
    );
    expect(
      calculateLateFee({
        ...base,
        installmentAmount: 1600,
        mode: 'PER_INSTALLMENT',
        calculation: 'PERCENTAGE',
      }),
    ).toBe(100);
    expect(
      calculateLateFee({
        ...base,
        installmentAmount: 900,
        mode: 'PER_INSTALLMENT',
        calculation: 'PERCENTAGE',
      }),
    ).toBe(50);
    expect(calculateLateFee({ ...base, mode: 'DAILY', calculation: 'AMOUNT', value: 10 })).toBe(50);
    expect(calculateLateFee({ ...base, mode: 'DAILY', calculation: 'AMOUNT', value: 60 })).toBe(
      200,
    );
  });
});

describe('syncLoanLateFees', () => {
  it.each(['Regalía Diciembre', 'Sueldo 14'])(
    'skips fee writes for a %s portfolio without unpaid late fees',
    async (portfolioName) => {
      const { db, deleteMany, upsert } = makeLateFeeDb({
        id: 'loan-1',
        lateFeeEnabled: true,
        lateFeeGraceDays: 5,
        lateFeeMode: 'PER_INSTALLMENT',
        lateFeeCalculation: 'PERCENTAGE',
        lateFeeValue: 5,
        portfolio: { name: portfolioName, description: null },
        schedule: [
          {
            id: 'schedule-1',
            status: 'PENDING',
            amount: 1000,
            dueDate: new Date('2026-07-01T00:00:00.000Z'),
            lateFees: [],
          },
        ],
      });

      await syncLoanLateFees('loan-1', new Date('2026-07-20T00:00:00.000Z'), db as never);

      expect(deleteMany).not.toHaveBeenCalled();
      expect(upsert).not.toHaveBeenCalled();
    },
  );
  it.each([
    ['PER_INSTALLMENT', 50, '2026-07-08', false, false],
    ['DAILY', 50, '2026-07-09', false, false],
    ['DAILY', 50, '2026-07-08', true, false],
    ['PER_INSTALLMENT', 0, '2026-07-08', false, true],
  ])(
    'synchronizes %s fees only when needed',
    async (mode, value, calculatedDate, writes, deletes) => {
      const { db, deleteMany, upsert } = makeLateFeeDb({
        id: 'loan-1',
        lateFeeEnabled: true,
        lateFeeGraceDays: 5,
        lateFeeMode: mode,
        lateFeeCalculation: 'AMOUNT',
        lateFeeValue: value,
        portfolio: null,
        schedule: [
          {
            id: 'schedule-1',
            status: 'PENDING',
            amount: 1000,
            dueDate: new Date('2026-07-03T00:00:00Z'),
            lateFees: [
              { amount: 50, paid: false, paidAmount: 0, calculatedDate: new Date(calculatedDate) },
            ],
          },
        ],
      });
      await syncLoanLateFees('loan-1', new Date('2026-07-09T12:00:00Z'), db as never);
      expect(upsert).toHaveBeenCalledTimes(writes ? 1 : 0);
      expect(deleteMany).toHaveBeenCalledTimes(deletes ? 1 : 0);
    },
  );
  it('clears existing unpaid fees from a no-late-fee portfolio', async () => {
    const { db, deleteMany, upsert } = makeLateFeeDb({
      portfolio: { name: 'Sueldo 14', description: null },
      schedule: [{ lateFees: [{ paid: false }] }],
    });
    await syncLoanLateFees('loan-1', new Date('2026-07-09'), db as never);
    expect(deleteMany).toHaveBeenCalledWith({ where: { loanId: 'loan-1', paid: false } });
    expect(upsert).not.toHaveBeenCalled();
  });
});
