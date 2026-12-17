import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PaymentsService } from './payments.service';
import { prisma } from '@inversiones/database';
import type { PortfolioScope } from '../../common/portfolio-scope';

jest.mock('../loans/late-fee', () => ({ syncLoanLateFees: jest.fn() }));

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
      providers: [PaymentsService],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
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
        newValues: expect.objectContaining({ loanId: 'loan-1', amount: 100 }),
      }),
    });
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
});
