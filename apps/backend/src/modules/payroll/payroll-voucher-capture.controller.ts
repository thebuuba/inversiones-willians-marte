import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { ConfirmPayrollVoucherDraftDto } from '@inversiones/shared';
import { CurrentUser } from '../../common/decorators';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { resolvePortfolioScope, type ScopeUser } from '../../common/portfolio-scope';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import {
  assertAllowedUploadedFile,
  type MemoryUploadedFile,
} from '../documents/document-upload-validation';
import { PayrollVoucherScannerService } from './payroll-voucher-scanner.service';

@Controller('payroll/voucher-capture-sessions')
export class PayrollVoucherCaptureController {
  constructor(private readonly scanner: PayrollVoucherScannerService) {}

  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('payroll.operate')
  async create(@Body() body: { runId: string }, @CurrentUser() user: ScopeUser) {
    return this.scanner.create(body?.runId, user.id, await resolvePortfolioScope(user));
  }

  @Get(':token/status')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('payroll.operate')
  status(@Param('token') token: string, @CurrentUser('id') userId: string) {
    return this.scanner.getStatus(token, userId);
  }

  @Post(':token/close')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('payroll.operate')
  close(@Param('token') token: string, @CurrentUser('id') userId: string) {
    return this.scanner.close(token, userId);
  }

  @Get(':token')
  findPublic(@Param('token') token: string) {
    return this.scanner.findPublic(token);
  }

  @Post(':token/scan')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 8 * 1024 * 1024, files: 1 },
      fileFilter: (_req, file, cb) => {
        if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) cb(null, true);
        else cb(new BadRequestException('Solo se permiten fotografías JPG, PNG o WebP.'), false);
      },
    }),
  )
  scan(@Param('token') token: string, @UploadedFile() file: MemoryUploadedFile) {
    if (!file) throw new BadRequestException('File is required');
    assertAllowedUploadedFile(file);
    return this.scanner.scan(token, file);
  }

  @Post(':token/confirm')
  confirm(@Param('token') token: string, @Body() dto: ConfirmPayrollVoucherDraftDto) {
    return this.scanner.confirm(token, dto);
  }
}
