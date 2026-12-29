import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { TaskStatusEnum } from '@inversiones/shared';
import type { TaskStatus } from '@inversiones/shared';
import { TasksService } from './tasks.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';

@Controller('tasks')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class TasksController {
  constructor(private tasks: TasksService) {}

  @Post()
  @RequirePermissions('collections.manage')
  create(@Body() dto: CreateTaskDto, @CurrentUser('id') userId: string) {
    return this.tasks.create(dto, userId);
  }

  @Get('count')
  @RequirePermissions('collections.view')
  count(@CurrentUser('id') userId: string, @Query('status') status?: string) {
    const validStatuses = Object.values(TaskStatusEnum) as TaskStatus[];
    if (status && validStatuses.includes(status as TaskStatus)) {
      return this.tasks.count(userId, status as TaskStatus);
    }
    return this.tasks.count(userId);
  }

  @Get()
  @RequirePermissions('collections.view')
  findAll(
    @CurrentUser('id') userId: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ) {
    return this.tasks.findAll(userId, Number(take ?? 100), Number(skip ?? 0));
  }

  @Get(':id')
  @RequirePermissions('collections.view')
  findOne(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.tasks.findOne(id, userId);
  }

  @Patch(':id')
  @RequirePermissions('collections.manage')
  update(@Param('id') id: string, @Body() dto: UpdateTaskDto, @CurrentUser('id') userId: string) {
    return this.tasks.update(id, dto, userId);
  }

  @Delete(':id')
  @RequirePermissions('collections.deleteTasks')
  remove(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.tasks.remove(id, userId);
  }
}
