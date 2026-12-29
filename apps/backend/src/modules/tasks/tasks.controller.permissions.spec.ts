import { GUARDS_METADATA } from '@nestjs/common/constants';
import { PERMISSIONS_ALL_KEY } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TasksController } from './tasks.controller';

function permissionsFor(method: keyof TasksController) {
  return Reflect.getMetadata(PERMISSIONS_ALL_KEY, TasksController.prototype[method]);
}

test('limits task deletion to the collections.deleteTasks permission', () => {
  expect(permissionsFor('remove')).toEqual(['collections.deleteTasks']);
});

test('requires permissions for viewing, creating and updating tasks', () => {
  expect(permissionsFor('findAll')).toEqual(['collections.view']);
  expect(permissionsFor('findOne')).toEqual(['collections.view']);
  expect(permissionsFor('count')).toEqual(['collections.view']);
  expect(permissionsFor('create')).toEqual(['collections.manage']);
  expect(permissionsFor('update')).toEqual(['collections.manage']);
});

test('uses the permissions guard for task routes', () => {
  const guards = Reflect.getMetadata(GUARDS_METADATA, TasksController);
  expect(guards).toContain(PermissionsGuard);
});
