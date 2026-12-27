import {
  Controller,
  Post,
  Get,
  Param,
  Query,
  UseGuards,
  Body,
  Delete,
  HttpCode,
  Patch,
  ForbiddenException,
} from '@nestjs/common';
import { LoansService } from './loans.service';
import { CreateLoanDto } from './dto/create-loan.dto';
import { ImportLoansDto } from './dto/import-loans.dto';
import { AddLoanCapitalDto } from './dto/add-loan-capital.dto';
import { UpdateLoanDto } from './dto/update-loan.dto';
import { CreateLoanCollateralDto } from './dto/loan-collateral.dto';
import { WriteOffLoanDto } from './dto/write-off-loan.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators';
import { resolveUserPermissions } from '@inversiones/shared';
import {
  assertClientAccess,
  assertLoanAccess,
  resolvePortfolioScope,
  type PortfolioScope,
  type ScopeUser,
} from '../../common/portfolio-scope';

type ScopeUserWithPermissions = ScopeUser & { permissions?: unknown };

function resolvePermissions(user: ScopeUserWithPermissions) {
  return resolveUserPermissions(user.role, user.permissions);
}

@Controller('loans')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LoansController {
  constructor(private loans: LoansService) {}

  @Post()
  @Roles('ADMIN', 'COLLECTOR')
  async create(@Body() dto: CreateLoanDto, @CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    await assertClientAccess(scope, dto.clientId);

    if (!scope.isAdmin && dto.portfolioId && !scope.portfolioIds.includes(dto.portfolioId)) {
      throw new ForbiddenException('You cannot create loans in this portfolio');
    }

    for (const sourceLoanId of dto.sourceLoanIds ?? []) {
      await assertLoanAccess(scope, sourceLoanId);
    }

    return scope.isAdmin
      ? this.loans.create(dto, user.id, { isAdmin: true })
      : this.loans.create(dto, user.id);
  }

  @Post('import')
  @Roles('ADMIN', 'COLLECTOR')
  async importLoans(@Body() dto: ImportLoansDto, @CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.importLoans(dto, user.id, scope);
  }

  @Get()
  @Roles('ADMIN', 'COLLECTOR')
  async findAll(
    @CurrentUser() user: ScopeUser,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
    @Query('sort') sort?: string,
    @Query('paymentDay') paymentDay?: string,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.findAll(
      scope,
      status,
      search,
      take ? parseInt(take, 10) : 50,
      skip ? parseInt(skip, 10) : 0,
      sort,
      paymentDay,
    );
  }

  @Get('summary')
  @Roles('ADMIN', 'COLLECTOR')
  async getPortfolioSummary(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.getPortfolioSummary(scope);
  }

  @Get(':id')
  @Roles('ADMIN', 'COLLECTOR')
  async findOne(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.findOne(scope, id);
  }

  @Post(':id/capital-additions')
  @Roles('ADMIN', 'COLLECTOR')
  async addCapital(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: AddLoanCapitalDto,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.addCapital(scope, id, dto, user.id);
  }

  @Get(':id/payoff-quote')
  @Roles('ADMIN', 'COLLECTOR')
  async getPayoffQuote(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Query('payoffDate') payoffDate: string,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.getPayoffQuote(scope, id, payoffDate);
  }

  @Get(':id/receipt')
  @Roles('ADMIN', 'COLLECTOR')
  async getReceipt(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.getReceipt(scope, id);
  }

  @Post(':id/receipt')
  @Roles('ADMIN', 'COLLECTOR')
  async ensureReceipt(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.ensureReceipt(scope, id, user.id);
  }

  @Post(':id/collaterals')
  @Roles('ADMIN', 'COLLECTOR')
  async addCollateral(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: CreateLoanCollateralDto,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.addCollateral(scope, id, dto, user.id);
  }

  @Delete(':id/collaterals/:collateralId')
  @Roles('ADMIN', 'COLLECTOR')
  async removeCollateral(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Param('collateralId') collateralId: string,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.removeCollateral(scope, id, collateralId, user.id);
  }

  @Post(':id/write-off')
  @Roles('ADMIN', 'COLLECTOR')
  async writeOff(
    @CurrentUser() user: ScopeUserWithPermissions,
    @Param('id') id: string,
    @Body() dto: WriteOffLoanDto,
  ) {
    const scope = await resolvePortfolioScope(user);
    const permissions = resolvePermissions(user);
    if (!scope.isAdmin && !permissions.canWriteOffLoans) {
      throw new ForbiddenException('No tienes permiso para castigar préstamos');
    }
    return this.loans.writeOff(scope, id, dto.reason, user.id);
  }

  @Post(':id/restore-write-off')
  @Roles('ADMIN', 'COLLECTOR')
  async restoreWriteOff(@CurrentUser() user: ScopeUserWithPermissions, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    const permissions = resolvePermissions(user);
    if (!scope.isAdmin && !permissions.canWriteOffLoans) {
      throw new ForbiddenException('No tienes permiso para restaurar préstamos castigados');
    }
    return this.loans.restoreWriteOff(scope, id, user.id);
  }

  @Patch(':id')
  @Roles('ADMIN', 'COLLECTOR')
  async update(
    @CurrentUser() user: ScopeUserWithPermissions,
    @Param('id') id: string,
    @Body() dto: UpdateLoanDto,
  ) {
    const scope = await resolvePortfolioScope(user);
    if (!scope.isAdmin && dto.portfolioId !== undefined) {
      throw new ForbiddenException('Only administrators can reassign loan portfolios');
    }
    const permissions = resolvePermissions(user);
    const serviceScope: PortfolioScope & { canEditLoanConditions?: boolean } =
      !scope.isAdmin && permissions.canEditLoanConditions
        ? { ...scope, canEditLoanConditions: true }
        : scope;
    return this.loans.update(serviceScope, id, dto, user.id);
  }

  @Delete(':id')
  @HttpCode(204)
  @Roles('ADMIN')
  async remove(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    await this.loans.remove(scope, id);
  }

  @Get(':id/summary')
  @Roles('ADMIN', 'COLLECTOR')
  async getSummary(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.getSummary(scope, id);
  }
}
