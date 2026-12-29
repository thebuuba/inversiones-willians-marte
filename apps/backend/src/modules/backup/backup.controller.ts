import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  NotFoundException,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { BackupService } from './backup.service';

interface BackupUploadedFile {
  buffer: Buffer;
}

@Controller('backup')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('backup.manage')
export class BackupController {
  constructor(private readonly backup: BackupService) {}

  @Get('export')
  async export(@Res() res: Response, @Query('includeFiles') includeFiles?: string) {
    const archive = await this.backup.exportArchive({
      includeFiles: includeFiles !== 'false' && includeFiles !== '0',
    });
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${archive.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(archive.buffer);
  }

  @Get('file')
  async file(@Res() res: Response, @Query('key') key?: string) {
    if (!key || typeof key !== 'string' || key.trim().length === 0 || key.length > 500) {
      throw new BadRequestException('Clave de archivo requerida');
    }
    const contents = await this.backup.readFileByKey(key);
    if (!contents) throw new NotFoundException('Archivo no encontrado');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.send(contents);
  }

  @Post('restore')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 50 * 1024 * 1024 } }))
  restore(@UploadedFile() file: BackupUploadedFile | undefined) {
    if (!file) throw new BadRequestException('Archivo de respaldo requerido');
    return this.backup.restoreArchive(file.buffer);
  }
}
