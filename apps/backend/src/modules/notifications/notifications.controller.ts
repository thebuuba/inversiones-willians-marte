import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { MarkNotificationsReadDto } from './dto/mark-notifications-read.dto';
import { NotificationsService } from './notifications.service';
import type { ScopeUser } from '../../common/portfolio-scope';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  findAll(@CurrentUser() user: ScopeUser) {
    return this.notifications.findAll(user);
  }

  @Post('read')
  markRead(@CurrentUser('id') userId: string, @Body() dto: MarkNotificationsReadDto) {
    return this.notifications.markRead(userId, dto.keys);
  }
}
