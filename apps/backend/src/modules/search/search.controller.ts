import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators';
import { RequireAnyPermission } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { resolvePortfolioScope, type ScopeUser } from '../../common/portfolio-scope';
import { SearchQueryDto } from './dto/search-query.dto';
import { SearchService } from './search.service';

@Controller('search')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SearchController {
  constructor(private searchService: SearchService) {}

  @Get()
  @RequireAnyPermission('clients.view', 'loans.view', 'investors.view')
  async search(@CurrentUser() user: ScopeUser, @Query() query: SearchQueryDto) {
    const scope = await resolvePortfolioScope(user);
    return this.searchService.search(scope, query.q, user);
  }
}
