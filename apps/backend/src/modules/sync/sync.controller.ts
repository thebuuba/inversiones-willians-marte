import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Query,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtService } from '@nestjs/jwt';
import { hasPgPool, prisma } from '@inversiones/database';
import type { Request, Response } from 'express';
import { Roles } from '../../common/decorators';
import { RolesGuard } from '../../common/guards';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { DesktopSyncService } from './desktop-sync.service';
import { LinkCloudDto } from './dto/link-cloud.dto';

function matchesEtag(header: string | string[] | undefined, etag: string): boolean {
  const normalize = (tag: string) => tag.trim().replace(/^W\//, '').trim();
  return (Array.isArray(header) ? header : [header ?? ''])
    .flatMap((value) => value.split(','))
    .some((tag) => tag.trim() === '*' || normalize(tag) === normalize(etag));
}

@Controller('sync')
export class SyncController {
  constructor(
    private readonly desktopSync: DesktopSyncService,
    private readonly jwt: JwtService,
  ) {}

  @Get('head')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { ttl: 60_000, limit: 1_800 } })
  @UseGuards(JwtAuthGuard)
  async getHead(@Req() request: Request, @Res() response: Response) {
    const { head, etag } = await this.desktopSync.getHeadWithEtag();
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('ETag', etag);
    if (matchesEtag(request.headers['if-none-match'], etag)) {
      response.status(304).end();
      return;
    }
    response.status(200).json({ success: true, data: head });
  }

  @Get('status')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { ttl: 60_000, limit: 1_800 } })
  @UseGuards(JwtAuthGuard)
  getStatus(@Query('active') active?: string) {
    if (active === '1' || active === 'true') this.desktopSync.markClientActive();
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
    this.desktopSync.markClientActive();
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
      const user =
        typeof hasPgPool === 'function' && hasPgPool()
          ? (
              await prisma.$queryRaw<Array<{ role: string; active: boolean }>>`
                SELECT role::text AS role, active
                FROM users
                WHERE id = ${payload.sub}
                LIMIT 1
              `
            )[0]
          : await prisma.user.findUnique({
              where: { id: payload.sub },
              select: { role: true, active: true },
            });
      return Boolean(user?.active && user.role === 'ADMIN');
    } catch {
      return false;
    }
  }
}
