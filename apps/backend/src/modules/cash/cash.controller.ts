import { RequirePermissions } from '../../common/decorators/permissions.decorator';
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
import { UpdateCashMovementDto } from './dto/update-cash-movement.dto';
import { CreateCashAccountDto, UpdateCashAccountDto } from './dto/cash-account.dto';
import { CreateCashTransferDto } from './dto/create-cash-transfer.dto';
import { CloseCashSessionDto, OpenCashSessionDto } from './dto/cash-session.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CurrentUser } from '../../common/decorators';

type CashUser = {
  id?: string;
  role?: string;
  permissions?: unknown;
};

@Controller('cash')
@UseGuards(JwtAuthGuard, PermissionsGuard)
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
  @RequirePermissions('cash.view')
  findDay(@Query('date') date: string, @Query('accountId') accountId?: string) {
    return this.cash.findDay(date, accountId);
  }

  @Get('week')
  @RequirePermissions('cash.view')
  findWeek(@Query('date') date: string, @Query('accountId') accountId?: string) {
    return this.cash.findWeek(date, accountId);
  }

  @Get('accounts')
  @RequirePermissions('cash.view')
  listAccounts() {
    return this.cash.listAccounts();
  }

  @Post('accounts')
  @RequirePermissions('cash.manageAccounts')
  createAccount(@Body() dto: CreateCashAccountDto, @CurrentUser('id') userId: string) {
    return this.cash.createAccount(dto, userId);
  }

  @Patch('accounts/:id')
  @RequirePermissions('cash.manageAccounts')
  updateAccount(
    @Param('id') id: string,
    @Body() dto: UpdateCashAccountDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.cash.updateAccount(id, dto, userId);
  }

  @Post('transfers')
  @RequirePermissions('cash.manageAccounts')
  createTransfer(@Body() dto: CreateCashTransferDto, @CurrentUser('id') userId: string) {
    return this.cash.createTransfer(dto, userId);
  }

  @Get('sessions')
  @RequirePermissions('cash.view')
  getSessions(@Query('date') date: string) {
    return this.cash.getSessions(date);
  }

  @Post('sessions/open')
  @RequirePermissions('cash.closeSession')
  openSession(@Body() dto: OpenCashSessionDto, @CurrentUser() user: CashUser) {
    this.assertCanCloseCash(user);
    return this.cash.openSession(dto, user?.id ?? '');
  }

  @Post('sessions/:id/close')
  @RequirePermissions('cash.closeSession')
  closeSession(
    @Param('id') id: string,
    @Body() dto: CloseCashSessionDto,
    @CurrentUser() user: CashUser,
  ) {
    this.assertCanCloseCash(user);
    return this.cash.closeSession(id, dto, user?.id ?? '');
  }

  @Post('movements')
  @RequirePermissions('cash.createMovement')
  createManual(@Body() dto: CreateCashMovementDto, @CurrentUser('id') userId: string) {
    return this.cash.createManual(dto, userId);
  }

  @Patch('movements/:sourceType/:id')
  @RequirePermissions('cash.createMovement')
  updateMovement(
    @Param('sourceType') sourceType: string,
    @Param('id') id: string,
    @Body() dto: UpdateCashMovementDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.cash.updateMovement(id, sourceType, dto, userId);
  }

  @Delete('movements/:sourceType/:id')
  @RequirePermissions('cash.deleteMovement')
  deleteMovement(
    @Param('sourceType') sourceType: string,
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.cash.deleteMovement(id, sourceType, userId);
  }
}
