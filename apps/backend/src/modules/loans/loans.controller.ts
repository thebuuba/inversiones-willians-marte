import {
  RequirePermissions,
  RequireAnyPermission,
} from '../../common/decorators/permissions.decorator';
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
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CurrentUser } from '../../common/decorators';
import {
  assertClientAccess,
  hasUserPermission,
  assertLoanAccess,
  resolvePortfolioScope,
  type PortfolioScope,
  type ScopeUser,
} from '../../common/portfolio-scope';

@Controller('loans')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LoansController {
  constructor(private loans: LoansService) {}

  @Post()
  @RequirePermissions('loans.create')
  async create(@Body() dto: CreateLoanDto, @CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    await assertClientAccess(scope, dto.clientId);

    if (
      !scope.isAdmin &&
      !scope.unrestricted &&
      dto.portfolioId &&
      !scope.portfolioIds.includes(dto.portfolioId)
    ) {
      throw new ForbiddenException('You cannot create loans in this portfolio');
    }

    for (const sourceLoanId of dto.sourceLoanIds ?? []) {
      await assertLoanAccess(scope, sourceLoanId);
    }

    if (dto.overrideCreditLimit && !hasUserPermission(user, 'loans.overrideCreditLimit')) {
      throw new ForbiddenException('No tienes permiso para exceder el límite de crédito');
    }
    return this.loans.create(dto, user.id, {
      isAdmin: scope.isAdmin,
      canOverrideCreditLimit: hasUserPermission(user, 'loans.overrideCreditLimit'),
    });
  }

  @Post('import')
  @RequirePermissions('loans.create')
  async importLoans(@Body() dto: ImportLoansDto, @CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.importLoans(dto, user.id, scope);
  }

  @Get()
  @RequirePermissions('loans.view')
  async findAll(
    @CurrentUser() user: ScopeUser,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
    @Query('sort') sort?: string,
    @Query('paymentDay') paymentDay?: string,
    @Query('portfolioId') portfolioId?: string,
    @Query('hasCard') hasCard?: string,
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
      portfolioId,
      hasCard,
    );
  }

  @Get('summary')
  @RequirePermissions('loans.view')
  async getPortfolioSummary(@CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.getPortfolioSummary(scope);
  }

  @Get(':id')
  @RequirePermissions('loans.view')
  async findOne(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.findOne(scope, id);
  }

  @Post(':id/capital-additions')
  @RequirePermissions('loans.addCapital')
  async addCapital(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: AddLoanCapitalDto,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.addCapital(scope, id, dto, user.id);
  }

  @Get(':id/payoff-quote')
  @RequirePermissions('loans.view')
  async getPayoffQuote(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Query('payoffDate') payoffDate: string,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.getPayoffQuote(scope, id, payoffDate);
  }

  @Get(':id/receipt')
  @RequirePermissions('loans.view')
  async getReceipt(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.getReceipt(scope, id);
  }

  @Post(':id/receipt')
  @RequireAnyPermission('loans.create', 'payments.create', 'loans.edit')
  async ensureReceipt(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.ensureReceipt(scope, id, user.id);
  }

  @Post(':id/collaterals')
  @RequirePermissions('loans.edit')
  async addCollateral(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: CreateLoanCollateralDto,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.addCollateral(scope, id, dto, user.id);
  }

  @Delete(':id/collaterals/:collateralId')
  @RequirePermissions('loans.edit')
  async removeCollateral(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Param('collateralId') collateralId: string,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.removeCollateral(scope, id, collateralId, user.id);
  }

  @Post(':id/write-off')
  @RequirePermissions('loans.writeOff')
  async writeOff(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: WriteOffLoanDto,
  ) {
    const scope = await resolvePortfolioScope(user);
    if (!hasUserPermission(user, 'loans.writeOff')) {
      throw new ForbiddenException('No tienes permiso para castigar préstamos');
    }
    return this.loans.writeOff(scope, id, dto.reason, user.id);
  }

  @Post(':id/restore-write-off')
  @RequirePermissions('loans.writeOff')
  async restoreWriteOff(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    if (!hasUserPermission(user, 'loans.writeOff')) {
      throw new ForbiddenException('No tienes permiso para restaurar préstamos castigados');
    }
    return this.loans.restoreWriteOff(scope, id, user.id);
  }

  @Patch(':id')
  @RequireAnyPermission('loans.edit', 'loans.editConditions')
  async update(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: UpdateLoanDto,
  ) {
    const scope = await resolvePortfolioScope(user);
    if (dto.portfolioId !== undefined) {
      if (!hasUserPermission(user, 'loans.edit')) {
        throw new ForbiddenException('No tienes permiso para reasignar carteras');
      }
      if (
        dto.portfolioId &&
        !scope.unrestricted &&
        !scope.isAdmin &&
        !scope.portfolioIds.includes(dto.portfolioId)
      ) {
        throw new ForbiddenException('No tienes acceso a la cartera seleccionada');
      }
    }
    if (
      Object.keys(dto).some((key) =>
        [
          'notes',
          'guarantorName',
          'guarantorIdentification',
          'guarantorPhone',
          'guarantorRelation',
        ].includes(key),
      ) &&
      !hasUserPermission(user, 'loans.edit')
    ) {
      throw new ForbiddenException('No tienes permiso para modificar datos generales del préstamo');
    }
    const serviceScope: PortfolioScope & { canEditLoanConditions: boolean; canEditLoans: boolean } =
      {
        ...scope,
        canEditLoanConditions: hasUserPermission(user, 'loans.editConditions'),
        canEditLoans: hasUserPermission(user, 'loans.edit'),
      };
    return this.loans.update(serviceScope, id, dto, user.id);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('loans.delete')
  async remove(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    await this.loans.remove(scope, id);
  }

  @Get(':id/summary')
  @RequirePermissions('loans.view')
  async getSummary(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    return this.loans.getSummary(scope, id);
  }
}
