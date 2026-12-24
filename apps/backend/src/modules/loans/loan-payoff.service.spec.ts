import { LoanPayoffService, type PayoffLoanLike } from './loan-payoff.service';

describe('LoanPayoffService', () => {
  const service = new LoanPayoffService();

  it('deducts interest already paid toward the current scheduled period', () => {
    const quote = service.quote(
      {
        id: 'loan-1',
        principal: 15000,
        interestRate: 24,
        interestType: 'FIXED',
        paymentFreq: 'MONTHLY',
        startDate: new Date('2026-06-01'),
        schedule: [
          {
            id: 's1',
            dueDate: new Date('2026-07-01'),
            amount: 1550,
            principalPart: 1250,
            interestPart: 300,
            paidAmount: 150,
          },
        ],
        payments: [
          {
            paymentDate: new Date('2026-06-03'),
            allocations: [
              { scheduleId: 's1', amount: 100, type: 'INTEREST' },
              { scheduleId: 's1', amount: 50, type: 'PRINCIPAL' },
            ],
          },
        ],
      },
      new Date('2026-06-06'),
    );
    expect(quote).toMatchObject({
      earnedInterest: 0,
      capitalOutstanding: 14950,
      totalToPay: 14950,
      unearnedInterestDiscount: 200,
    });
  });

  it('includes unpaid prior indefinite periods without charging paid interest again', () => {
    const quote = service.quote(
      {
        id: 'loan-1',
        principal: 5000,
        interestRate: 120,
        interestType: 'INDEFINITE',
        paymentFreq: 'MONTHLY',
        startDate: new Date('2026-01-01T00:00:00Z'),
        schedule: [
          {
            id: 's1',
            dueDate: new Date('2026-02-01T00:00:00Z'),
            amount: 500,
            principalPart: 0,
            interestPart: 500,
          },
          {
            id: 's2',
            dueDate: new Date('2026-03-01T00:00:00Z'),
            amount: 500,
            principalPart: 0,
            interestPart: 500,
          },
          {
            id: 's3',
            dueDate: new Date('2026-04-01T00:00:00Z'),
            amount: 500,
            principalPart: 0,
            interestPart: 500,
          },
        ],
        payments: [
          {
            paymentDate: new Date('2026-02-01T00:00:00Z'),
            allocations: [{ scheduleId: 's1', amount: 500, type: 'INTEREST' }],
          },
          {
            paymentDate: new Date('2026-03-01T00:00:00Z'),
            allocations: [{ scheduleId: 's2', amount: 125, type: 'INTEREST' }],
          },
          {
            paymentDate: new Date('2026-04-01T00:00:00Z'),
            allocations: [{ scheduleId: 's2', amount: 375, type: 'INTEREST' }],
          },
        ],
      },
      new Date('2026-03-18T00:00:00Z'),
    );
    expect(quote.earnedInterest).toBe(658);
    expect(quote.totalToPay).toBe(5658);
  });

  it.each(['FIXED', 'INDEFINITE'] as const)(
    'subtracts partial fee payments for %s payoff',
    (interestType) => {
      const quote = service.quote(
        {
          id: 'loan-1',
          principal: 5000,
          interestRate: 120,
          interestType,
          paymentFreq: 'MONTHLY',
          startDate: new Date('2026-01-01T00:00:00Z'),
          schedule: [],
          lateFees: [
            { amount: 500, paidAmount: 175, paid: false },
            { amount: 100, paidAmount: 150, paid: false },
            { amount: 200, paidAmount: 200, paid: true },
          ],
        },
        new Date('2026-01-01T00:00:00Z'),
      );
      expect(quote.fees).toBe(325);
      expect(quote.totalToPay).toBe(5325);
    },
  );

  it('prorates indefinite loan interest after a capital addition', () => {
    const quote = service.quote(
      {
        id: 'loan-1',
        principal: 8000,
        interestRate: 120,
        interestType: 'INDEFINITE',
        paymentFreq: 'MONTHLY',
        startDate: new Date('2026-05-25T00:00:00.000Z'),
        schedule: [],
        capitalMovements: [{ amount: 3000, effectiveDate: new Date('2026-06-20T00:00:00.000Z') }],
      },
      new Date('2026-06-25T00:00:00.000Z'),
    );

    expect(quote).toMatchObject({
      capitalOutstanding: 8000,
      earnedInterest: 550,
      dailyInterest: 26.67,
      daysGenerated: 30,
      totalToPay: 8550,
    });
  });

  it('does not charge the current indefinite interest twice after it was paid', () => {
    const dueDate = new Date('2026-06-25T00:00:00.000Z');
    const quote = service.quote(
      {
        id: 'loan-1',
        principal: 5000,
        interestRate: 120,
        interestType: 'INDEFINITE',
        paymentFreq: 'MONTHLY',
        startDate: new Date('2026-05-25T00:00:00.000Z'),
        schedule: [
          {
            id: 's1',
            dueDate,
            amount: 500,
            principalPart: 0,
            interestPart: 500,
            paidAmount: 500,
          },
        ],
        payments: [
          {
            paymentDate: dueDate,
            allocations: [{ scheduleId: 's1', amount: 500, type: 'INTEREST' }],
          },
        ],
      },
      dueDate,
    );

    expect(quote.earnedInterest).toBe(0);
    expect(quote.totalToPay).toBe(5000);
  });

  it('accrues exact whole-peso daily interest without jumping in RD$50 or RD$100 steps', () => {
    const quote = service.quote(
      {
        id: 'loan-1',
        principal: 5000,
        interestRate: 120,
        interestType: 'INDEFINITE',
        paymentFreq: 'MONTHLY',
        startDate: new Date('2026-05-25T00:00:00.000Z'),
        schedule: [],
      },
      new Date('2026-05-26T00:00:00.000Z'),
    );

    expect(quote.earnedInterest).toBe(17);
    expect(quote.totalToPay).toBe(5017);

    const exactPesoLoanQuote = service.quote(
      {
        id: 'loan-140',
        principal: 2000,
        interestRate: 84,
        interestType: 'INDEFINITE',
        paymentFreq: 'MONTHLY',
        startDate: new Date('2026-05-01T00:00:00.000Z'),
        schedule: [
          {
            id: 's1',
            dueDate: new Date('2026-06-01T00:00:00.000Z'),
            amount: 140,
            principalPart: 0,
            interestPart: 140,
          },
        ],
      },
      new Date('2026-05-16T00:00:00.000Z'),
    );

    expect(exactPesoLoanQuote).toMatchObject({
      capitalOutstanding: 2000,
      earnedInterest: 70,
      totalToPay: 2070,
      remainingContractBalance: 2140,
    });
  });

  it('discounts unearned interest for fixed loans paid early', () => {
    const quote = service.quote(
      {
        id: 'loan-1',
        principal: 120000,
        interestRate: 120,
        interestType: 'FIXED',
        paymentFreq: 'MONTHLY',
        startDate: new Date('2026-01-01T00:00:00.000Z'),
        schedule: [
          {
            id: 's1',
            dueDate: new Date('2026-02-01T00:00:00.000Z'),
            amount: 22000,
            principalPart: 10000,
            interestPart: 12000,
            paidAmount: 22000,
          },
          {
            id: 's2',
            dueDate: new Date('2026-03-01T00:00:00.000Z'),
            amount: 22000,
            principalPart: 10000,
            interestPart: 12000,
            paidAmount: 0,
          },
          {
            id: 's3',
            dueDate: new Date('2026-04-01T00:00:00.000Z'),
            amount: 22000,
            principalPart: 10000,
            interestPart: 12000,
            paidAmount: 0,
          },
        ],
        payments: [
          {
            allocations: [
              { scheduleId: 's1', amount: 12000, type: 'INTEREST' },
              { scheduleId: 's1', amount: 10000, type: 'PRINCIPAL' },
            ],
          },
        ],
      },
      new Date('2026-02-16T00:00:00.000Z'),
    );

    expect(quote.capitalOutstanding).toBe(110000);
    expect(quote.earnedInterest).toBe(6429);
    expect(quote.unearnedInterestDiscount).toBe(17571);
    expect(quote.totalToPay).toBe(116429);
    expect(quote).toMatchObject({
      elapsedLoanDays: 46,
      totalPaidSoFar: 22000,
      originalPrincipal: 120000,
      fairTotalToPay: 116429,
      remainingContractBalance: 134000,
      recommendedStrategy: 'FAIR_DAILY',
    });
  });

  function earlyLoan(): PayoffLoanLike {
    return {
      id: 'early-loan',
      principal: 10000,
      interestRate: 120,
      interestType: 'FIXED',
      paymentFreq: 'MONTHLY',
      startDate: new Date('2026-06-01'),
      schedule: [
        {
          id: 's1',
          dueDate: new Date('2026-07-01'),
          amount: 11000,
          principalPart: 10000,
          interestPart: 1000,
        },
      ],
    };
  }

  it('protects early scheduled interest without exceeding the unpaid contract', () => {
    const loan = earlyLoan();
    const quote = service.quote(loan, new Date('2026-06-04'));
    expect(quote).toMatchObject({
      elapsedLoanDays: 3,
      minInterestDays: 15,
      fairTotalToPay: 10100,
      minimumSafeTotal: 10000,
      protectedInterest: 500,
      protectedTotalToPay: 10500,
      remainingContractBalance: 11000,
      recommendedStrategy: 'PROTECTED_MINIMUM',
    });
    expect(quote.totalToPay).toBe(quote.fairTotalToPay);
    const capped = service.quote(loan, new Date('2026-06-04'), { minInterestDays: 60 });
    expect(capped.protectedTotalToPay).toBe(capped.remainingContractBalance);
  });

  it('disables early interest protection when the minimum is zero', () => {
    const quote = service.quote(earlyLoan(), new Date('2026-06-04'), { minInterestDays: 0 });
    expect(quote.minInterestDays).toBe(0);
    expect(quote.protectedTotalToPay).toBe(quote.fairTotalToPay);
    expect(quote.recommendedStrategy).toBe('FAIR_DAILY');
  });

  it('subtracts paid interest from protection and ignores payments after the quote date', () => {
    const loan = earlyLoan();
    loan.payments = [
      {
        amount: 215.25,
        paymentDate: new Date('2026-06-02'),
        allocations: [{ scheduleId: 's1', type: 'INTEREST', amount: 200 }],
      },
      {
        paymentDate: new Date('2026-07-02'),
        amount: 10000,
        allocations: [{ scheduleId: 's1', type: 'PRINCIPAL', amount: 10000 }],
      },
    ];
    const quote = service.quote(loan, new Date('2026-06-04'));
    expect(quote).toMatchObject({
      capitalOutstanding: 10000,
      totalPaidSoFar: 215.25,
      earnedInterest: 0,
      protectedInterest: 300,
      protectedTotalToPay: 10300,
      remainingContractBalance: 10800,
    });
  });

  it('protects indefinite interest and reconstructs original principal from paid capital', () => {
    const loan: PayoffLoanLike = {
      ...earlyLoan(),
      principal: 4000,
      interestRate: 180,
      interestType: 'INDEFINITE',
      schedule: [
        {
          id: 's1',
          dueDate: new Date('2026-07-01'),
          amount: 600,
          principalPart: 0,
          interestPart: 600,
        },
      ],
      payments: [
        {
          paymentDate: new Date('2026-06-02'),
          allocations: [
            { scheduleId: 's1', type: 'PRINCIPAL', amount: 1000 },
            { scheduleId: 's1', type: 'INTEREST', amount: 50 },
          ],
        },
        {
          paymentDate: new Date('2026-06-10'),
          allocations: [{ scheduleId: 's1', type: 'PRINCIPAL', amount: 2000 }],
        },
      ],
    };
    const quote = service.quote(loan, new Date('2026-06-04'));
    expect(quote).toMatchObject({
      elapsedLoanDays: 3,
      totalPaidSoFar: 1050,
      originalPrincipal: 5000,
      capitalOutstanding: 4000,
      earnedInterest: 10,
      protectedInterest: 250,
      fairTotalToPay: 4010,
      protectedTotalToPay: 4250,
      remainingContractBalance: 4550,
      recommendedStrategy: 'PROTECTED_MINIMUM',
    });
  });
});
