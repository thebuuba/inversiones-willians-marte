import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PaymentsService } from './payments.service';
import { LoanPayoffService } from '../loans/loan-payoff.service';
import { prisma } from '@inversiones/database';
import type { PortfolioScope } from '../../common/portfolio-scope';
import { getCachedEarlyPayoffMinInterestDays } from '../../common/settings-cache';
import { syncLoanLateFees } from '../loans/late-fee';

jest.mock('../loans/late-fee', () => ({ syncLoanLateFees: jest.fn() }));
jest.mock('../../common/settings-cache', () => ({
  getCachedEarlyPayoffMinInterestDays: jest.fn().mockResolvedValue(15),
}));

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };

jest.mock('@inversiones/database', () => ({
  prisma: {
    loan: {
      findUnique: jest.fn(),
    },
    payment: {
      findUnique: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

describe('PaymentsService', () => {
  let service: PaymentsService;

  const paymentDate = '2026-06-10';
  const schedule = {
    id: 'schedule-1',
    amount: 100,
    paidAmount: 0,
    interestPart: 20,
    status: 'PENDING',
    dueDate: new Date('2026-06-15'),
    paymentAllocs: [],
  };
  const loan = {
    id: 'loan-1',
    clientId: 1,
    status: 'ACTIVE',
    totalAmount: 100,
    schedule: [schedule],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [PaymentsService, LoanPayoffService],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('INTEREST_ONLY_SHIFT', () => {
    function shiftFixture() {
      const state = {
        id: 'loan-1',
        clientId: 1,
        status: 'ACTIVE',
        principal: 15000,
        balance: 18600,
        totalAmount: 18600,
        interestType: 'FIXED',
        interestRate: 24,
        paymentFreq: 'MONTHLY',
        startDate: new Date('2026-06-01'),
        endDate: new Date('2027-06-01'),
        payments: [],
        capitalMovements: [],
        schedule: Array.from({ length: 12 }, (_, index) => ({
          id: `schedule-${index + 1}`,
          dueDate: new Date(Date.UTC(2026, 6 + index, 1)),
          amount: 1550,
          principalPart: 1250,
          interestPart: 300,
          balanceAfter: 15000 - (index + 1) * 1250,
          paidAmount: 0,
          paidDate: null as Date | null,
          status: 'PENDING',
          paymentAllocs: [] as Array<{ type: string; amount: number }>,
          lateFees: [] as Array<{ id: string; amount: number; paidAmount: number; paid: boolean }>,
        })),
      };
      const assertFreeDueDate = (dueDate: Date, id?: string) => {
        if (state.schedule.some((row) => row.id !== id && +row.dueDate === +dueDate)) {
          throw new Error('Unique loan_id/due_date collision');
        }
      };
      const tx = {
        loan: {
          findUnique: jest.fn(() => Promise.resolve(structuredClone(state))),
          update: jest.fn(({ data }) => Promise.resolve(Object.assign(state, data))),
        },
        paymentSchedule: {
          update: jest.fn(({ where, data }) => {
            if (data.dueDate) assertFreeDueDate(data.dueDate, where.id);
            return Promise.resolve(
              Object.assign(state.schedule.find((row) => row.id === where.id)!, data),
            );
          }),
          create: jest.fn(({ data }) => {
            assertFreeDueDate(data.dueDate);
            const row = { id: 'adjustment', paymentAllocs: [], lateFees: [], ...data };
            state.schedule.push(row);
            return Promise.resolve(row);
          }),
          upsert: jest.fn(),
        },
        payment: { create: jest.fn().mockResolvedValue({ id: 'shift-payment', allocations: [] }) },
        lateFee: {
          update: jest.fn(({ where, data }) => {
            const fee =
              state.schedule.flatMap((row) => row.lateFees).find((row) => row.id === where.id) ??
              state.schedule.find((row) => row.id === where.scheduleId)?.lateFees[0];
            return Promise.resolve(Object.assign(fee!, data));
          }),
        },
        paymentPromise: { findMany: jest.fn().mockResolvedValue([]) },
        auditLog: { create: jest.fn() },
      };
      jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));
      const dto = {
        loanId: state.id,
        clientId: 1,
        amount: 50,
        paymentDate: '2026-06-06',
        applicationMode: 'INTEREST_ONLY_SHIFT' as const,
      };
      return { state, tx, dto };
    }

    it('shifts twelve installments without date collisions and preserves the exact remaining balance', async () => {
      const { state, tx, dto } = shiftFixture();
      const original = structuredClone(state.schedule);
      await service.create(adminScope, dto, 'user-1');

      expect(tx.paymentSchedule.update.mock.calls.map(([args]) => args.where.id)).toEqual(
        original.map((row) => row.id).reverse(),
      );
      for (const [index, row] of original.entries()) {
        expect(state.schedule[index]).toMatchObject({
          dueDate: new Date(Date.UTC(2026, 7 + index, 1)),
          amount: row.amount,
          principalPart: row.principalPart,
          paidAmount: 0,
        });
      }
      expect(tx.paymentSchedule.create).toHaveBeenCalledWith({
        data: {
          loanId: state.id,
          dueDate: original[0].dueDate,
          balanceAfter: 15000,
          amount: 50,
          principalPart: 0,
          interestPart: 50,
          paidAmount: 50,
          paidDate: new Date(dto.paymentDate),
          status: 'PAID',
        },
      });
      expect(state).toMatchObject({
        totalAmount: 18650,
        endDate: new Date('2027-07-01'),
        balance: 18600,
      });
      expect(tx.payment.create.mock.calls[0][0].data.allocations.create).toEqual([
        { scheduleId: 'adjustment', type: 'INTEREST', amount: 50 },
      ]);
      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          newValues: expect.objectContaining({ shiftedInstallments: 12 }),
        }),
      });
    });

    it('preserves previously paid installments and records only outstanding principal', async () => {
      const { state, tx, dto } = shiftFixture();
      for (const row of state.schedule.slice(0, 2)) {
        row.status = 'PAID';
        row.paidAmount = row.amount;
      }
      state.balance = 15500;
      const paidRows = structuredClone(state.schedule.slice(0, 2));
      await service.create(adminScope, { ...dto, interestAmount: 75, amount: 75 }, 'user-1');

      expect(state.schedule.slice(0, 2)).toEqual(paidRows);
      expect(state.schedule[12]).toMatchObject({
        dueDate: new Date('2026-09-01'),
        balanceAfter: 12500,
        principalPart: 0,
        paidAmount: 75,
      });
      expect(state).toMatchObject({ totalAmount: 18675, balance: 15500 });
      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          newValues: expect.objectContaining({ shiftedInstallments: 10 }),
        }),
      });
    });

    it('uses explicit interest and pays overridden fees on their original schedules', async () => {
      const { state, tx, dto } = shiftFixture();
      state.schedule[0].lateFees = [{ id: 'fee-1', amount: 400, paidAmount: 100, paid: false }];
      state.schedule[1].lateFees = [{ id: 'fee-2', amount: 200, paidAmount: 50, paid: false }];
      await service.create(
        adminScope,
        { ...dto, amount: 325.25, interestAmount: 125.25, lateFeeOverride: 200 },
        'user-1',
      );

      expect(tx.payment.create.mock.calls[0][0].data.allocations.create).toEqual([
        { scheduleId: 'schedule-1', type: 'PENALTY', amount: 200 },
        { scheduleId: 'adjustment', type: 'INTEREST', amount: 125.25 },
      ]);
      expect(state.schedule[0].lateFees[0]).toMatchObject({
        amount: 300,
        paidAmount: 300,
        paid: true,
      });
      expect(state.schedule[1].lateFees[0]).toMatchObject({
        amount: 50,
        paidAmount: 50,
        paid: true,
      });
      expect(state.schedule[12]).toMatchObject({ paidAmount: 125.25, status: 'PAID' });
      expect(state).toMatchObject({ totalAmount: 18725.25, balance: 18600 });
      expect(
        tx.paymentSchedule.update.mock.calls.some(([args]) => args.where.id === 'adjustment'),
      ).toBe(false);
    });

    it('quotes interest only after applying the fee override and allocates all unpaid fees', async () => {
      const { state, tx, dto } = shiftFixture();
      state.schedule[0].lateFees = [{ id: 'fee-1', amount: 400, paidAmount: 100, paid: false }];
      state.schedule[1].lateFees = [{ id: 'fee-2', amount: 200, paidAmount: 50, paid: false }];
      const quoteSpy = jest.spyOn(LoanPayoffService.prototype, 'quote');
      try {
        await service.create(adminScope, { ...dto, amount: 550, lateFeeOverride: 500 }, 'user-1');
        expect(quoteSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            lateFees: [
              expect.objectContaining({ amount: 450 }),
              expect.objectContaining({ amount: 200 }),
            ],
          }),
          new Date(dto.paymentDate),
        );
        expect(tx.payment.create.mock.calls[0][0].data.allocations.create).toEqual([
          { scheduleId: 'schedule-1', type: 'PENALTY', amount: 350 },
          { scheduleId: 'schedule-2', type: 'PENALTY', amount: 150 },
          { scheduleId: 'adjustment', type: 'INTEREST', amount: 50 },
        ]);
        expect(state.schedule.slice(0, 2).every((row) => row.lateFees[0].paid)).toBe(true);
        expect(state.balance).toBe(18600);
      } finally {
        quoteSpy.mockRestore();
      }
    });

    it.each([
      [
        'partial',
        'No se puede correr el calendario cuando la cuota actual ya tiene abonos parciales',
      ],
      ['indefinite', 'Los préstamos a plazo indefinido no requieren correr cuotas'],
      ['empty', 'No hay cuotas pendientes para correr'],
      ['zero', 'El interés a cobrar debe ser mayor a cero'],
      ['mismatch', 'El monto debe coincidir con el interés generado más la mora pendiente'],
    ])('rejects %s without shifting or creating a payment', async (scenario, message) => {
      const { state, tx, dto } = shiftFixture();
      if (scenario === 'partial') state.schedule[0].paidAmount = 1;
      if (scenario === 'indefinite') state.interestType = 'INDEFINITE';
      if (scenario === 'empty') state.schedule = [];
      await expect(
        service.create(
          adminScope,
          {
            ...dto,
            ...(scenario === 'zero' ? { interestAmount: 0 } : {}),
            ...(scenario === 'mismatch' ? { amount: 51 } : {}),
          },
          'user-1',
        ),
      ).rejects.toThrow(message);
      expect(tx.paymentSchedule.update).not.toHaveBeenCalled();
      expect(tx.paymentSchedule.create).not.toHaveBeenCalled();
      expect(tx.paymentSchedule.upsert).not.toHaveBeenCalled();
      expect(tx.payment.create).not.toHaveBeenCalled();
    });
  });

  describe('PAYOFF', () => {
    function payoffFixture(interestType: 'FIXED' | 'INDEFINITE') {
      const state = {
        id: 'loan-1',
        clientId: 1,
        status: 'ACTIVE',
        principal: 15000,
        balance: interestType === 'INDEFINITE' ? 15000 : 18000,
        totalAmount: interestType === 'INDEFINITE' ? 300 : 18000,
        interestType,
        interestRate: 24,
        paymentFreq: 'MONTHLY',
        startDate: new Date('2026-06-01'),
        payments: [],
        capitalMovements: [],
        schedule: Array.from({ length: interestType === 'INDEFINITE' ? 1 : 12 }, (_, index) => ({
          id: `schedule-${index + 1}`,
          dueDate: new Date(Date.UTC(2026, 6 + index, 1)),
          amount: interestType === 'INDEFINITE' ? 300 : 1550,
          principalPart: interestType === 'INDEFINITE' ? 0 : 1250,
          interestPart: 300,
          paidAmount: 0,
          status: 'PENDING',
          paymentAllocs: [] as Array<{ type: string; amount: number }>,
          lateFees: [] as Array<{ id: string; amount: number; paidAmount: number; paid: boolean }>,
        })),
      };
      const tx = {
        loan: {
          findUnique: jest.fn(() => Promise.resolve(structuredClone(state))),
          update: jest.fn(({ data }) => Promise.resolve(Object.assign(state, data))),
        },
        paymentSchedule: {
          update: jest.fn(({ where, data }) =>
            Promise.resolve(
              Object.assign(state.schedule.find((row) => row.id === where.id)!, data),
            ),
          ),
          upsert: jest.fn(),
        },
        payment: { create: jest.fn().mockResolvedValue({ id: 'payoff-payment', allocations: [] }) },
        lateFee: {
          update: jest.fn(({ where, data }) => {
            const row = state.schedule.find(
              (s) => s.id === where.scheduleId || s.lateFees.some((fee) => fee.id === where.id),
            )!;
            return Promise.resolve(Object.assign(row.lateFees[0], data));
          }),
        },
        paymentPromise: { findMany: jest.fn().mockResolvedValue([]) },
        auditLog: { create: jest.fn() },
      };
      jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));
      return { state, tx };
    }

    it.each(['FIXED', 'INDEFINITE'] as const)(
      'settles %s using five days of earned interest and closes the loan',
      async (interestType) => {
        const { state, tx } = payoffFixture(interestType);
        // Scheduled quotes round RD$50; indefinite quotes retain their existing RD$100 rounding.
        const earnedInterest = interestType === 'INDEFINITE' ? 100 : 50;
        await service.create(
          adminScope,
          {
            loanId: state.id,
            clientId: 1,
            amount: 15000 + earnedInterest,
            paymentDate: '2026-06-06',
            applicationMode: 'PAYOFF',
          },
          'user-1',
        );

        expect(tx.payment.create.mock.calls[0][0].data.allocations.create).toEqual([
          { scheduleId: 'schedule-1', type: 'INTEREST', amount: earnedInterest },
          { scheduleId: 'schedule-1', type: 'PRINCIPAL', amount: 15000 },
        ]);
        expect(state).toMatchObject({ balance: 0, status: 'PAID' });
        if (interestType === 'INDEFINITE') expect(state.principal).toBe(0);
        expect(state.schedule[0]).toMatchObject({
          amount: interestType === 'INDEFINITE' ? earnedInterest : 15000 + earnedInterest,
          interestPart: earnedInterest,
          status: 'PAID',
          paidDate: new Date('2026-06-06'),
        });
        expect(state.schedule[0].paidAmount).toBe(state.schedule[0].amount);
        expect(state.schedule.slice(1).every((row) => row.status === 'CANCELLED')).toBe(true);
        expect(tx.paymentSchedule.upsert).not.toHaveBeenCalled();
        if (interestType === 'FIXED') expect(state.totalAmount).toBe(15050);
        else expect(state.totalAmount).toBe(earnedInterest);
        expect(tx.auditLog.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            action: 'PAYMENT_CREATED',
            newValues: expect.objectContaining({
              applicationMode: 'PAYOFF',
              payoffStrategy: 'FAIR_DAILY',
              agreedInterest: earnedInterest,
              unearnedInterestDiscount: interestType === 'FIXED' ? 3550 : 200,
            }),
          }),
        });
      },
    );

    it.each(['FIXED', 'INDEFINITE'] as const)(
      'accepts protected %s payoff and persists the agreed interest',
      async (interestType) => {
        const { state, tx } = payoffFixture(interestType);
        const quote = new LoanPayoffService().quote(
          state as Parameters<LoanPayoffService['quote']>[0],
          new Date('2026-06-06'),
        );
        expect(quote.protectedTotalToPay).toBeGreaterThan(quote.fairTotalToPay);
        await service.create(
          adminScope,
          {
            loanId: state.id,
            clientId: 1,
            amount: quote.protectedTotalToPay,
            paymentDate: '2026-06-06',
            applicationMode: 'PAYOFF',
          },
          'user-1',
        );
        const settled =
          interestType === 'INDEFINITE' ? quote.protectedInterest : quote.protectedTotalToPay;
        expect(state.schedule[0]).toMatchObject({
          interestPart: quote.protectedInterest,
          amount: settled,
          paidAmount: settled,
          status: 'PAID',
        });
        expect(state.totalAmount).toBe(settled);
        expect(tx.auditLog.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            newValues: expect.objectContaining({
              payoffStrategy: 'PROTECTED_MINIMUM',
              agreedInterest: quote.protectedInterest,
              unearnedInterestDiscount: quote.remainingContractBalance - quote.protectedTotalToPay,
            }),
          }),
        });
      },
    );

    it.each(['FIXED', 'INDEFINITE'] as const)(
      'accepts custom %s payoff to the exact cent',
      async (interestType) => {
        const { state, tx } = payoffFixture(interestType);
        await service.create(
          adminScope,
          {
            loanId: state.id,
            clientId: 1,
            amount: 15123.45,
            paymentDate: '2026-06-06',
            applicationMode: 'PAYOFF',
          },
          'user-1',
        );
        const settled = interestType === 'INDEFINITE' ? 123.45 : 15123.45;
        expect(state.schedule[0]).toMatchObject({
          interestPart: 123.45,
          amount: settled,
          paidAmount: settled,
          status: 'PAID',
        });
        expect(state.totalAmount).toBe(settled);
        expect(tx.payment.create.mock.calls[0][0].data.allocations.create).toEqual([
          { scheduleId: 'schedule-1', type: 'INTEREST', amount: 123.45 },
          { scheduleId: 'schedule-1', type: 'PRINCIPAL', amount: 15000 },
        ]);
        expect(tx.auditLog.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            newValues: expect.objectContaining({
              payoffStrategy: 'CUSTOM_AGREED',
              agreedInterest: 123.45,
              unearnedInterestDiscount: interestType === 'FIXED' ? 3476.55 : 176.55,
            }),
          }),
        });
      },
    );

    it.each(['FIXED', 'INDEFINITE'] as const)(
      'accepts the minimum safe %s payoff with no interest',
      async (interestType) => {
        const { state, tx } = payoffFixture(interestType);
        await service.create(
          adminScope,
          {
            loanId: state.id,
            clientId: 1,
            amount: 15000,
            paymentDate: '2026-06-06',
            applicationMode: 'PAYOFF',
          },
          'user-1',
        );
        expect(state.schedule[0].interestPart).toBe(0);
        expect(tx.payment.create.mock.calls[0][0].data.allocations.create).toEqual([
          { scheduleId: 'schedule-1', type: 'PRINCIPAL', amount: 15000 },
        ]);
      },
    );

    it('loads the protection setting once before transaction retries', async () => {
      const { state } = payoffFixture('FIXED');
      jest.mocked(prisma.$transaction).mockRejectedValueOnce({ code: 'P2034' });
      await service.create(
        adminScope,
        {
          loanId: state.id,
          clientId: 1,
          amount: 15150,
          paymentDate: '2026-06-06',
          applicationMode: 'PAYOFF',
        },
        'user-1',
      );
      expect(getCachedEarlyPayoffMinInterestDays).toHaveBeenCalledTimes(1);
      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['FIXED', 14999.99, 'El monto de saldo no puede ser menor al capital pendiente más la mora'],
      [
        'INDEFINITE',
        14999.99,
        'El monto de saldo no puede ser menor al capital pendiente más la mora',
      ],
      ['FIXED', 18600.01, 'El monto de saldo supera el balance total pendiente del contrato'],
      ['INDEFINITE', 15300.01, 'El monto de saldo supera el balance total pendiente del contrato'],
    ] as const)(
      'rejects %s payoff amount %s outside the safe bounds',
      async (interestType, amount, message) => {
        const { state, tx } = payoffFixture(interestType);
        await expect(
          service.create(
            adminScope,
            {
              loanId: state.id,
              clientId: 1,
              amount,
              paymentDate: '2026-06-06',
              applicationMode: 'PAYOFF',
            },
            'user-1',
          ),
        ).rejects.toThrow(message);
        expect(tx.payment.create).not.toHaveBeenCalled();
        expect(tx.loan.update).not.toHaveBeenCalled();
        expect(tx.paymentSchedule.update).not.toHaveBeenCalled();
      },
    );

    it('quotes the effective overridden mora and settles every unpaid penalty', async () => {
      const { state, tx } = payoffFixture('FIXED');
      state.schedule[0].lateFees = [{ id: 'fee-1', amount: 400, paidAmount: 100, paid: false }];
      state.schedule[1].lateFees = [{ id: 'fee-2', amount: 200, paidAmount: 50, paid: false }];
      await service.create(
        adminScope,
        {
          loanId: state.id,
          clientId: 1,
          amount: 15250,
          lateFeeOverride: 200,
          paymentDate: '2026-06-06',
          applicationMode: 'PAYOFF',
        },
        'user-1',
      );
      expect(tx.payment.create.mock.calls[0][0].data.allocations.create).toEqual([
        { scheduleId: 'schedule-1', type: 'PENALTY', amount: 200 },
        { scheduleId: 'schedule-1', type: 'INTEREST', amount: 50 },
        { scheduleId: 'schedule-1', type: 'PRINCIPAL', amount: 15000 },
      ]);
      expect(state.schedule[0].lateFees[0]).toMatchObject({
        amount: 300,
        paidAmount: 300,
        paid: true,
      });
      expect(state.schedule[1].lateFees[0]).toMatchObject({
        amount: 50,
        paidAmount: 50,
        paid: true,
      });
      expect(state.balance).toBe(0);
    });

    it('allocates unpaid mora across multiple schedules before closing them', async () => {
      const { state, tx } = payoffFixture('FIXED');
      state.schedule[0].lateFees = [{ id: 'fee-1', amount: 400, paidAmount: 100, paid: false }];
      state.schedule[1].lateFees = [{ id: 'fee-2', amount: 200, paidAmount: 50, paid: false }];
      await service.create(
        adminScope,
        {
          loanId: state.id,
          clientId: 1,
          amount: 15500,
          paymentDate: '2026-06-06',
          applicationMode: 'PAYOFF',
        },
        'user-1',
      );
      expect(tx.payment.create.mock.calls[0][0].data.allocations.create).toEqual([
        { scheduleId: 'schedule-1', type: 'PENALTY', amount: 300 },
        { scheduleId: 'schedule-2', type: 'PENALTY', amount: 150 },
        { scheduleId: 'schedule-1', type: 'INTEREST', amount: 50 },
        { scheduleId: 'schedule-1', type: 'PRINCIPAL', amount: 15000 },
      ]);
      expect(state.schedule.slice(0, 2).every((row) => row.lateFees[0].paid)).toBe(true);
      expect(state).toMatchObject({ balance: 0, status: 'PAID', totalAmount: 15050 });
    });

    it('uses capital movements when accruing indefinite payoff interest', async () => {
      const { state, tx } = payoffFixture('INDEFINITE');
      state.principal = 18000;
      (state.capitalMovements as unknown[]) = [
        { amount: 3000, effectiveDate: new Date('2026-06-04') },
      ];
      await service.create(
        adminScope,
        {
          loanId: state.id,
          clientId: 1,
          amount: 18100,
          paymentDate: '2026-06-06',
          applicationMode: 'PAYOFF',
        },
        'user-1',
      );
      expect(tx.loan.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            payments: { include: { allocations: true } },
            capitalMovements: true,
          }),
        }),
      );
      expect(tx.payment.create.mock.calls[0][0].data.allocations.create).toEqual([
        { scheduleId: 'schedule-1', type: 'INTEREST', amount: 100 },
        { scheduleId: 'schedule-1', type: 'PRINCIPAL', amount: 18000 },
      ]);
      expect(state).toMatchObject({ principal: 0, balance: 0, status: 'PAID' });
    });

    it.each([0, 73.45])(
      'keeps prior partial allocations with agreed interest %s',
      async (agreedInterest) => {
        const { state, tx } = payoffFixture('FIXED');
        state.schedule[0].paidAmount = 150;
        state.schedule[0].status = 'PARTIAL';
        state.schedule[0].paymentAllocs = [
          { type: 'INTEREST', amount: 100 },
          { type: 'PRINCIPAL', amount: 50 },
        ];
        // Include historical allocations in the quote, as the real database relation does.
        (state.payments as unknown[]) = [
          {
            paymentDate: new Date('2026-06-03'),
            allocations: state.schedule[0].paymentAllocs.map((allocation) => ({
              ...allocation,
              scheduleId: 'schedule-1',
            })),
          },
        ];
        await service.create(
          adminScope,
          {
            loanId: state.id,
            clientId: 1,
            amount: 14950 + agreedInterest,
            paymentDate: '2026-06-06',
            applicationMode: 'PAYOFF',
          },
          'user-1',
        );
        expect(state.schedule[0]).toMatchObject({
          amount: 15100 + agreedInterest,
          paidAmount: 15100 + agreedInterest,
          principalPart: 15000,
          interestPart: 100 + agreedInterest,
          status: 'PAID',
        });
        expect(tx.payment.create.mock.calls[0][0].data.allocations.create).toContainEqual({
          scheduleId: 'schedule-1',
          type: 'PRINCIPAL',
          amount: 14950,
        });
        expect(state).toMatchObject({
          totalAmount: 15100 + agreedInterest,
          balance: 0,
          status: 'PAID',
        });
      },
    );

    it('rejects payoff without a pending target instead of generating an indefinite row', async () => {
      const { state, tx } = payoffFixture('INDEFINITE');
      state.schedule[0].status = 'PAID';
      state.schedule[0].paidAmount = 300;
      await expect(
        service.create(
          adminScope,
          {
            loanId: state.id,
            clientId: 1,
            amount: 15000,
            paymentDate: '2026-06-06',
            applicationMode: 'PAYOFF',
          },
          'user-1',
        ),
      ).rejects.toThrow('No hay cuotas pendientes para saldar');
      expect(tx.paymentSchedule.upsert).not.toHaveBeenCalled();
      expect(tx.payment.create).not.toHaveBeenCalled();
    });
  });

  it('marks a fully paid schedule as paid when one payment allocates interest and principal', async () => {
    const paymentScheduleUpdate = jest.fn();
    const loanUpdate = jest.fn();
    const tx = {
      payment: {
        create: jest.fn().mockResolvedValue({ id: 'payment-1', allocations: [] }),
      },
      paymentSchedule: {
        update: paymentScheduleUpdate,
      },
      paymentPromise: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      loan: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(loan)
          .mockResolvedValueOnce({
            ...loan,
            schedule: [{ ...schedule, paidAmount: 100, status: 'PAID' }],
          }),
        update: loanUpdate,
      },
      auditLog: {
        create: jest.fn(),
      },
    };

    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.create(
      adminScope,
      {
        loanId: 'loan-1',
        clientId: 1,
        amount: 100,
        paymentDate,
      },
      'user-1',
    );

    expect(paymentScheduleUpdate).toHaveBeenCalledWith({
      where: { id: 'schedule-1' },
      data: {
        status: 'PAID',
        paidDate: new Date(paymentDate),
        paidAmount: 100,
      },
    });
    expect(loanUpdate).toHaveBeenCalledWith({
      where: { id: 'loan-1' },
      data: {
        balance: 0,
        status: 'PAID',
      },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'LOAN_STATUS_CHANGED',
        entityType: 'Loan',
        entityId: 'loan-1',
        clientId: 1,
        oldValues: { status: 'ACTIVE' },
        newValues: { status: 'PAID', balance: 0 },
      }),
    });
  });

  it('writes an audit event when a payment is created', async () => {
    const auditCreate = jest.fn();
    const tx = {
      payment: {
        create: jest.fn().mockResolvedValue({ id: 'payment-1', amount: 100, allocations: [] }),
      },
      paymentSchedule: {
        update: jest.fn(),
      },
      paymentPromise: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      loan: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(loan)
          .mockResolvedValueOnce({
            ...loan,
            schedule: [{ ...schedule, paidAmount: 100, status: 'PAID' }],
          }),
        update: jest.fn(),
      },
      auditLog: {
        create: auditCreate,
      },
    };

    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.create(
      adminScope,
      {
        loanId: 'loan-1',
        clientId: 1,
        amount: 100,
        paymentDate,
      },
      'user-1',
    );

    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'PAYMENT_CREATED',
        entityType: 'Payment',
        entityId: 'payment-1',
        clientId: 1,
        newValues: expect.objectContaining({
          loanId: 'loan-1',
          amount: 100,
          affectsBalance: true,
        }),
      }),
    });
  });

  it('persists affectsBalance false on create when specified and defaults to true when omitted', async () => {
    const paymentCreate = jest.fn().mockResolvedValue({ id: 'payment-1', allocations: [] });
    const auditCreate = jest.fn();
    const makeTx = () => ({
      payment: { create: paymentCreate },
      paymentSchedule: { update: jest.fn() },
      paymentPromise: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn() },
      loan: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(loan)
          .mockResolvedValueOnce({
            ...loan,
            schedule: [{ ...schedule, paidAmount: 100, status: 'PAID' }],
          }),
        update: jest.fn(),
      },
      auditLog: { create: auditCreate },
    });

    jest.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(makeTx() as any));
    await service.create(
      adminScope,
      { loanId: 'loan-1', clientId: 1, amount: 100, paymentDate, affectsBalance: false },
      'user-1',
    );
    expect(paymentCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ affectsBalance: false }),
      }),
    );
    expect(auditCreate).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        newValues: expect.objectContaining({ affectsBalance: false }),
      }),
    });

    jest.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(makeTx() as any));
    await service.create(
      adminScope,
      { loanId: 'loan-1', clientId: 1, amount: 100, paymentDate },
      'user-1',
    );
    expect(paymentCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ affectsBalance: true }),
      }),
    );
  });

  it('allocates and marks a late fee as paid with its installment', async () => {
    const paymentCreate = jest.fn().mockResolvedValue({ id: 'payment-1', allocations: [] });
    const lateFeeUpdate = jest.fn();
    const tx = {
      payment: { create: paymentCreate },
      paymentSchedule: { update: jest.fn() },
      lateFee: { update: lateFeeUpdate },
      paymentPromise: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      loan: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            ...loan,
            schedule: [
              {
                ...schedule,
                lateFees: [{ amount: 10, paidAmount: 0, paid: false }],
              },
            ],
          })
          .mockResolvedValueOnce({
            ...loan,
            schedule: [{ ...schedule, paidAmount: 100, status: 'PAID' }],
          }),
        update: jest.fn(),
      },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.create(
      adminScope,
      { loanId: 'loan-1', clientId: 1, amount: 110, paymentDate },
      'user-1',
    );

    expect(paymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          allocations: {
            create: [
              { scheduleId: 'schedule-1', amount: 20, type: 'INTEREST' },
              { scheduleId: 'schedule-1', amount: 80, type: 'PRINCIPAL' },
              { scheduleId: 'schedule-1', amount: 10, type: 'PENALTY' },
            ],
          },
        }),
      }),
    );
    expect(lateFeeUpdate).toHaveBeenCalledWith({
      where: { scheduleId: 'schedule-1' },
      data: { paidAmount: 10, paid: true },
    });
  });

  it('keeps indefinite loans active with principal balance after interest payment', async () => {
    const loanUpdate = jest.fn();
    const paymentScheduleUpsert = jest.fn().mockResolvedValue({
      id: 'schedule-2',
      dueDate: new Date('2026-07-15'),
      amount: 600,
      paidAmount: null,
      status: 'PENDING',
    });
    const tx = {
      payment: {
        create: jest.fn().mockResolvedValue({ id: 'payment-1', amount: 591.06, allocations: [] }),
      },
      paymentSchedule: {
        update: jest.fn(),
        upsert: paymentScheduleUpsert,
      },
      paymentPromise: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      loan: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            ...loan,
            principal: 39404,
            interestRate: 18,
            interestType: 'INDEFINITE',
            paymentFreq: 'MONTHLY',
            startDate: new Date('2026-05-15'),
            totalAmount: 591.06,
            schedule: [{ ...schedule, amount: 591.06, interestPart: 591.06 }],
          })
          .mockResolvedValueOnce({
            ...loan,
            principal: 39404,
            interestType: 'INDEFINITE',
            totalAmount: 591.06,
            schedule: [{ ...schedule, amount: 591.06, paidAmount: 591.06, status: 'PAID' }],
          }),
        update: loanUpdate,
      },
      auditLog: {
        create: jest.fn(),
      },
    };

    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.create(
      adminScope,
      {
        loanId: 'loan-1',
        clientId: 1,
        amount: 591.06,
        paymentDate,
      },
      'user-1',
    );

    expect(loanUpdate).toHaveBeenCalledWith({
      where: { id: 'loan-1' },
      data: {
        balance: 39404,
        status: 'ACTIVE',
      },
    });
    expect(paymentScheduleUpsert).toHaveBeenCalledWith({
      where: {
        loanId_dueDate: { loanId: 'loan-1', dueDate: new Date('2026-07-15') },
      },
      update: {},
      create: {
        loanId: 'loan-1',
        dueDate: new Date('2026-07-15'),
        amount: 600,
        principalPart: 0,
        interestPart: 600,
        balanceAfter: 39404,
      },
    });
  });

  it('repairs an active indefinite loan that has no pending schedule before collecting', async () => {
    const paidSchedule = {
      ...schedule,
      dueDate: new Date('2026-06-15'),
      amount: 600,
      interestPart: 600,
      paidAmount: 600,
      status: 'PAID',
    };
    const createdSchedules: any[] = [];
    const tx = {
      payment: { create: jest.fn().mockResolvedValue({ id: 'payment-2', allocations: [] }) },
      paymentSchedule: {
        update: jest.fn(),
        upsert: jest.fn().mockImplementation(({ create }) => {
          const created = {
            ...create,
            id: `schedule-${createdSchedules.length + 2}`,
            paidAmount: null,
            status: 'PENDING',
          };
          createdSchedules.push(created);
          return created;
        }),
      },
      paymentPromise: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn() },
      loan: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            ...loan,
            principal: 40000,
            interestRate: 18,
            interestType: 'INDEFINITE',
            paymentFreq: 'MONTHLY',
            startDate: new Date('2026-05-15'),
            schedule: [paidSchedule],
          })
          .mockResolvedValueOnce({
            ...loan,
            principal: 40000,
            interestType: 'INDEFINITE',
            schedule: [paidSchedule, ...createdSchedules],
          }),
        update: jest.fn(),
      },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.create(
      adminScope,
      { loanId: 'loan-1', clientId: 1, amount: 600, paymentDate },
      'user-1',
    );

    expect(tx.paymentSchedule.upsert).toHaveBeenCalledTimes(2);
    expect(createdSchedules.map((item) => item.dueDate)).toEqual([
      new Date('2026-07-15'),
      new Date('2026-08-15'),
    ]);
  });

  it('rejects a payment when the supplied client does not own the loan', async () => {
    const tx = { loan: { findUnique: jest.fn().mockResolvedValue(loan) } };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await expect(
      service.create(
        adminScope,
        { loanId: 'loan-1', clientId: 999, amount: 100, paymentDate },
        'user-1',
      ),
    ).rejects.toThrow('Payment client does not match the loan client');
  });

  it('fulfills the oldest open promise when its payment is registered', async () => {
    const promiseUpdate = jest.fn();
    const tx = {
      payment: {
        create: jest.fn().mockResolvedValue({ id: 'payment-1', allocations: [] }),
      },
      paymentSchedule: { update: jest.fn() },
      paymentPromise: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'promise-1',
            interactionId: 'interaction-1',
            amount: 100,
            fulfilledAmount: 0,
            status: 'PENDING',
          },
        ]),
        update: promiseUpdate,
      },
      task: { updateMany: jest.fn() },
      loan: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(loan)
          .mockResolvedValueOnce({
            ...loan,
            schedule: [{ ...schedule, paidAmount: 100, status: 'PAID' }],
          }),
        update: jest.fn(),
      },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.create(
      adminScope,
      { loanId: 'loan-1', clientId: 1, amount: 100, paymentDate },
      'user-1',
    );

    expect(promiseUpdate).toHaveBeenCalledWith({
      where: { id: 'promise-1' },
      data: { fulfilledAmount: 100, status: 'FULFILLED' },
    });
    expect(tx.task.updateMany).toHaveBeenCalledWith({
      where: { collectionInteractionId: 'interaction-1', status: { not: 'COMPLETED' } },
      data: { status: 'COMPLETED' },
    });
  });

  it('rejects an amount greater than the outstanding scheduled balance', async () => {
    const tx = { loan: { findUnique: jest.fn().mockResolvedValue(loan) } };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await expect(
      service.create(
        adminScope,
        { loanId: 'loan-1', clientId: 1, amount: 101, paymentDate },
        'user-1',
      ),
    ).rejects.toThrow('Payment exceeds the outstanding scheduled balance');
  });

  it('allocates only the remaining interest on a partially paid schedule', async () => {
    const paymentCreate = jest.fn().mockResolvedValue({ id: 'payment-2', allocations: [] });
    const partiallyPaidSchedule = {
      ...schedule,
      paidAmount: 10,
      status: 'PARTIAL',
      paymentAllocs: [{ amount: 10, type: 'INTEREST' }],
    };
    const tx = {
      payment: { create: paymentCreate },
      paymentSchedule: { update: jest.fn() },
      paymentPromise: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      loan: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({ ...loan, schedule: [partiallyPaidSchedule] })
          .mockResolvedValueOnce({
            ...loan,
            schedule: [{ ...partiallyPaidSchedule, paidAmount: 100, status: 'PAID' }],
          }),
        update: jest.fn(),
      },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.create(
      adminScope,
      { loanId: 'loan-1', clientId: 1, amount: 90, paymentDate },
      'user-1',
    );

    expect(paymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          allocations: {
            create: [
              { scheduleId: 'schedule-1', amount: 10, type: 'INTEREST' },
              { scheduleId: 'schedule-1', amount: 80, type: 'PRINCIPAL' },
            ],
          },
        }),
      }),
    );
  });

  function collectionFixture(initialStatus = 'PENDING', paidAmount = 0, feePaidAmount = 0) {
    const installment = {
      ...schedule,
      status: initialStatus,
      paidAmount,
      lateFees: [{ amount: 10, paidAmount: feePaidAmount, paid: false }],
    };
    const currentLoan = { ...loan, schedule: [installment] };
    const tx = {
      loan: {
        findUnique: jest
          .fn()
          .mockImplementation(() => Promise.resolve(structuredClone(currentLoan))),
        update: jest.fn(),
      },
      payment: { create: jest.fn().mockResolvedValue({ id: 'payment-new' }) },
      paymentSchedule: {
        update: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(Object.assign(installment, data))),
      },
      lateFee: {
        update: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve(Object.assign(installment.lateFees[0], data)),
          ),
      },
      paymentPromise: { findMany: jest.fn().mockResolvedValue([]) },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));
    return { installment, tx, currentLoan };
  }

  it.each([100, 105])(
    'keeps an installment and loan open when payment %s leaves late fees unpaid, then collects the rest',
    async (amount) => {
      const { installment, tx } = collectionFixture();
      await service.create(
        adminScope,
        { loanId: loan.id, clientId: 1, amount, paymentDate },
        'user-1',
      );

      expect(installment.status).toBe('PARTIAL');
      expect(installment.paidAmount).toBe(100);
      expect(tx.loan.update).toHaveBeenLastCalledWith({
        where: { id: loan.id },
        data: { balance: 0, status: 'ACTIVE' },
      });

      await service.create(
        adminScope,
        { loanId: loan.id, clientId: 1, amount: 110 - amount, paymentDate },
        'user-1',
      );
      expect(tx.payment.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            allocations: {
              create: [{ scheduleId: schedule.id, amount: 110 - amount, type: 'PENALTY' }],
            },
          }),
        }),
      );
      expect(installment.status).toBe('PAID');
      expect(installment.lateFees[0]).toMatchObject({ paidAmount: 10, paid: true });
      expect(tx.loan.update).toHaveBeenLastCalledWith({
        where: { id: loan.id },
        data: { balance: 0, status: 'PAID' },
      });
    },
  );

  it('collects remaining fees from legacy installments already marked PAID', async () => {
    const { installment, tx } = collectionFixture('PAID', 100, 4);
    await service.create(
      adminScope,
      { loanId: loan.id, clientId: 1, amount: 6, paymentDate },
      'user-1',
    );
    expect(installment.status).toBe('PAID');
    expect(tx.lateFee.update).toHaveBeenCalledWith({
      where: { scheduleId: schedule.id },
      data: { paidAmount: 10, paid: true },
    });
    expect(tx.paymentSchedule.update).toHaveBeenCalledWith({
      where: { id: schedule.id },
      data: { status: 'PAID', paidDate: new Date(paymentDate), paidAmount: 100 },
    });
  });

  it('retries serialization conflicts before creating a payment', async () => {
    const { tx } = collectionFixture();
    jest.mocked(prisma.$transaction).mockRejectedValueOnce({ code: 'P2034' });
    await service.create(
      adminScope,
      { loanId: loan.id, clientId: 1, amount: 110, paymentDate },
      'user-1',
    );
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(tx.payment.create).toHaveBeenCalledTimes(1);
  });

  it('does not renew an indefinite installment while its late fee remains unpaid', async () => {
    const { tx, installment, currentLoan } = collectionFixture();
    Object.assign(currentLoan, {
      interestType: 'INDEFINITE',
      principal: 1000,
      interestRate: 120,
      paymentFreq: 'MONTHLY',
      startDate: new Date('2026-05-15'),
    });
    installment.interestPart = 100;
    await service.create(
      adminScope,
      { loanId: loan.id, clientId: 1, amount: 105, paymentDate },
      'user-1',
    );
    expect(installment.status).toBe('PARTIAL');
    expect(installment.lateFees[0]).toMatchObject({ paidAmount: 5, paid: false });
    expect(tx.loan.update).toHaveBeenCalledTimes(1);
    expect(tx.loan.update).toHaveBeenLastCalledWith({
      where: { id: loan.id },
      data: { balance: 1000, status: 'ACTIVE' },
    });
  });

  describe('update', () => {
    const paymentDateValue = new Date(paymentDate);
    const header = { id: 'payment-1', loanId: loan.id, clientId: 1 };
    const existingPayment = {
      id: 'payment-1',
      loanId: loan.id,
      clientId: 1,
      amount: 100,
      paymentDate: paymentDateValue,
      paymentMethod: 'CASH',
      reference: null,
      notes: null,
      allocations: [],
    };

    it('updates payment metadata without recalculating schedules when amount and paymentDate are unchanged', async () => {
      const paymentUpdate = jest.fn();
      const loanFindUnique = jest.fn();
      const paymentScheduleUpdate = jest.fn();
      const auditCreate = jest.fn();
      const tx = {
        payment: {
          findUnique: jest
            .fn()
            .mockResolvedValueOnce(existingPayment)
            .mockResolvedValueOnce({
              ...existingPayment,
              paymentMethod: 'TRANSFER',
              reference: 'REF-1',
              notes: 'Pago verificado',
            }),
          update: paymentUpdate,
        },
        loan: { findUnique: loanFindUnique },
        paymentSchedule: { update: paymentScheduleUpdate },
        paymentAllocation: { deleteMany: jest.fn(), createMany: jest.fn() },
        auditLog: { create: auditCreate },
      };

      jest.mocked(prisma.payment.findUnique).mockResolvedValue(header as any);
      jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

      await service.update(
        adminScope,
        'payment-1',
        { paymentMethod: 'TRANSFER', reference: 'REF-1', notes: 'Pago verificado' },
        'user-1',
      );

      expect(paymentUpdate).toHaveBeenCalledWith({
        where: { id: 'payment-1' },
        data: {
          amount: 100,
          paymentDate: paymentDateValue,
          paymentMethod: 'TRANSFER',
          reference: 'REF-1',
          notes: 'Pago verificado',
          affectsBalance: true,
        },
      });
      expect(loanFindUnique).not.toHaveBeenCalled();
      expect(paymentScheduleUpdate).not.toHaveBeenCalled();
      expect(tx.paymentAllocation.deleteMany).not.toHaveBeenCalled();
      expect(auditCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user-1',
          action: 'PAYMENT_UPDATED',
          entityType: 'Payment',
          entityId: 'payment-1',
          clientId: 1,
          oldValues: expect.objectContaining({
            amount: 100,
            paymentMethod: 'CASH',
          }),
          newValues: expect.objectContaining({
            amount: 100,
            paymentMethod: 'TRANSFER',
            reference: 'REF-1',
            notes: 'Pago verificado',
          }),
        }),
      });
    });

    it('updates affectsBalance without triggering schedule recalculation', async () => {
      const paymentUpdate = jest.fn();
      const loanFindUnique = jest.fn();
      const paymentScheduleUpdate = jest.fn();
      const auditCreate = jest.fn();
      const tx = {
        payment: {
          findUnique: jest
            .fn()
            .mockResolvedValueOnce({ ...existingPayment, affectsBalance: true })
            .mockResolvedValueOnce({ ...existingPayment, affectsBalance: false }),
          update: paymentUpdate,
        },
        loan: { findUnique: loanFindUnique },
        paymentSchedule: { update: paymentScheduleUpdate },
        paymentAllocation: { deleteMany: jest.fn(), createMany: jest.fn() },
        auditLog: { create: auditCreate },
      };

      jest.mocked(prisma.payment.findUnique).mockResolvedValue(header as any);
      jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

      await service.update(adminScope, 'payment-1', { affectsBalance: false }, 'user-1');

      expect(paymentUpdate).toHaveBeenCalledWith({
        where: { id: 'payment-1' },
        data: expect.objectContaining({ affectsBalance: false }),
      });
      expect(loanFindUnique).not.toHaveBeenCalled();
      expect(paymentScheduleUpdate).not.toHaveBeenCalled();
      expect(tx.paymentAllocation.deleteMany).not.toHaveBeenCalled();
      expect(auditCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'PAYMENT_UPDATED',
          oldValues: expect.objectContaining({ affectsBalance: true }),
          newValues: expect.objectContaining({ affectsBalance: false }),
        }),
      });
    });

    it('recalculates FIFO allocations, loan balance and reopens a PAID loan when a receipt amount is reduced', async () => {
      const tx = {
        payment: {
          findUnique: jest
            .fn()
            .mockResolvedValueOnce(existingPayment)
            .mockResolvedValueOnce({ ...existingPayment, amount: 60 }),
          update: jest.fn(),
        },
        paymentAllocation: {
          deleteMany: jest.fn(),
          createMany: jest.fn(),
        },
        paymentSchedule: { update: jest.fn() },
        lateFee: { update: jest.fn() },
        loan: {
          findUnique: jest.fn().mockResolvedValue({
            id: loan.id,
            clientId: 1,
            status: 'PAID',
            interestType: 'FIXED',
            totalAmount: 100,
            schedule: [
              {
                id: 'schedule-1',
                amount: 100,
                interestPart: 20,
                status: 'PAID',
                dueDate: new Date('2026-06-15'),
                lateFees: [],
              },
            ],
            payments: [
              {
                id: 'payment-1',
                amount: 60,
                paymentDate: paymentDateValue,
                createdAt: paymentDateValue,
              },
            ],
          }),
          update: jest.fn(),
        },
        auditLog: { create: jest.fn() },
      };

      jest.mocked(prisma.payment.findUnique).mockResolvedValue(header as any);
      jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

      await service.update(adminScope, 'payment-1', { amount: 60 }, 'user-1');

      expect(tx.payment.update).toHaveBeenCalledWith({
        where: { id: 'payment-1' },
        data: expect.objectContaining({ amount: 60 }),
      });
      expect(tx.paymentAllocation.deleteMany).toHaveBeenCalledWith({
        where: { payment: { loanId: loan.id } },
      });
      expect(tx.paymentAllocation.createMany).toHaveBeenCalledWith({
        data: [
          { paymentId: 'payment-1', scheduleId: 'schedule-1', amount: 20, type: 'INTEREST' },
          { paymentId: 'payment-1', scheduleId: 'schedule-1', amount: 40, type: 'PRINCIPAL' },
        ],
      });
      expect(tx.paymentSchedule.update).toHaveBeenCalledWith({
        where: { id: 'schedule-1' },
        data: { paidAmount: 60, paidDate: null, status: 'PARTIAL' },
      });
      expect(tx.loan.update).toHaveBeenCalledWith({
        where: { id: loan.id },
        data: { balance: 40, status: 'ACTIVE' },
      });
    });

    it('throws BadRequestException when the edited receipt amount exceeds the loan total scheduled balance', async () => {
      const tx = {
        payment: {
          findUnique: jest.fn().mockResolvedValue(existingPayment),
          update: jest.fn(),
        },
        paymentAllocation: { deleteMany: jest.fn(), createMany: jest.fn() },
        paymentSchedule: { update: jest.fn() },
        lateFee: { update: jest.fn() },
        loan: {
          findUnique: jest.fn().mockResolvedValue({
            id: loan.id,
            clientId: 1,
            status: 'ACTIVE',
            interestType: 'FIXED',
            totalAmount: 100,
            schedule: [
              {
                id: 'schedule-1',
                amount: 100,
                interestPart: 20,
                status: 'PARTIAL',
                dueDate: new Date('2026-06-15'),
                lateFees: [],
              },
            ],
            payments: [
              {
                id: 'payment-1',
                amount: 150,
                paymentDate: paymentDateValue,
                createdAt: paymentDateValue,
              },
            ],
          }),
          update: jest.fn(),
        },
        auditLog: { create: jest.fn() },
      };

      jest.mocked(prisma.payment.findUnique).mockResolvedValue(header as any);
      jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

      await expect(
        service.update(adminScope, 'payment-1', { amount: 150 }, 'user-1'),
      ).rejects.toThrow(BadRequestException);

      expect(tx.paymentAllocation.createMany).not.toHaveBeenCalled();
      expect(tx.paymentSchedule.update).not.toHaveBeenCalled();
      expect(tx.loan.update).not.toHaveBeenCalled();
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    });
  });

  it('waives an unpaid late fee when lateFeeOverride is zero before allocating the payment', async () => {
    const lateFeeUpdate = jest.fn();
    const paymentCreate = jest.fn().mockResolvedValue({ id: 'payment-1', allocations: [] });
    const auditCreate = jest.fn();
    const tx = {
      payment: { create: paymentCreate },
      paymentSchedule: { update: jest.fn() },
      lateFee: { update: lateFeeUpdate },
      paymentPromise: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      loan: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            ...loan,
            schedule: [
              {
                ...schedule,
                lateFees: [{ id: 'fee-1', amount: 10, paidAmount: 0, paid: false }],
              },
            ],
          })
          .mockResolvedValueOnce({
            ...loan,
            schedule: [{ ...schedule, paidAmount: 100, status: 'PAID', lateFees: [] }],
          }),
        update: jest.fn(),
      },
      auditLog: { create: auditCreate },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.create(
      adminScope,
      {
        loanId: 'loan-1',
        clientId: 1,
        amount: 100,
        paymentDate,
        lateFeeOverride: 0,
      },
      'user-1',
    );

    expect(lateFeeUpdate).toHaveBeenCalledWith({
      where: { id: 'fee-1' },
      data: { amount: 0, paid: true },
    });
    expect(paymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          allocations: {
            create: [
              { scheduleId: 'schedule-1', amount: 20, type: 'INTEREST' },
              { scheduleId: 'schedule-1', amount: 80, type: 'PRINCIPAL' },
            ],
          },
        }),
      }),
    );
    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'PAYMENT_CREATED',
        newValues: expect.objectContaining({ lateFeeOverride: 0 }),
      }),
    });
  });

  it('distributes principal across two pending schedules in REDUCE_INSTALLMENT mode', async () => {
    const paymentCreate = jest.fn().mockResolvedValue({ id: 'payment-1', allocations: [] });
    const auditCreate = jest.fn();
    const scheduleOne = { ...schedule, id: 'schedule-1', amount: 100, interestPart: 20 };
    const scheduleTwo = { ...schedule, id: 'schedule-2', amount: 100, interestPart: 20 };
    const twoScheduleLoan = {
      ...loan,
      totalAmount: 200,
      schedule: [scheduleOne, scheduleTwo],
    };
    const tx = {
      payment: { create: paymentCreate },
      paymentSchedule: { update: jest.fn() },
      paymentPromise: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      loan: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(twoScheduleLoan)
          .mockResolvedValueOnce({
            ...twoScheduleLoan,
            schedule: [
              { ...scheduleOne, paidAmount: 50, status: 'PARTIAL' },
              { ...scheduleTwo, paidAmount: 30, status: 'PARTIAL' },
            ],
          }),
        update: jest.fn(),
      },
      auditLog: { create: auditCreate },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.create(
      adminScope,
      {
        loanId: 'loan-1',
        clientId: 1,
        amount: 80,
        paymentDate,
        applicationMode: 'REDUCE_INSTALLMENT',
        interestAmount: 20,
        principalAmount: 60,
      },
      'user-1',
    );

    expect(paymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          allocations: {
            create: expect.arrayContaining([
              { scheduleId: 'schedule-1', amount: 30, type: 'PRINCIPAL' },
              { scheduleId: 'schedule-2', amount: 30, type: 'PRINCIPAL' },
            ]),
          },
        }),
      }),
    );
    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'PAYMENT_CREATED',
        newValues: expect.objectContaining({ applicationMode: 'REDUCE_INSTALLMENT' }),
      }),
    });
  });
  it.each([5000, 10000])(
    'uses the remaining indefinite capital after reducing principal by %s',
    async (principalAmount) => {
      const original = {
        ...loan,
        principal: 10000,
        interestRate: 24,
        interestType: 'INDEFINITE',
        paymentFreq: 'MONTHLY',
        startDate: new Date('2026-05-15'),
        schedule: [{ ...schedule, amount: 200, interestPart: 200, lateFees: [] }],
      };
      const remaining = 10000 - principalAmount;
      const tx = {
        payment: {
          create: jest.fn().mockResolvedValue({ id: 'payment-reduction', allocations: [] }),
        },
        paymentSchedule: { update: jest.fn(), upsert: jest.fn().mockResolvedValue({}) },
        paymentPromise: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn() },
        loan: {
          findUnique: jest
            .fn()
            .mockResolvedValueOnce(original)
            .mockResolvedValueOnce({
              ...original,
              principal: remaining,
              status: remaining === 0 ? 'PAID' : 'ACTIVE',
              schedule: [{ ...original.schedule[0], status: 'PAID', paidAmount: 200 }],
            }),
          update: jest.fn(),
        },
        auditLog: { create: jest.fn() },
      };
      jest
        .mocked(prisma.$transaction)
        .mockImplementation(async (callback) => callback(tx as never));
      await service.create(
        adminScope,
        {
          loanId: 'loan-1',
          clientId: 1,
          amount: principalAmount + 200,
          principalAmount,
          interestAmount: 200,
          applicationMode: 'REDUCE_INSTALLMENT',
          paymentDate,
        },
        'user-1',
      );
      if (remaining === 0) expect(tx.paymentSchedule.upsert).not.toHaveBeenCalled();
      else
        expect(tx.paymentSchedule.upsert).toHaveBeenCalledWith(
          expect.objectContaining({
            create: expect.objectContaining({
              amount: 100,
              interestPart: 100,
              balanceAfter: remaining,
            }),
          }),
        );
      expect(tx.loan.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            principal: remaining,
            status: remaining === 0 ? 'PAID' : 'ACTIVE',
          }),
        }),
      );
    },
  );

  it('marks installment #1 PAID and applies overpayment excess to installment #2 as PARTIAL', async () => {
    const schedule1 = {
      id: 'schedule-1',
      amount: 5000,
      paidAmount: 0,
      interestPart: 1000,
      status: 'PENDING',
      dueDate: new Date('2026-06-15'),
      paymentAllocs: [],
      lateFees: [],
    };
    const schedule2 = {
      id: 'schedule-2',
      amount: 5000,
      paidAmount: 0,
      interestPart: 1000,
      status: 'PENDING',
      dueDate: new Date('2026-07-15'),
      paymentAllocs: [],
      lateFees: [],
    };
    const overpaymentLoan = {
      ...loan,
      totalAmount: 10000,
      balance: 10000,
      schedule: [schedule1, schedule2],
    };

    const paymentScheduleUpdate = jest.fn();
    const loanUpdate = jest.fn();
    const paymentCreate = jest.fn().mockResolvedValue({ id: 'payment-overpay', allocations: [] });
    const tx = {
      payment: { create: paymentCreate },
      paymentSchedule: { update: paymentScheduleUpdate },
      paymentPromise: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn() },
      loan: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(overpaymentLoan)
          .mockResolvedValueOnce({
            ...overpaymentLoan,
            schedule: [
              { ...schedule1, paidAmount: 5000, status: 'PAID' },
              { ...schedule2, paidAmount: 2000, status: 'PARTIAL' },
            ],
          }),
        update: loanUpdate,
      },
      auditLog: { create: jest.fn() },
    };

    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.create(
      adminScope,
      {
        loanId: 'loan-1',
        clientId: 1,
        amount: 7000,
        paymentDate,
      },
      'user-1',
    );

    expect(paymentScheduleUpdate).toHaveBeenCalledWith({
      where: { id: 'schedule-1' },
      data: {
        status: 'PAID',
        paidDate: new Date(paymentDate),
        paidAmount: 5000,
      },
    });
    expect(paymentScheduleUpdate).toHaveBeenCalledWith({
      where: { id: 'schedule-2' },
      data: {
        status: 'PARTIAL',
        paidDate: null,
        paidAmount: 2000,
      },
    });
    expect(loanUpdate).toHaveBeenCalledWith({
      where: { id: 'loan-1' },
      data: {
        balance: 3000,
        status: 'ACTIVE',
      },
    });
    expect(paymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          allocations: {
            create: [
              { scheduleId: 'schedule-1', amount: 1000, type: 'INTEREST' },
              { scheduleId: 'schedule-1', amount: 4000, type: 'PRINCIPAL' },
              { scheduleId: 'schedule-2', amount: 1000, type: 'INTEREST' },
              { scheduleId: 'schedule-2', amount: 1000, type: 'PRINCIPAL' },
            ],
          },
        }),
      }),
    );
  });

  it('persists discount, account and GPS metadata on create and audits them', async () => {
    const paymentCreate = jest.fn().mockResolvedValue({ id: 'payment-1', allocations: [] });
    const auditCreate = jest.fn();
    const tx = {
      payment: { create: paymentCreate },
      paymentSchedule: { update: jest.fn() },
      paymentPromise: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn() },
      loan: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(loan)
          .mockResolvedValueOnce({
            ...loan,
            schedule: [{ ...schedule, paidAmount: 100, status: 'PAID' }],
          }),
        update: jest.fn(),
      },
      auditLog: { create: auditCreate },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.create(
      adminScope,
      {
        loanId: 'loan-1',
        clientId: 1,
        amount: 100,
        paymentDate,
        discountAmount: 15.5,
        discountReason: '  Descuento cliente  ',
        accountId: '  account-1  ',
        latitude: 18.4861,
        longitude: -69.9312,
      },
      'user-1',
    );

    expect(paymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          discountAmount: 15.5,
          discountReason: 'Descuento cliente',
          accountId: 'account-1',
          latitude: 18.4861,
          longitude: -69.9312,
        }),
      }),
    );
    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'PAYMENT_CREATED',
        newValues: expect.objectContaining({
          discountAmount: 15.5,
          discountReason: 'Descuento cliente',
          accountId: 'account-1',
        }),
      }),
    });
  });

  describe('voidPayment', () => {
    it('deletes the payment, restores cancelled schedules and replays remaining payments', async () => {
      const payableDate = new Date('2026-06-10T00:00:00.000Z');
      const state = {
        id: 'loan-1',
        clientId: 1,
        status: 'PAID',
        totalAmount: 100,
        principal: 0,
        interestType: 'FIXED',
        schedule: [
          {
            id: 'schedule-1',
            amount: 100,
            interestPart: 20,
            status: 'PAID',
            paidAmount: 100,
            paidDate: payableDate,
            dueDate: new Date('2026-06-15'),
            lateFees: [{ id: 'fee-1', amount: 10, paidAmount: 10, paid: true }],
          },
          {
            id: 'schedule-2',
            amount: 50,
            interestPart: 10,
            status: 'CANCELLED',
            paidAmount: null,
            paidDate: null,
            dueDate: new Date('2026-07-15'),
            lateFees: [],
          },
        ],
        payments: [
          {
            id: 'payment-keep',
            amount: 60,
            paymentDate: new Date('2026-06-01T00:00:00.000Z'),
            createdAt: new Date('2026-06-01T00:00:00.000Z'),
          },
        ],
      };
      const existingPayment = {
        id: 'payment-void',
        loanId: 'loan-1',
        clientId: 1,
        amount: 100,
        paymentDate: payableDate,
        paymentMethod: 'CASH',
        reference: 'REF-1',
        notes: null,
        affectsBalance: true,
        allocations: [{ id: 'allocation-1' }],
      };
      const paymentAllocationCreateMany = jest.fn();
      const auditCreate = jest.fn();
      const tx = {
        payment: {
          findUnique: jest.fn().mockResolvedValue(existingPayment),
          delete: jest.fn().mockResolvedValue(existingPayment),
        },
        paymentAllocation: {
          deleteMany: jest.fn(),
          createMany: paymentAllocationCreateMany,
        },
        loan: {
          findUnique: jest.fn(() => Promise.resolve(structuredClone(state))),
          update: jest.fn(({ data }) => Promise.resolve(Object.assign(state, data))),
        },
        paymentSchedule: {
          update: jest.fn(({ where, data }) =>
            Promise.resolve(
              Object.assign(state.schedule.find((row) => row.id === where.id)!, data),
            ),
          ),
        },
        lateFee: {
          update: jest.fn(({ where, data }) => {
            const fee = state.schedule
              .flatMap((row) => row.lateFees)
              .find((f) => f.id === where.id)!;
            return Promise.resolve(Object.assign(fee, data));
          }),
        },
        auditLog: { create: auditCreate },
      };
      jest.mocked(prisma.payment.findUnique).mockResolvedValue({
        id: 'payment-void',
        loanId: 'loan-1',
        clientId: 1,
      } as any);
      jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

      const result = await service.voidPayment(
        adminScope,
        'payment-void',
        '  Registro duplicado  ',
        'user-1',
      );

      expect(result).toEqual({ id: 'payment-void', loanId: 'loan-1', voided: true });
      expect(tx.paymentAllocation.deleteMany).toHaveBeenCalledWith({
        where: { paymentId: 'payment-void' },
      });
      expect(tx.payment.delete).toHaveBeenCalledWith({ where: { id: 'payment-void' } });
      expect(paymentAllocationCreateMany).toHaveBeenCalledWith({
        data: [
          {
            paymentId: 'payment-keep',
            scheduleId: 'schedule-1',
            amount: 20,
            type: 'INTEREST',
          },
          {
            paymentId: 'payment-keep',
            scheduleId: 'schedule-1',
            amount: 40,
            type: 'PRINCIPAL',
          },
        ],
      });
      expect(state.schedule[0]).toMatchObject({
        status: 'PARTIAL',
        paidAmount: 60,
        paidDate: null,
      });
      expect(state.schedule[0].lateFees[0]).toMatchObject({ paidAmount: 0, paid: false });
      expect(state.schedule[1]).toMatchObject({ status: 'PENDING', paidAmount: 0 });
      expect(state).toMatchObject({ balance: 40, status: 'ACTIVE' });
      expect(syncLoanLateFees).toHaveBeenCalledWith('loan-1', expect.any(Date), tx);
      expect(auditCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user-1',
          action: 'PAYMENT_VOIDED',
          entityType: 'Payment',
          entityId: 'payment-void',
          clientId: 1,
          oldValues: expect.objectContaining({
            loanId: 'loan-1',
            amount: 100,
            paymentMethod: 'CASH',
            affectsBalance: true,
          }),
          newValues: { reason: 'Registro duplicado' },
        }),
      });
    });
  });
});
