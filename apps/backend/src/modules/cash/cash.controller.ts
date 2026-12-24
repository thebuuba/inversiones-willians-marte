import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { resolveUserPermissions } from '@inversiones/shared';
import { CashService } from './cash.service';
import { CreateCashMovementDto } from './dto/create-cash-movement.dto';
import { CreateCashAccountDto, UpdateCashAccountDto } from './dto/cash-account.dto';
import { CreateCashTransferDto } from './dto/create-cash-transfer.dto';
import { CloseCashSessionDto, OpenCashSessionDto } from './dto/cash-session.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators';

type CashUser = {
  id?: string;
  role?: string;
  permissions?: unknown;
};

@Controller('cash')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CashController {
  constructor(private readonly cash: CashService) {}

  private assertCanCloseCash(user?: CashUser) {
    const role = String(user?.role ?? '')
      .trim()
      .toUpperCase();
    if (role === 'ADMIN') return;
    if (!resolveUserPermissions(role, user?.permissions).canCloseCash) {
      throw new ForbiddenException('No tiene permiso para realizar arqueos de caja');
    }
  }

  @Get()
  @Roles('ADMIN', 'COLLECTOR')
  findDay(@Query('date') date: string, @Query('accountId') accountId?: string) {
    return this.cash.findDay(date, accountId);
  }

  @Get('week')
  @Roles('ADMIN', 'COLLECTOR')
  findWeek(@Query('date') date: string, @Query('accountId') accountId?: string) {
    return this.cash.findWeek(date, accountId);
  }

  @Get('accounts')
  @Roles('ADMIN', 'COLLECTOR')
  listAccounts() {
    return this.cash.listAccounts();
  }

  @Post('accounts')
  @Roles('ADMIN')
  createAccount(@Body() dto: CreateCashAccountDto, @CurrentUser('id') userId: string) {
    return this.cash.createAccount(dto, userId);
  }

  @Patch('accounts/:id')
  @Roles('ADMIN')
  updateAccount(
    @Param('id') id: string,
    @Body() dto: UpdateCashAccountDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.cash.updateAccount(id, dto, userId);
  }

  @Post('transfers')
  @Roles('ADMIN')
  createTransfer(@Body() dto: CreateCashTransferDto, @CurrentUser('id') userId: string) {
    return this.cash.createTransfer(dto, userId);
  }

  @Get('sessions')
  @Roles('ADMIN', 'COLLECTOR')
  getSessions(@Query('date') date: string) {
    return this.cash.getSessions(date);
  }

  @Post('sessions/open')
  @Roles('ADMIN', 'COLLECTOR')
  openSession(@Body() dto: OpenCashSessionDto, @CurrentUser() user: CashUser) {
    this.assertCanCloseCash(user);
    return this.cash.openSession(dto, user?.id ?? '');
  }

  @Post('sessions/:id/close')
  @Roles('ADMIN', 'COLLECTOR')
  closeSession(
    @Param('id') id: string,
    @Body() dto: CloseCashSessionDto,
    @CurrentUser() user: CashUser,
  ) {
    this.assertCanCloseCash(user);
    return this.cash.closeSession(id, dto, user?.id ?? '');
  }

  @Post('movements')
  @Roles('ADMIN', 'COLLECTOR')
  createManual(@Body() dto: CreateCashMovementDto, @CurrentUser('id') userId: string) {
    return this.cash.createManual(dto, userId);
  }

  @Delete('movements/:sourceType/:id')
  @Roles('ADMIN')
  deleteMovement(
    @Param('sourceType') sourceType: string,
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.cash.deleteMovement(id, sourceType, userId);
  }
}
