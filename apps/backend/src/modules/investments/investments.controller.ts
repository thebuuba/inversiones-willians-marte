import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { AddCapitalDto } from './dto/add-capital.dto';
import { CreateInvestmentDto } from './dto/create-investment.dto';
import { ScheduleWithdrawalDto } from './dto/schedule-withdrawal.dto';
import { UpdateInvestmentDto } from './dto/update-investment.dto';
import { WithdrawCapitalDto } from './dto/withdraw-capital.dto';
import { InvestmentsService } from './investments.service';

@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class InvestmentsController {
  constructor(private investments: InvestmentsService) {}

  @Post('investors/:investorId/investments')
  @RequirePermissions('investors.manage')
  create(
    @Param('investorId') investorId: string,
    @Body() dto: CreateInvestmentDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.investments.create(investorId, dto, userId);
  }

  @Get('investors/:investorId/investments')
  @RequirePermissions('investors.view')
  listByInvestor(@Param('investorId') investorId: string) {
    return this.investments.listByInvestor(investorId);
  }

  @Get('investments/:investmentId')
  @RequirePermissions('investors.view')
  findOne(@Param('investmentId') investmentId: string) {
    return this.investments.findOne(investmentId);
  }

  @Patch('investments/:investmentId')
  @RequirePermissions('investors.manage')
  update(
    @Param('investmentId') investmentId: string,
    @Body() dto: UpdateInvestmentDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.investments.update(investmentId, dto, userId);
  }

  @Post('investments/:investmentId/capital-withdrawals')
  @RequirePermissions('investors.manage')
  withdrawCapital(
    @Param('investmentId') investmentId: string,
    @Body() dto: WithdrawCapitalDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.investments.withdrawCapital(investmentId, dto, userId);
  }

  @Patch('investments/:investmentId/scheduled-withdrawal')
  @RequirePermissions('investors.manage')
  scheduleWithdrawal(
    @Param('investmentId') investmentId: string,
    @Body() dto: ScheduleWithdrawalDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.investments.scheduleWithdrawal(investmentId, dto, userId);
  }

  @Delete('investments/:investmentId/scheduled-withdrawal')
  @RequirePermissions('investors.manage')
  cancelScheduledWithdrawal(
    @Param('investmentId') investmentId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.investments.cancelScheduledWithdrawal(investmentId, userId);
  }

  @Post('investments/:investmentId/capital-additions')
  @RequirePermissions('investors.manage')
  addCapital(
    @Param('investmentId') investmentId: string,
    @Body() dto: AddCapitalDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.investments.addCapital(investmentId, dto, userId);
  }
}
