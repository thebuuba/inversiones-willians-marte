import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  BadRequestException,
  Controller,
  Post,
  Get,
  Param,
  Query,
  Body,
  UseGuards,
} from '@nestjs/common';
import { InvestorPaymentsService } from './investor-payments.service';
import { CreateInvestorPaymentDto } from './dto/create-investor-payment.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CurrentUser } from '../../common/decorators';

@Controller('investor-payments')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class InvestorPaymentsController {
  constructor(private service: InvestorPaymentsService) {}

  @Post()
  @RequirePermissions('investors.payInterest')
  create(@Body() dto: CreateInvestorPaymentDto, @CurrentUser('id') userId: string) {
    return this.service.create(dto, userId);
  }

  @Get('check')
  @RequirePermissions('investors.view')
  checkPeriod(
    @Query('investorId') investorId: string,
    @Query('investmentId') investmentId: string,
    @Query('periodMonth') periodMonth: string,
    @Query('periodYear') periodYear: string,
  ) {
    if (
      !Number.isInteger(Number(periodMonth)) ||
      Number(periodMonth) < 1 ||
      Number(periodMonth) > 12 ||
      !Number.isInteger(Number(periodYear)) ||
      Number(periodYear) < 1 ||
      Number(periodYear) > 9999
    ) {
      throw new BadRequestException('Invalid payment period');
    }
    return this.service.checkPeriod(
      Number(periodMonth),
      Number(periodYear),
      investmentId,
      investorId,
    );
  }

  @Get('investment/:investmentId')
  @RequirePermissions('investors.view')
  findByInvestment(@Param('investmentId') investmentId: string) {
    return this.service.findByInvestment(investmentId);
  }

  @Get(':investorId')
  @RequirePermissions('investors.view')
  findByInvestor(@Param('investorId') investorId: string) {
    return this.service.findByInvestor(investorId);
  }
}
