import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { RequireAnyPermission } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import type { ScopeUser } from '../../common/portfolio-scope';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import {
  CreateVisitRouteItemDto,
  GenerateVisitRouteDto,
  UpdateVisitRouteItemDto,
} from './dto/visit-routes.dto';
import { VisitRoutesService } from './visit-routes.service';

@Controller('visit-routes')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class VisitRoutesController {
  constructor(private readonly visitRoutes: VisitRoutesService) {}

  @Get()
  @RequireAnyPermission('collections.view', 'dashboard.view', 'clients.view')
  getRoute(
    @CurrentUser() user: ScopeUser,
    @Query('collectorId') collectorId?: string,
    @Query('date') date?: string,
  ) {
    return this.visitRoutes.getRoute(user, collectorId, date);
  }

  @Post('generate')
  @RequireAnyPermission('collections.manage', 'users.manage')
  generateRoute(@CurrentUser() user: ScopeUser, @Body() dto: GenerateVisitRouteDto) {
    return this.visitRoutes.generateRoute(user, dto);
  }

  @Post('items')
  @RequireAnyPermission('collections.manage', 'users.manage')
  addItem(@CurrentUser() user: ScopeUser, @Body() dto: CreateVisitRouteItemDto) {
    return this.visitRoutes.addItem(user, dto);
  }

  @Patch('items/:id')
  @RequireAnyPermission('collections.view', 'collections.manage', 'users.manage')
  updateItem(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: UpdateVisitRouteItemDto,
  ) {
    return this.visitRoutes.updateItem(user, id, dto);
  }

  @Delete('items/:id')
  @RequireAnyPermission('collections.manage', 'users.manage')
  deleteItem(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    return this.visitRoutes.deleteItem(user, id);
  }
}
