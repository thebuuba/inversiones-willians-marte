import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { resolvePortfolioScope, type ScopeUser } from '../../common/portfolio-scope';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CreatePayrollRunDto } from './dto/create-payroll-run.dto';
import { EnsurePayrollMonthDto } from './dto/ensure-payroll-month.dto';
import { CreatePayrollEntryDto } from './dto/create-payroll-entry.dto';
import { UpdatePayrollStatusDto } from './dto/update-payroll-status.dto';
import { PayrollVoucherScannerService } from './payroll-voucher-scanner.service';
import { PayrollService } from './payroll.service';
import { SkipPayrollClientDto } from './dto/skip-payroll-client.dto';

@Controller('payroll')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PayrollController {
  constructor(
    private readonly payroll: PayrollService,
    private readonly voucherScanner: PayrollVoucherScannerService,
  ) {}

  @Get('runs')
  @RequirePermissions('payroll.view')
  async findRuns(@CurrentUser() user: ScopeUser) {
    return this.payroll.findRuns(await resolvePortfolioScope(user));
  }

  @Post('runs')
  @RequirePermissions('payroll.operate')
  async createRun(@CurrentUser() user: ScopeUser, @Body() dto: CreatePayrollRunDto) {
    return this.payroll.createRun(await resolvePortfolioScope(user), dto, user.id);
  }

  @Post('runs/ensure-month')
  @RequirePermissions('payroll.operate')
  async ensureMonthRun(@CurrentUser() user: ScopeUser, @Body() dto: EnsurePayrollMonthDto) {
    return this.payroll.ensureMonthRun(await resolvePortfolioScope(user), dto, user.id);
  }

  @Get('runs/:id')
  @RequirePermissions('payroll.view')
  async findRun(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    return this.payroll.findRun(await resolvePortfolioScope(user), id);
  }

  @Post('runs/:id/entries')
  @RequirePermissions('payroll.operate')
  async createEntry(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: CreatePayrollEntryDto,
  ) {
    return this.payroll.createEntry(await resolvePortfolioScope(user), id, dto, user.id);
  }

  @Post('entries/:entryId/deliver-change')
  @RequirePermissions('payroll.operate')
  async deliverChange(@CurrentUser() user: ScopeUser, @Param('entryId') id: string) {
    return this.payroll.deliverChange(await resolvePortfolioScope(user), id, user.id);
  }

  @Delete('entries/:entryId')
  @RequirePermissions('payments.void')
  async voidEntry(
    @CurrentUser() user: ScopeUser,
    @Param('entryId') entryId: string,
    @Body() body?: { reason?: string },
  ) {
    return this.payroll.voidEntry(
      await resolvePortfolioScope(user),
      entryId,
      user.id,
      body?.reason,
    );
  }

  @Post('runs/:id/skip')
  @RequirePermissions('payroll.operate')
  async skipClient(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: SkipPayrollClientDto,
  ) {
    return this.payroll.skipClient(await resolvePortfolioScope(user), id, dto, user.id);
  }

  @Delete('runs/:id/skip/:clientId')
  @RequirePermissions('payroll.operate')
  async unskipClient(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Param('clientId', ParseIntPipe) clientId: number,
  ) {
    return this.payroll.unskipClient(await resolvePortfolioScope(user), id, clientId, user.id);
  }

  @Patch('runs/:id/status')
  @RequirePermissions('payroll.operate')
  async updateStatus(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: UpdatePayrollStatusDto,
  ) {
    return this.payroll.updateStatus(await resolvePortfolioScope(user), id, dto.status);
  }

  @Delete('runs/:id/voucher-drafts/:clientId')
  @RequirePermissions('payroll.operate')
  async deleteVoucherDraft(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Param('clientId', ParseIntPipe) clientId: number,
  ) {
    return this.voucherScanner.deleteDraft(await resolvePortfolioScope(user), id, clientId);
  }

  @Get('pending-changes')
  @RequirePermissions('payroll.view')
  async pendingChanges(@CurrentUser() user: ScopeUser) {
    return this.payroll.pendingChanges(await resolvePortfolioScope(user));
  }
}
