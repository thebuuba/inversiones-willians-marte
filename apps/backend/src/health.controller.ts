import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { prisma } from '@inversiones/database';

@SkipThrottle()
@Controller('health')
export class HealthController {
  @Get()
  async getHealth() {
    await prisma.$queryRaw`SELECT 1`;

    return {
      status: 'ok',
      service: 'backend',
      database: 'ok',
    };
  }
}
