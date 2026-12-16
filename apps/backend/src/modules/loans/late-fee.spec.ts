import { calculateLateFee, syncLoanLateFees } from './late-fee';

function makeLateFeeDb(loan: unknown) {
  const deleteMany = jest.fn().mockResolvedValue({ count: 0 });
  const upsert = jest.fn().mockResolvedValue({});
  const db = {
    loan: { findUnique: jest.fn().mockResolvedValue(loan) },
    lateFee: { deleteMany, upsert },
  };
  return { db, deleteMany, upsert };
}

describe('calculateLateFee', () => {
  const base = {
    installmentAmount: 1000,
    dueDate: new Date('2026-07-01T00:00:00.000Z'),
    asOfDate: new Date('2026-07-09T00:00:00.000Z'),
    graceDays: 5,
    value: 5,
  };

  it('calculates one fixed fee per installment or a fee for every late day', () => {
    expect(calculateLateFee({ ...base, mode: 'PER_INSTALLMENT', calculation: 'PERCENTAGE' })).toBe(
      50,
    );
    expect(calculateLateFee({ ...base, mode: 'DAILY', calculation: 'AMOUNT', value: 10 })).toBe(30);
  });
});

describe('syncLoanLateFees', () => {
  it.each(['Regalía Diciembre', 'Sueldo 14'])(
    'skips fee creation and clears unpaid late fees for a %s portfolio',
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

      expect(deleteMany).toHaveBeenCalledWith({ where: { loanId: 'loan-1', paid: false } });
      expect(upsert).not.toHaveBeenCalled();
    },
  );
});
