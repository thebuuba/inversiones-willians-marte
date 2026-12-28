import {
  Controller,
  Post,
  Get,
  Patch,
  Param,
  Body,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { UpdatePaymentDto } from './dto/update-payment.dto';
import { VoidPaymentDto } from './dto/void-payment.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators';
import {
  hasUserPermission,
  resolvePortfolioScope,
  type ScopeUser,
} from '../../common/portfolio-scope';

@Controller('payments')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PaymentsController {
  constructor(private payments: PaymentsService) {}

  @Post()
  @Roles('ADMIN', 'COLLECTOR')
  async create(@Body() dto: CreatePaymentDto, @CurrentUser() user: ScopeUser) {
    if (
      (dto.lateFeeOverride !== undefined || (dto.discountAmount ?? 0) > 0) &&
      !hasUserPermission(user, 'canWaiveLateFees')
    ) {
      throw new ForbiddenException('No tienes permiso para modificar o condonar mora');
    }
    const scope = await resolvePortfolioScope(user);
    return this.payments.create(scope, dto, user.id);
  }

  @Post(':id/void')
  @Roles('ADMIN', 'COLLECTOR')
  async voidPayment(
    @Param('id') id: string,
    @Body() dto: VoidPaymentDto,
    @CurrentUser() user: ScopeUser,
  ) {
    if (!hasUserPermission(user, 'canVoidPayments')) {
      throw new ForbiddenException('No tienes permiso para anular cobros');
    }
    const scope = await resolvePortfolioScope(user);
    return this.payments.voidPayment(scope, id, dto.reason?.trim() || 'Recibo eliminado', user.id);
  }

  @Get('loan/:loanId')
  @Roles('ADMIN', 'COLLECTOR')
  async findByLoan(@CurrentUser() user: ScopeUser, @Param('loanId') loanId: string) {
    const scope = await resolvePortfolioScope(user);
    return this.payments.findByLoan(scope, loanId);
  }

  @Patch(':id')
  @Roles('ADMIN', 'COLLECTOR')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdatePaymentDto,
    @CurrentUser() user: ScopeUser,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.payments.update(scope, id, dto, user.id);
  }
}
