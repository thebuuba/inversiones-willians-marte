import { resolveUserPermissions, hasPermission, LEGACY_PERMISSION_MAP } from '@inversiones/shared';
import { ForbiddenException } from '@nestjs/common';
import { LoansController } from './loans.controller';
import {
  assertClientAccess,
  assertLoanAccess,
  resolvePortfolioScope,
} from '../../common/portfolio-scope';

jest.mock('../../common/portfolio-scope', () => ({
  hasUserPermission: (user: any, key: string) =>
    hasPermission(
      resolveUserPermissions(user.role, user.permissions),
      (LEGACY_PERMISSION_MAP as any)[key] ?? key,
      user.role,
    ),
  assertClientAccess: jest.fn(),
  assertLoanAccess: jest.fn(),
  resolvePortfolioScope: jest.fn(),
}));

describe('LoansController portfolio permissions', () => {
  const loans = {
    create: jest.fn(),
    update: jest.fn(),
    getPortfolioSummary: jest.fn(),
    addCollateral: jest.fn(),
    removeCollateral: jest.fn(),
    writeOff: jest.fn(),
    restoreWriteOff: jest.fn(),
  };
  const controller = new LoansController(loans as never);
  const collector = {
    id: 'collector-1',
    role: 'COLLECTOR' as const,
    permissions: { 'loans.edit': true },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(resolvePortfolioScope).mockResolvedValue({
      userId: collector.id,
      isAdmin: false,
      unrestricted: false,
      portfolioIds: ['portfolio-1'],
    });
    jest.mocked(assertClientAccess).mockResolvedValue();
    jest.mocked(assertLoanAccess).mockResolvedValue();
    loans.create.mockResolvedValue({ id: 'loan-new' });
    loans.update.mockResolvedValue({ id: 'loan-1' });
    loans.getPortfolioSummary.mockResolvedValue({ total: 0 });
    loans.addCollateral.mockResolvedValue({ id: 'collateral-1' });
    loans.removeCollateral.mockResolvedValue({ deleted: true });
    loans.writeOff.mockResolvedValue({ id: 'loan-1', status: 'WRITTEN_OFF' });
    loans.restoreWriteOff.mockResolvedValue({ id: 'loan-1', status: 'ACTIVE' });
  });

  it('rejects creating a loan in an unassigned portfolio', async () => {
    await expect(
      controller.create(
        {
          clientId: 1,
          productId: 'product-1',
          principal: 1000,
          term: 1,
          startDate: '2026-09-01',
          portfolioId: 'portfolio-other',
        },
        collector,
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(assertClientAccess).toHaveBeenCalledWith(
      expect.objectContaining({ userId: collector.id }),
      1,
    );
    expect(loans.create).not.toHaveBeenCalled();
  });

  it('validates every source loan before refinancing or re-engagement', async () => {
    await controller.create(
      {
        clientId: 1,
        productId: 'product-1',
        principal: 2000,
        term: 1,
        startDate: '2026-09-01',
        operationType: 'REENGAGEMENT',
        sourceLoanIds: ['loan-a', 'loan-b'],
        portfolioId: 'portfolio-1',
      },
      collector,
    );

    expect(assertLoanAccess).toHaveBeenCalledTimes(2);
    expect(assertLoanAccess).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ userId: collector.id }),
      'loan-a',
    );
    expect(assertLoanAccess).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ userId: collector.id }),
      'loan-b',
    );
    expect(loans.create).toHaveBeenCalledWith(expect.any(Object), collector.id, {
      isAdmin: false,
      canOverrideCreditLimit: false,
    });
  });

  it('allows an assigned portfolio after validating client access', async () => {
    await controller.create(
      {
        clientId: 1,
        productId: 'product-1',
        principal: 1000,
        term: 1,
        startDate: '2026-09-01',
        portfolioId: 'portfolio-1',
      },
      collector,
    );

    expect(assertClientAccess).toHaveBeenCalledTimes(1);
    expect(loans.create).toHaveBeenCalledTimes(1);
  });

  it('rejects portfolio reassignment without loans.edit', async () => {
    await expect(
      controller.update({ ...collector, permissions: { 'loans.edit': false } }, 'loan-1', {
        portfolioId: 'portfolio-1',
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(loans.update).not.toHaveBeenCalled();
  });

  it('allows collectors to update non-portfolio fields on visible loans', async () => {
    await controller.update(collector, 'loan-1', { notes: 'Seguimiento actualizado' });

    expect(loans.update).toHaveBeenCalledWith(
      expect.objectContaining({ userId: collector.id }),
      'loan-1',
      { notes: 'Seguimiento actualizado' },
      collector.id,
    );
  });

  it('resolves portfolio scope for the loans cockpit summary', async () => {
    await controller.getPortfolioSummary(collector);

    expect(resolvePortfolioScope).toHaveBeenCalledWith(collector);
    expect(loans.getPortfolioSummary).toHaveBeenCalledWith({
      userId: collector.id,
      isAdmin: false,
      unrestricted: false,
      portfolioIds: ['portfolio-1'],
    });
  });

  it('passes admin scope so admins can override credit limits', async () => {
    const admin = { id: 'admin-1', role: 'ADMIN' as const };
    jest.mocked(resolvePortfolioScope).mockResolvedValue({
      userId: admin.id,
      isAdmin: true,
      unrestricted: true,
      portfolioIds: [],
    });
    const dto = {
      clientId: 1,
      productId: 'product-1',
      principal: 1000,
      term: 1,
      startDate: '2026-09-01',
      overrideCreditLimit: true,
    };

    await controller.create(dto, admin);

    expect(loans.create).toHaveBeenCalledWith(dto, admin.id, {
      isAdmin: true,
      canOverrideCreditLimit: true,
    });
  });

  it('allows collectors with canEditLoanConditions to edit loan conditions', async () => {
    const permittedCollector = {
      ...collector,
      permissions: { canEditLoanConditions: true },
    } as any;

    await controller.update(permittedCollector, 'loan-1', { skipNonWorkingDays: true });

    expect(loans.update).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: collector.id,
        isAdmin: false,
        unrestricted: false,
        canEditLoanConditions: true,
      }),
      'loan-1',
      { skipNonWorkingDays: true },
      collector.id,
    );
  });

  it('delegates collateral endpoints', async () => {
    await controller.addCollateral(collector, 'loan-1', {
      type: 'VEHICLE',
      description: 'Toyota Corolla',
    });
    expect(loans.addCollateral).toHaveBeenCalledWith(
      expect.objectContaining({ userId: collector.id }),
      'loan-1',
      { type: 'VEHICLE', description: 'Toyota Corolla' },
      collector.id,
    );

    await controller.removeCollateral(collector, 'loan-1', 'collateral-1');
    expect(loans.removeCollateral).toHaveBeenCalledWith(
      expect.objectContaining({ userId: collector.id }),
      'loan-1',
      'collateral-1',
      collector.id,
    );
  });

  it('requires canWriteOffLoans to write off or restore a loan', async () => {
    await expect(
      controller.writeOff(collector, 'loan-1', { reason: 'Incobrable' }),
    ).rejects.toThrow(ForbiddenException);
    expect(loans.writeOff).not.toHaveBeenCalled();

    await expect(controller.restoreWriteOff(collector, 'loan-1')).rejects.toThrow(
      ForbiddenException,
    );
    expect(loans.restoreWriteOff).not.toHaveBeenCalled();

    const permittedCollector = {
      ...collector,
      permissions: { canWriteOffLoans: true },
    } as any;

    await controller.writeOff(permittedCollector, 'loan-1', { reason: 'Incobrable' });
    expect(loans.writeOff).toHaveBeenCalledWith(
      expect.objectContaining({ userId: collector.id, isAdmin: false }),
      'loan-1',
      'Incobrable',
      collector.id,
    );

    await controller.restoreWriteOff(permittedCollector, 'loan-1');
    expect(loans.restoreWriteOff).toHaveBeenCalledWith(
      expect.objectContaining({ userId: collector.id, isAdmin: false }),
      'loan-1',
      collector.id,
    );
  });

  it('allows admins to write off and restore loans without explicit permissions', async () => {
    const admin = { id: 'admin-1', role: 'ADMIN' as const };
    jest.mocked(resolvePortfolioScope).mockResolvedValue({
      userId: admin.id,
      isAdmin: true,
      unrestricted: true,
      portfolioIds: [],
    });

    await controller.writeOff(admin, 'loan-1', { reason: 'Incobrable' });
    expect(loans.writeOff).toHaveBeenCalledWith(
      expect.objectContaining({ userId: admin.id, isAdmin: true }),
      'loan-1',
      'Incobrable',
      admin.id,
    );

    await controller.restoreWriteOff(admin, 'loan-1');
    expect(loans.restoreWriteOff).toHaveBeenCalledWith(
      expect.objectContaining({ userId: admin.id, isAdmin: true }),
      'loan-1',
      admin.id,
    );
  });
  it('grants all-portfolio loan creation without admin privileges and still protects credit overrides', async () => {
    jest.mocked(resolvePortfolioScope).mockResolvedValue({
      userId: 'office',
      isAdmin: false,
      unrestricted: true,
      portfolioIds: [],
    });
    const office = { id: 'office', role: 'SECRETARIA' as const };
    const dto = {
      clientId: 1,
      productId: 'product',
      principal: 1000,
      term: 1,
      startDate: '2026-09-01',
      portfolioId: 'any-portfolio',
    };
    await controller.create(dto, office);
    expect(loans.create).toHaveBeenLastCalledWith(dto, office.id, {
      isAdmin: false,
      canOverrideCreditLimit: false,
    });
    await expect(controller.create({ ...dto, overrideCreditLimit: true }, office)).rejects.toThrow(
      ForbiddenException,
    );
    await controller.create(
      { ...dto, overrideCreditLimit: true },
      { ...office, permissions: { 'loans.overrideCreditLimit': true } },
    );
    expect(loans.create).toHaveBeenLastCalledWith(expect.any(Object), office.id, {
      isAdmin: false,
      canOverrideCreditLimit: true,
    });
  });

  it('allows portfolio edits with loans.edit only within scope', async () => {
    await controller.update(collector, 'loan-1', { portfolioId: 'portfolio-1' });
    expect(loans.update).toHaveBeenCalledWith(
      expect.objectContaining({ canEditLoans: true, canEditLoanConditions: false }),
      'loan-1',
      { portfolioId: 'portfolio-1' },
      collector.id,
    );
    await expect(
      controller.update(collector, 'loan-1', { portfolioId: 'unassigned' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('separates general editing from financial condition editing', async () => {
    const conditionsUser = {
      ...collector,
      permissions: { 'loans.editConditions': true, 'loans.edit': false },
    };
    await expect(controller.update(conditionsUser, 'loan-1', { notes: 'Changed' })).rejects.toThrow(
      ForbiddenException,
    );
    await controller.update(conditionsUser, 'loan-1', { interestRate: 10 });
    expect(loans.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ canEditLoanConditions: true, canEditLoans: false }),
      'loan-1',
      { interestRate: 10 },
      collector.id,
    );
  });
});
