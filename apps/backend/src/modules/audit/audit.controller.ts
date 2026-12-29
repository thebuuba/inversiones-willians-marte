import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { AuditService } from './audit.service';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';
import {
  RequireAnyPermission,
  RequirePermissions,
} from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { resolvePortfolioScope, type ScopeUser } from '../../common/portfolio-scope';

@Controller('audit')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AuditController {
  constructor(private audit: AuditService) {}

  @Get()
  @RequirePermissions('audit.view')
  findAll(
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
    @Query('take') take?: string,
  ) {
    const limit = Number(take);
    return this.audit.findAll(
      entityType,
      entityId,
      Number.isInteger(limit) && limit > 0 ? limit : 6,
    );
  }

  @Get('client/:clientId/history')
  @RequireAnyPermission('clients.view', 'audit.view')
  async findClientHistory(
    @CurrentUser() user: ScopeUser,
    @Param('clientId', ParseIntPipe) clientId: number,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.audit.findClientHistory(scope, clientId);
  }
}
