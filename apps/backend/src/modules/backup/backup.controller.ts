import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Roles } from '../../common/decorators';
import { RolesGuard } from '../../common/guards';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { BackupService } from './backup.service';

interface BackupUploadedFile {
  buffer: Buffer;
}

@Controller('backup')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class BackupController {
  constructor(private readonly backup: BackupService) {}

  @Get('export')
  async export(@Res() res: Response) {
    const archive = await this.backup.exportArchive();
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${archive.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(archive.buffer);
  }

  @Post('restore')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 50 * 1024 * 1024 } }))
  restore(@UploadedFile() file: BackupUploadedFile | undefined) {
    if (!file) throw new BadRequestException('Archivo de respaldo requerido');
    return this.backup.restoreArchive(file.buffer);
  }
}
