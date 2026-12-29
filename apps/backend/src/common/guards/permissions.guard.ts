import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  hasAllPermissions,
  hasAnyPermission,
  resolveUserPermissions,
  type PermissionKey,
  type UserPermissions,
  type UserRole,
} from '@inversiones/shared';
import { PERMISSIONS_ALL_KEY, PERMISSIONS_ANY_KEY } from '../decorators/permissions.decorator';

type AuthenticatedRequest = Request & {
  user?: {
    id?: string;
    role?: UserRole;
    permissions?: Partial<UserPermissions> | null;
  };
};

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredAll = this.reflector.getAllAndOverride<PermissionKey[] | undefined>(
      PERMISSIONS_ALL_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requiredAny = this.reflector.getAllAndOverride<PermissionKey[] | undefined>(
      PERMISSIONS_ANY_KEY,
      [context.getHandler(), context.getClass()],
    );

    if ((!requiredAll || requiredAll.length === 0) && (!requiredAny || requiredAny.length === 0)) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user?.role) {
      throw new ForbiddenException('No tienes permiso para realizar esta acción');
    }

    if (user.role === 'ADMIN') {
      return true;
    }

    const effective = resolveUserPermissions(user.role, user.permissions);

    if (
      requiredAll &&
      requiredAll.length > 0 &&
      !hasAllPermissions(effective, requiredAll, user.role)
    ) {
      throw new ForbiddenException('No tienes permiso para realizar esta acción');
    }

    if (
      requiredAny &&
      requiredAny.length > 0 &&
      !hasAnyPermission(effective, requiredAny, user.role)
    ) {
      throw new ForbiddenException('No tienes permiso para realizar esta acción');
    }

    return true;
  }
}
