import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { InitializeSetupDto } from './dto/initialize-setup.dto';
import { SetupService } from './setup.service';

interface SetupUploadedFile {
  buffer: Buffer;
}

@Controller('setup')
export class SetupController {
  constructor(private readonly setup: SetupService) {}

  @Get('status')
  status() {
    return this.setup.getStatus();
  }

  @Post('initialize')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  initialize(@Body() dto: InitializeSetupDto) {
    return this.setup.initialize(dto);
  }

  @Post('restore')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 50 * 1024 * 1024 } }))
  restore(@UploadedFile() file: SetupUploadedFile | undefined) {
    if (!file) throw new BadRequestException('Archivo de respaldo requerido');
    return this.setup.restoreInitialBackup(file.buffer);
  }
}
