import {
  RequirePermissions,
  RequireAnyPermission,
} from '../../common/decorators/permissions.decorator';
import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import {
  hasUserPermission,
  resolvePortfolioScope,
  type ScopeUser,
} from '../../common/portfolio-scope';

@Controller('reports')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ReportsController {
  constructor(private reports: ReportsService) {}

  private async resolveScope(user: ScopeUser) {
    return {
      ...(await resolvePortfolioScope(user)),
      canViewInvestors:
        hasUserPermission(user, 'dashboard.viewInvestorsWidget') ||
        hasUserPermission(user, 'investors.view'),
      canViewAudit: hasUserPermission(user, 'audit.view'),
    };
  }

  @Get('intelligence')
  @RequirePermissions('reports.viewFinancial')
  @Header('Cache-Control', 'private, max-age=15, stale-while-revalidate=30')
  async intelligence(@CurrentUser() user: ScopeUser) {
    const scope = await this.resolveScope(user);
    return this.reports.businessIntelligence(scope);
  }

  @Get('home')
  @RequireAnyPermission('dashboard.view', 'reports.viewOperational')
  @Header('Cache-Control', 'private, max-age=10, stale-while-revalidate=30')
  async home(@CurrentUser() user: ScopeUser, @Query('date') date?: string) {
    const scope = await this.resolveScope(user);
    return this.reports.homeBundle(scope, date);
  }

  @Get('overview')
  @Header('Cache-Control', 'private, max-age=10, stale-while-revalidate=30')
  @RequireAnyPermission('dashboard.view', 'reports.viewOperational')
  async overview(@CurrentUser() user: ScopeUser) {
    const scope = await this.resolveScope(user);
    return this.reports.overview(scope);
  }

  @Get('dashboard')
  @RequireAnyPermission('dashboard.view', 'reports.viewOperational')
  async dashboard(@CurrentUser() user: ScopeUser) {
    const scope = await this.resolveScope(user);
    return this.reports.dashboard(scope);
  }

  @Get('collections/priorities')
  @RequireAnyPermission('collections.view', 'dashboard.view', 'reports.viewOperational')
  async collectionPriorities(@CurrentUser() user: ScopeUser) {
    const scope = await this.resolveScope(user);
    return this.reports.collectionPriorities(scope);
  }

  @Get('collection-count')
  @RequireAnyPermission('collections.view', 'dashboard.view', 'reports.viewOperational')
  async collectionCount(@CurrentUser() user: ScopeUser) {
    const scope = await this.resolveScope(user);
    return this.reports.collectionCount(scope);
  }

  @Get('collections/center')
  @RequireAnyPermission('collections.view', 'dashboard.view', 'reports.viewOperational')
  async collectionCenter(@CurrentUser() user: ScopeUser) {
    const scope = await this.resolveScope(user);
    return this.reports.collectionCenter(scope);
  }

  @Get('portfolio')
  @RequirePermissions('reports.viewOperational')
  async portfolio(@CurrentUser() user: ScopeUser) {
    const scope = await this.resolveScope(user);
    return this.reports.portfolioByStatus(scope);
  }

  @Get('collectors')
  @RequirePermissions('reports.viewOperational')
  async collectors(@CurrentUser() user: ScopeUser) {
    const scope = await this.resolveScope(user);
    return this.reports.collectorPerformance(scope);
  }

  @Get('collections/monthly')
  @RequirePermissions('reports.viewOperational')
  async monthlyCollections(@CurrentUser() user: ScopeUser) {
    const scope = await this.resolveScope(user);
    return this.reports.monthlyCollections(scope);
  }

  @Get('movement/weekly')
  @RequirePermissions('reports.viewOperational')
  async weeklyMovement(@CurrentUser() user: ScopeUser) {
    const scope = await this.resolveScope(user);
    return this.reports.weeklyMovement(scope);
  }

  @Get('payments/upcoming')
  @RequirePermissions('reports.viewOperational')
  async upcomingPayments(@CurrentUser() user: ScopeUser) {
    const scope = await this.resolveScope(user);
    return this.reports.upcomingPayments(scope);
  }

  @Get('profit-loss')
  @RequirePermissions('reports.viewFinancial')
  async profitLoss(
    @CurrentUser() user: ScopeUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const scope = await this.resolveScope(user);
    return this.reports.profitLoss(scope, from, to);
  }

  @Get(['cashflow-projection', 'cash-flow-projection'])
  @RequirePermissions('reports.viewFinancial')
  async cashFlowProjection(@CurrentUser() user: ScopeUser, @Query('days') days?: string) {
    const scope = await this.resolveScope(user);
    return this.reports.cashFlowProjection(scope, days);
  }

  @Get(['collectors/settlement', 'collector-settlement'])
  @RequirePermissions('reports.viewOperational')
  async collectorSettlement(@CurrentUser() user: ScopeUser, @Query('date') date?: string) {
    const scope = await this.resolveScope(user);
    return this.reports.collectorSettlement(scope, date);
  }
}
