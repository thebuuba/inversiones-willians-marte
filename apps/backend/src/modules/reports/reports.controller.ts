import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser, Roles } from '../../common/decorators';
import { RolesGuard } from '../../common/guards';
import { resolvePortfolioScope, type ScopeUser } from '../../common/portfolio-scope';

@Controller('reports')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReportsController {
  constructor(private reports: ReportsService) {}

  @Get('intelligence')
  @Roles('ADMIN')
  @Header('Cache-Control', 'private, max-age=15, stale-while-revalidate=30')
  async intelligence(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.businessIntelligence(scope);
  }

  @Get('home')
  @Roles('ADMIN', 'COLLECTOR')
  @Header('Cache-Control', 'private, max-age=10, stale-while-revalidate=30')
  async home(@CurrentUser() user: ScopeUser, @Query('date') date?: string) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.homeBundle(scope, date);
  }

  @Get('overview')
  @Header('Cache-Control', 'private, max-age=10, stale-while-revalidate=30')
  @Roles('ADMIN', 'COLLECTOR')
  async overview(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.overview(scope);
  }

  @Get('dashboard')
  @Roles('ADMIN', 'COLLECTOR')
  async dashboard(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.dashboard(scope);
  }

  @Get('collections/priorities')
  @Roles('ADMIN', 'COLLECTOR')
  async collectionPriorities(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.collectionPriorities(scope);
  }

  @Get('collection-count')
  @Roles('ADMIN', 'COLLECTOR')
  async collectionCount(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.collectionCount(scope);
  }

  @Get('collections/center')
  @Roles('ADMIN', 'COLLECTOR')
  async collectionCenter(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.collectionCenter(scope);
  }

  @Get('portfolio')
  @Roles('ADMIN', 'COLLECTOR')
  async portfolio(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.portfolioByStatus(scope);
  }

  @Get('collectors')
  @Roles('ADMIN', 'COLLECTOR')
  async collectors(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.collectorPerformance(scope);
  }

  @Get('collections/monthly')
  @Roles('ADMIN', 'COLLECTOR')
  async monthlyCollections(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.monthlyCollections(scope);
  }

  @Get('movement/weekly')
  @Roles('ADMIN', 'COLLECTOR')
  async weeklyMovement(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.weeklyMovement(scope);
  }

  @Get('payments/upcoming')
  @Roles('ADMIN', 'COLLECTOR')
  async upcomingPayments(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.upcomingPayments(scope);
  }

  @Get('profit-loss')
  @Roles('ADMIN')
  async profitLoss(
    @CurrentUser() user: ScopeUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.profitLoss(scope, from, to);
  }

  @Get(['cashflow-projection', 'cash-flow-projection'])
  @Roles('ADMIN')
  async cashFlowProjection(@CurrentUser() user: ScopeUser, @Query('days') days?: string) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.cashFlowProjection(scope, days);
  }

  @Get(['collectors/settlement', 'collector-settlement'])
  @Roles('ADMIN', 'COLLECTOR')
  async collectorSettlement(@CurrentUser() user: ScopeUser, @Query('date') date?: string) {
    const scope = await resolvePortfolioScope(user);
    return this.reports.collectorSettlement(scope, date);
  }
}
