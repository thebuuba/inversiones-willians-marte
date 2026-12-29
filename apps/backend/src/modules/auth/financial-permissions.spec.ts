import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import {
  PERMISSIONS_ALL_KEY,
  PERMISSIONS_ANY_KEY,
} from '../../common/decorators/permissions.decorator';
import { resolveUserPermissions, type PermissionKey } from '@inversiones/shared';
import { LoansController } from '../loans/loans.controller';
import { PaymentsController } from '../payments/payments.controller';
import { CashController } from '../cash/cash.controller';
import { InvestorsController } from '../investors/investors.controller';
import { InvestmentsController } from '../investments/investments.controller';
import { InvestorPaymentsController } from '../investor-payments/investor-payments.controller';
import { ReportsController } from '../reports/reports.controller';
import { SettingsController } from '../settings/settings.controller';
import { UsersController } from '../users/users.controller';
import { AuthController } from './auth.controller';

type ControllerType = { prototype: object };
const routes: Array<[ControllerType, Record<string, PermissionKey | PermissionKey[]>]> = [
  [
    LoansController,
    {
      create: 'loans.create',
      importLoans: 'loans.create',
      findAll: 'loans.view',
      getPortfolioSummary: 'loans.view',
      findOne: 'loans.view',
      getPayoffQuote: 'loans.view',
      getReceipt: 'loans.view',
      getSummary: 'loans.view',
      ensureReceipt: ['loans.create', 'payments.create', 'loans.edit'],
      addCollateral: 'loans.edit',
      removeCollateral: 'loans.edit',
      update: ['loans.edit', 'loans.editConditions'],
      addCapital: 'loans.addCapital',
      writeOff: 'loans.writeOff',
      restoreWriteOff: 'loans.writeOff',
      remove: 'loans.delete',
    },
  ],
  [
    PaymentsController,
    {
      create: 'payments.create',
      findByLoan: 'payments.view',
      update: 'payments.edit',
      voidPayment: 'payments.void',
    },
  ],
  [
    CashController,
    {
      findDay: 'cash.view',
      findWeek: 'cash.view',
      listAccounts: 'cash.view',
      getSessions: 'cash.view',
      createManual: 'cash.createMovement',
      openSession: 'cash.closeSession',
      closeSession: 'cash.closeSession',
      createAccount: 'cash.manageAccounts',
      updateAccount: 'cash.manageAccounts',
      createTransfer: 'cash.manageAccounts',
      deleteMovement: 'cash.deleteMovement',
    },
  ],
  [
    InvestorsController,
    {
      findAll: 'investors.view',
      findOne: 'investors.view',
      create: 'investors.manage',
      update: 'investors.manage',
      remove: 'investors.delete',
    },
  ],
  [
    InvestmentsController,
    {
      listByInvestor: 'investors.view',
      findOne: 'investors.view',
      create: 'investors.manage',
      update: 'investors.manage',
      withdrawCapital: 'investors.manage',
      scheduleWithdrawal: 'investors.manage',
      cancelScheduledWithdrawal: 'investors.manage',
      addCapital: 'investors.manage',
    },
  ],
  [
    InvestorPaymentsController,
    {
      checkPeriod: 'investors.view',
      findByInvestment: 'investors.view',
      findByInvestor: 'investors.view',
      create: 'investors.payInterest',
    },
  ],
  [
    ReportsController,
    {
      home: ['dashboard.view', 'reports.viewOperational'],
      overview: ['dashboard.view', 'reports.viewOperational'],
      dashboard: ['dashboard.view', 'reports.viewOperational'],
      collectionPriorities: ['collections.view', 'dashboard.view', 'reports.viewOperational'],
      collectionCount: ['collections.view', 'dashboard.view', 'reports.viewOperational'],
      collectionCenter: ['collections.view', 'dashboard.view', 'reports.viewOperational'],
      portfolio: 'reports.viewOperational',
      collectors: 'reports.viewOperational',
      monthlyCollections: 'reports.viewOperational',
      weeklyMovement: 'reports.viewOperational',
      upcomingPayments: 'reports.viewOperational',
      collectorSettlement: 'reports.viewOperational',
      intelligence: 'reports.viewFinancial',
      profitLoss: 'reports.viewFinancial',
      cashFlowProjection: 'reports.viewFinancial',
    },
  ],
  [
    UsersController,
    {
      create: 'users.manage',
      findAll: 'users.manage',
      findOne: 'users.manage',
      update: 'users.manage',
      toggleActive: 'users.manage',
      getPortfolioAssignments: 'users.manage',
      updatePortfolioAssignments: 'users.manage',
      roleTemplates: 'users.manage',
      updateRoleTemplate: 'users.manage',
    },
  ],
  [
    SettingsController,
    {
      update: 'settings.manage',
      updateCardPinVault: 'settings.manage',
      updateGeminiApiKey: 'settings.manage',
    },
  ],
  [AuthController, { register: 'users.manage' }],
];

for (const [controller, methods] of routes) {
  for (const [method, expected] of Object.entries(methods)) {
    test(`${(controller as any).name}.${method} requires its granular permission`, () => {
      const handler = (controller.prototype as any)[method];
      const metadata = Array.isArray(expected) ? PERMISSIONS_ANY_KEY : PERMISSIONS_ALL_KEY;
      expect(Reflect.getMetadata(metadata, handler)).toEqual(
        Array.isArray(expected) ? expected : [expected],
      );
      const guards = [
        ...(Reflect.getMetadata(GUARDS_METADATA, controller) ?? []),
        ...(Reflect.getMetadata(GUARDS_METADATA, handler) ?? []),
      ];
      expect(guards).toContain(PermissionsGuard);
    });
  }
}

test('keeps the directory authenticated without requiring users.manage and ahead of id routes', () => {
  const handler = UsersController.prototype.directory;
  expect(Reflect.getMetadata(PERMISSIONS_ALL_KEY, handler)).toBeUndefined();
  expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('directory');
  const names = Object.getOwnPropertyNames(UsersController.prototype);
  expect(names.indexOf('directory')).toBeLessThan(names.indexOf('findOne'));
  expect(names.indexOf('roleTemplates')).toBeLessThan(names.indexOf('findOne'));
});

test.each(['SECRETARIA', 'SECRETARIO', 'COLLECTOR'] as const)(
  'permission guard enforces explicit grants and denials for %s',
  (role) => {
    const guard = new PermissionsGuard(new Reflector());
    const user = { role, permissions: resolveUserPermissions(role, { 'investors.manage': false }) };
    const context = {
      getHandler: () => InvestorsController.prototype.create,
      getClass: () => InvestorsController,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    };
    expect(() => guard.canActivate(context as never)).toThrow();
    user.permissions = resolveUserPermissions(role, { 'investors.manage': true });
    expect(guard.canActivate(context as never)).toBe(true);
  },
);
