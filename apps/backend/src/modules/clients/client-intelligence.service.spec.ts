import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { prisma, Prisma } from '@inversiones/database';
import { ClientIntelligenceService } from './client-intelligence.service';
import type { PortfolioScope } from '../../common/portfolio-scope';
import { invalidateReadCaches } from '../../common/read-cache';
import { invalidateSettingsCache } from '../../common/settings-cache';

jest.mock('@inversiones/database', () => ({
  Prisma:
    jest.requireActual<typeof import('@inversiones/database')>('@inversiones/database').Prisma,
  prisma: {
    client: { findUnique: jest.fn() },
    loan: { findMany: jest.fn() },
    systemSettings: { findUnique: jest.fn() },
    $queryRaw: jest.fn(),
  },
}));

const admin: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };
const date = (value: string) => new Date(`${value}T12:00:00Z`);
const decimal = (value: number) => new Prisma.Decimal(value);
const installment = (due: string, paid: string | null, status = paid ? 'PAID' : 'PENDING') => ({
  dueDate: date(due),
  paidDate: paid ? date(paid) : null,
  status,
  amount: decimal(5_000),
  paidAmount: paid ? decimal(5_000) : null,
});
const loan = (overrides = {}) => ({
  id: 'loan-1',
  loanNumber: 1,
  status: 'PAID',
  principal: decimal(50_000),
  balance: decimal(0),
  totalAmount: decimal(60_000),
  paymentFreq: 'MONTHLY',
  startDate: date('2025-01-01'),
  endDate: date('2025-12-01'),
  guarantorName: null,
  guarantorIdentification: null,
  guarantorPhone: null,
  schedule: [] as ReturnType<typeof installment>[],
  paymentPromises: [] as { status: string; dueDate: Date }[],
  ...overrides,
});
const client = (overrides = {}) => ({
  id: 12,
  firstName: 'Ana',
  lastName: 'Pérez',
  identification: '001',
  phone: null,
  altPhone: null,
  address: null,
  monthlyIncome: null,
  creditLimit: null,
  loans: [] as ReturnType<typeof loan>[],
  ...overrides,
});

describe('ClientIntelligenceService', () => {
  const service = new ClientIntelligenceService();

  beforeEach(() => {
    jest.clearAllMocks();
    invalidateReadCaches();
    invalidateSettingsCache();
    jest.spyOn(prisma.client, 'findUnique').mockResolvedValue(client() as never);
    jest.spyOn(prisma.loan, 'findMany').mockResolvedValue([]);
    jest.spyOn(prisma, '$queryRaw').mockResolvedValue([]);
    jest.spyOn(prisma.systemSettings, 'findUnique').mockResolvedValue({ graceDays: 7 } as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    invalidateReadCaches();
    invalidateSettingsCache();
  });

  it('scores an excellent client A/GREEN and learns early payments and the modal UTC pay day', async () => {
    jest.mocked(prisma.client.findUnique).mockResolvedValue(
      client({
        monthlyIncome: decimal(40_000),
        creditLimit: decimal(100_000),
        loans: [
          loan({
            schedule: [
              installment('2025-01-15', '2025-01-13'),
              installment('2025-02-15', '2025-02-13'),
              installment('2025-03-15', '2025-03-14'),
            ],
          }),
        ],
      }) as never,
    );
    const report = await service.getClientIntelligence(admin, 12);
    expect(report).toMatchObject({ score: 100, grade: 'A', trafficLight: 'GREEN', riskAlerts: [] });
    expect(report.paymentBehavior).toMatchObject({
      sampleSize: 3,
      avgDaysOffset: -1.7,
      typicalPayDay: 13,
      earlyCount: 3,
      onTimeCount: 0,
      lateCount: 0,
    });
    expect(report.paymentBehavior.summary).toBe(
      'Suele pagar 2 día(s) antes del vencimiento (3 cuotas)',
    );
    expect(report.metrics).toMatchObject({
      paidLoans: 1,
      currentExposure: 0,
      onTimeRatePct: 100,
      suggestedMaxAmount: 75_000,
      suggestedMaxInstallment: 14_000,
    });
  });

  it('flags a risky client with shared contacts, guarantor risk, write-offs and broken promises', async () => {
    jest.mocked(prisma.client.findUnique).mockResolvedValue(
      client({
        phone: '+1 (809) 555-1234',
        altPhone: '809-555-1234',
        address: '  Calle principal 45  ',
        monthlyIncome: decimal(50_000),
        creditLimit: decimal(50_000),
        loans: [
          loan({ status: 'WRITTEN_OFF' }),
          loan({
            id: 'loan-2',
            status: 'OVERDUE',
            balance: decimal(45_000),
            guarantorIdentification: '002',
            guarantorPhone: '8095559999',
            schedule: [installment('2020-01-01', null), installment('2020-02-01', '2020-03-01')],
            paymentPromises: [
              { status: 'BROKEN', dueDate: date('2020-01-01') },
              { status: 'PARTIAL', dueDate: date('2020-02-01') },
            ],
          }),
        ],
      }) as never,
    );
    jest.mocked(prisma.$queryRaw).mockResolvedValue([{ id: 99 }]);
    jest.mocked(prisma.loan.findMany).mockResolvedValue([{ id: 'risky-loan' }] as never);
    const report = await service.getClientIntelligence(admin, 12);
    expect(report).toMatchObject({ score: 5, grade: 'D', trafficLight: 'RED' });
    expect(report.metrics).toMatchObject({
      suggestedMaxAmount: 0,
      overdueLoans: 1,
      brokenPromisesCount: 2,
      currentExposure: 45_000,
    });
    expect(report.riskAlerts.map((alert) => alert.code)).toEqual([
      'SHARED_PHONE',
      'SHARED_ADDRESS',
      'GUARANTOR_RISK',
      'WRITTEN_OFF_HISTORY',
      'ACTIVE_OVERDUE',
      'BROKEN_PROMISES',
      'HIGH_EXPOSURE',
    ]);
    const phoneQuery = jest.mocked(prisma.$queryRaw).mock.calls[0][0] as Prisma.Sql;
    expect(phoneQuery.text).toContain("'\\D'");
    expect(phoneQuery.values).toContain('8095551234');
    expect(phoneQuery.text).toContain('LIMIT 10');
    expect(prisma.loan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 10,
        where: expect.objectContaining({ clientId: { not: 12 } }),
      }),
    );
  });

  it('returns a neutral report with unknown recommendations for a new client', async () => {
    const report = await service.getClientIntelligence(admin, 12);
    expect(report).toMatchObject({ score: 72, grade: 'B', trafficLight: 'GREEN', riskAlerts: [] });
    expect(report.metrics).toMatchObject({
      totalLoans: 0,
      paidInstallments: 0,
      onTimeRatePct: null,
      creditLimit: null,
      availableCredit: null,
      suggestedMaxAmount: null,
      suggestedMaxInstallment: null,
    });
    expect(report.paymentBehavior).toEqual({
      sampleSize: 0,
      avgDaysOffset: null,
      typicalPayDay: null,
      earlyCount: 0,
      onTimeCount: 0,
      lateCount: 0,
      summary: 'Sin cuotas pagadas aún (historial en formación)',
    });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.loan.findMany).not.toHaveBeenCalled();
  });

  it('respects remaining credit as a hard ceiling and floors recommendations', async () => {
    jest.mocked(prisma.client.findUnique).mockResolvedValue(
      client({
        creditLimit: decimal(23_500),
        monthlyIncome: decimal(100_000),
        loans: [loan(), loan({ status: 'ACTIVE', balance: decimal(20_000) })],
      }) as never,
    );
    const report = await service.getClientIntelligence(admin, 12);
    expect(report.metrics.availableCredit).toBe(3_500);
    expect(report.metrics.suggestedMaxAmount).toBe(3_000);
  });

  it('uses UTC days and includes the grace boundary in on-time installments', async () => {
    jest.mocked(prisma.client.findUnique).mockResolvedValue(
      client({
        loans: [
          loan({
            schedule: [
              {
                ...installment('2025-01-01', '2025-01-01'),
                dueDate: new Date('2025-01-01T23:59:00Z'),
                paidDate: new Date('2025-01-01T00:01:00Z'),
              },
              installment('2025-02-01', '2025-02-08'),
              installment('2025-03-01', '2025-03-09'),
              installment('2025-04-01', null, 'PAID'),
            ],
          }),
        ],
      }) as never,
    );
    const report = await service.getClientIntelligence(admin, 12);
    expect(report.paymentBehavior).toMatchObject({
      sampleSize: 3,
      avgDaysOffset: 5,
      earlyCount: 0,
      onTimeCount: 2,
      lateCount: 1,
    });
    expect(report.metrics.onTimeRatePct).toBe(67);
    expect(report.paymentBehavior.summary).toBe(
      'Suele pagar 5 día(s) después del vencimiento (3 cuotas)',
    );
  });

  it('does not treat a still-within-grace schedule or future promises as delinquent', async () => {
    jest.mocked(prisma.client.findUnique).mockResolvedValue(
      client({
        loans: [
          loan({
            status: 'ACTIVE',
            schedule: [{ ...installment('2025-01-01', null), dueDate: new Date() }],
            paymentPromises: [
              { status: 'PENDING', dueDate: date('2099-01-01') },
              { status: 'CANCELLED', dueDate: date('2020-01-01') },
            ],
          }),
        ],
      }) as never,
    );
    const report = await service.getClientIntelligence(admin, 12);
    expect(report.metrics).toMatchObject({ overdueLoans: 0, brokenPromisesCount: 0 });
    expect(report.riskAlerts).toEqual([]);
  });

  it('returns null typical pay day for a single paid installment', async () => {
    jest
      .mocked(prisma.client.findUnique)
      .mockResolvedValue(
        client({ loans: [loan({ schedule: [installment('2025-01-01', '2025-01-01')] })] }) as never,
      );
    const report = await service.getClientIntelligence(admin, 12);
    expect(report.paymentBehavior.typicalPayDay).toBeNull();
    expect(report.paymentBehavior.summary).toBe('Suele pagar puntual en su fecha (1 cuotas)');
  });

  it('throws when the client does not exist', async () => {
    jest.mocked(prisma.client.findUnique).mockResolvedValue(null);
    await expect(service.getClientIntelligence(admin, 12)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('denies unauthorized collectors before reading intelligence or settings', async () => {
    jest
      .mocked(prisma.client.findUnique)
      .mockResolvedValue({ id: 12, createdById: 'other', loans: [] } as never);
    await expect(
      service.getClientIntelligence({ userId: 'collector', isAdmin: false, portfolioIds: [] }, 12),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.client.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.systemSettings.findUnique).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('propagates risk query failures instead of producing a falsely clean report', async () => {
    jest
      .mocked(prisma.client.findUnique)
      .mockResolvedValue(client({ phone: '8095551234' }) as never);
    jest.mocked(prisma.$queryRaw).mockRejectedValue(new Error('database unavailable'));
    await expect(service.getClientIntelligence(admin, 12)).rejects.toThrow('database unavailable');
  });
});
