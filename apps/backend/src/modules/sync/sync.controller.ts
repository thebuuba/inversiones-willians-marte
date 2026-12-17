import { Body, Controller, Get, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { prisma } from '@inversiones/database';
import type { Request } from 'express';
import { Roles } from '../../common/decorators';
import { RolesGuard } from '../../common/guards';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { DesktopSyncService } from './desktop-sync.service';
import { LinkCloudDto } from './dto/link-cloud.dto';

@Controller('sync')
export class SyncController {
  constructor(
    private readonly desktopSync: DesktopSyncService,
    private readonly jwt: JwtService,
  ) {}

  @Get('head')
  @UseGuards(JwtAuthGuard)
  getHead() {
    return this.desktopSync.getHead();
  }

  @Get('status')
  @UseGuards(JwtAuthGuard)
  getStatus() {
    return this.desktopSync.getStatus();
  }

  @Get('outbox')
  @UseGuards(JwtAuthGuard)
  getOutbox() {
    return this.desktopSync.getOutbox();
  }

  @Post('now')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  syncNow() {
    return this.desktopSync.syncNow();
  }

  @Post('link')
  @HttpCode(200)
  async link(@Body() dto: LinkCloudDto, @Req() request: Request) {
    return this.desktopSync.linkCloud(dto, await this.isAdmin(request));
  }

  @Post('unlink')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  unlink() {
    return this.desktopSync.unlinkCloud();
  }

  @Post('outbox/:id/retry')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  retry(@Param('id') id: string) {
    return this.desktopSync.retryOutboxItem(id);
  }

  @Post('outbox/:id/discard')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  discard(@Param('id') id: string) {
    return this.desktopSync.discardOutboxItem(id);
  }

  private async isAdmin(request: Request): Promise<boolean> {
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) return false;
    try {
      const payload = await this.jwt.verifyAsync<{ sub?: string; role?: string }>(
        authorization.slice(7),
      );
      if (typeof payload.sub !== 'string') return payload.role === 'ADMIN';
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { role: true, active: true },
      });
      return Boolean(user?.active && user.role === 'ADMIN');
    } catch {
      return false;
    }
  }
}
