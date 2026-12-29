import { PERMISSIONS_ALL_KEY } from '../../common/decorators/permissions.decorator';
import { InvestmentsController } from './investments.controller';

function permissionsFor(method: keyof InvestmentsController) {
  return Reflect.getMetadata(PERMISSIONS_ALL_KEY, InvestmentsController.prototype[method]);
}

test('requires investors.manage for capital changes', () => {
  expect(permissionsFor('create')).toEqual(['investors.manage']);
  expect(permissionsFor('addCapital')).toEqual(['investors.manage']);
  expect(permissionsFor('withdrawCapital')).toEqual(['investors.manage']);
  expect(permissionsFor('scheduleWithdrawal')).toEqual(['investors.manage']);
  expect(permissionsFor('cancelScheduledWithdrawal')).toEqual(['investors.manage']);
  expect(permissionsFor('update')).toEqual(['investors.manage']);
});

test('requires investors.view for investment details', () => {
  expect(permissionsFor('listByInvestor')).toEqual(['investors.view']);
  expect(permissionsFor('findOne')).toEqual(['investors.view']);
});
