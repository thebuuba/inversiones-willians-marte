import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { resolvePortfolioScope, type ScopeUser } from '../../common/portfolio-scope';
import { CollectionInteractionsService } from './collection-interactions.service';
import { CreateCollectionInteractionDto } from './dto/create-collection-interaction.dto';

@Controller('collection-interactions')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CollectionInteractionsController {
  constructor(private collectionInteractions: CollectionInteractionsService) {}

  @Post()
  @RequirePermissions('collections.manage')
  async create(@Body() dto: CreateCollectionInteractionDto, @CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.collectionInteractions.create(scope, dto, user.id);
  }

  @Delete('loan/:loanId/today-managed')
  @RequirePermissions('collections.manage')
  async unmarkToday(@CurrentUser() user: ScopeUser, @Param('loanId') loanId: string) {
    const scope = await resolvePortfolioScope(user);
    return this.collectionInteractions.unmarkToday(scope, loanId, user.id);
  }

  @Get('loan/:loanId')
  @RequirePermissions('collections.view')
  async findByLoan(@CurrentUser() user: ScopeUser, @Param('loanId') loanId: string) {
    const scope = await resolvePortfolioScope(user);
    return this.collectionInteractions.findByLoan(scope, loanId);
  }

  @Get('client/:clientId')
  @RequirePermissions('collections.view')
  async findByClient(
    @CurrentUser() user: ScopeUser,
    @Param('clientId', ParseIntPipe) clientId: number,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.collectionInteractions.findByClient(scope, clientId);
  }
}
