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
import { CurrentUser, Roles } from '../../common/decorators';
import { RolesGuard } from '../../common/guards';
import { resolvePortfolioScope, type ScopeUser } from '../../common/portfolio-scope';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CreatePayrollRunDto } from './dto/create-payroll-run.dto';
import { CreatePayrollEntryDto } from './dto/create-payroll-entry.dto';
import { UpdatePayrollStatusDto } from './dto/update-payroll-status.dto';
import { PayrollService } from './payroll.service';
import { SkipPayrollClientDto } from './dto/skip-payroll-client.dto';

@Controller('payroll')
@UseGuards(JwtAuthGuard)
export class PayrollController {
  constructor(private readonly payroll: PayrollService) {}

  @Get('runs')
  async findRuns(@CurrentUser() user: ScopeUser) {
    return this.payroll.findRuns(await resolvePortfolioScope(user));
  }

  @Post('runs')
  async createRun(@CurrentUser() user: ScopeUser, @Body() dto: CreatePayrollRunDto) {
    return this.payroll.createRun(await resolvePortfolioScope(user), dto, user.id);
  }

  @Get('runs/:id')
  async findRun(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    return this.payroll.findRun(await resolvePortfolioScope(user), id);
  }

  @Post('runs/:id/entries')
  async createEntry(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: CreatePayrollEntryDto,
  ) {
    return this.payroll.createEntry(await resolvePortfolioScope(user), id, dto, user.id);
  }

  @Post('entries/:entryId/deliver-change')
  async deliverChange(@CurrentUser() user: ScopeUser, @Param('entryId') id: string) {
    return this.payroll.deliverChange(await resolvePortfolioScope(user), id, user.id);
  }

  @Post('runs/:id/skip')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'COLLECTOR')
  async skipClient(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: SkipPayrollClientDto,
  ) {
    return this.payroll.skipClient(await resolvePortfolioScope(user), id, dto, user.id);
  }

  @Delete('runs/:id/skip/:clientId')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'COLLECTOR')
  async unskipClient(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Param('clientId', ParseIntPipe) clientId: number,
  ) {
    return this.payroll.unskipClient(await resolvePortfolioScope(user), id, clientId, user.id);
  }

  @Patch('runs/:id/status')
  async updateStatus(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: UpdatePayrollStatusDto,
  ) {
    return this.payroll.updateStatus(await resolvePortfolioScope(user), id, dto.status);
  }

  @Get('pending-changes')
  async pendingChanges(@CurrentUser() user: ScopeUser) {
    return this.payroll.pendingChanges(await resolvePortfolioScope(user));
  }
}
