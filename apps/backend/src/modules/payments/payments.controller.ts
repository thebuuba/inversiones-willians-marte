import { RequirePermissions } from '../../common/decorators/permissions.decorator';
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
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CurrentUser } from '../../common/decorators';
import {
  hasUserPermission,
  resolvePortfolioScope,
  type ScopeUser,
} from '../../common/portfolio-scope';

@Controller('payments')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PaymentsController {
  constructor(private payments: PaymentsService) {}

  @Post()
  @RequirePermissions('payments.create')
  async create(@Body() dto: CreatePaymentDto, @CurrentUser() user: ScopeUser) {
    if (
      (dto.lateFeeOverride !== undefined || (dto.discountAmount ?? 0) > 0) &&
      !hasUserPermission(user, 'payments.waiveLateFees')
    ) {
      throw new ForbiddenException('No tienes permiso para modificar o condonar mora');
    }
    const scope = await resolvePortfolioScope(user);
    return this.payments.create(scope, dto, user.id);
  }

  @Post(':id/void')
  @RequirePermissions('payments.void')
  async voidPayment(
    @Param('id') id: string,
    @Body() dto: VoidPaymentDto,
    @CurrentUser() user: ScopeUser,
  ) {
    if (!hasUserPermission(user, 'payments.void')) {
      throw new ForbiddenException('No tienes permiso para anular cobros');
    }
    const scope = await resolvePortfolioScope(user);
    return this.payments.voidPayment(scope, id, dto.reason?.trim() || 'Recibo eliminado', user.id);
  }

  @Get('loan/:loanId')
  @RequirePermissions('payments.view')
  async findByLoan(@CurrentUser() user: ScopeUser, @Param('loanId') loanId: string) {
    const scope = await resolvePortfolioScope(user);
    return this.payments.findByLoan(scope, loanId);
  }

  @Patch(':id')
  @RequirePermissions('payments.edit')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdatePaymentDto,
    @CurrentUser() user: ScopeUser,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.payments.update(scope, id, dto, user.id);
  }
}
