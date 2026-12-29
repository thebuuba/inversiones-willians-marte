import { GUARDS_METADATA } from '@nestjs/common/constants';
import { PERMISSIONS_ALL_KEY } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { InvestorsController } from './investors.controller';

function permissionsFor(method: keyof InvestorsController) {
  return Reflect.getMetadata(PERMISSIONS_ALL_KEY, InvestorsController.prototype[method]);
}

test('protects investor writes with granular permissions', () => {
  expect(permissionsFor('create')).toEqual(['investors.manage']);
  expect(permissionsFor('update')).toEqual(['investors.manage']);
  expect(permissionsFor('remove')).toEqual(['investors.delete']);
});

test('requires investors.view to read investors', () => {
  expect(permissionsFor('findAll')).toEqual(['investors.view']);
  expect(permissionsFor('findOne')).toEqual(['investors.view']);
});

test('uses the permissions guard for investor routes', () => {
  const guards = Reflect.getMetadata(GUARDS_METADATA, InvestorsController);
  expect(guards).toContain(PermissionsGuard);
});
