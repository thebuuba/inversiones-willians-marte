import { SetMetadata } from '@nestjs/common';
import type { PermissionKey } from '@inversiones/shared';

export const PERMISSIONS_ALL_KEY = 'permissions_all';
export const PERMISSIONS_ANY_KEY = 'permissions_any';

export const RequirePermissions = (...permissions: PermissionKey[]) =>
  SetMetadata(PERMISSIONS_ALL_KEY, permissions);

export const RequireAnyPermission = (...permissions: PermissionKey[]) =>
  SetMetadata(PERMISSIONS_ANY_KEY, permissions);
