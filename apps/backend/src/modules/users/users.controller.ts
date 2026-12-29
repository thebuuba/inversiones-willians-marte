import { Controller, Post, Get, Put, Patch, Param, UseGuards, Body } from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserPortfoliosDto } from './dto/update-user-portfolios.dto';
import { UpdateRoleTemplateDto } from './dto/update-role-template.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators';

type Actor = { id: string; role: string };

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private users: UsersService) {}

  @Get('directory')
  directory() {
    return this.users.directory();
  }

  @Get('role-templates')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('users.manage')
  roleTemplates() {
    return this.users.getRoleTemplates();
  }

  @Put('role-templates/:role')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('users.manage')
  updateRoleTemplate(
    @Param('role') role: string,
    @Body() dto: UpdateRoleTemplateDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.users.updateRoleTemplate(role, dto, actor);
  }

  @Post()
  @UseGuards(PermissionsGuard)
  @RequirePermissions('users.manage')
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: Actor) {
    return this.users.create(dto, actor);
  }

  @Get()
  @UseGuards(PermissionsGuard)
  @RequirePermissions('users.manage')
  findAll() {
    return this.users.findAll();
  }

  @Get(':id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('users.manage')
  findOne(@Param('id') id: string) {
    return this.users.findOne(id);
  }

  @Patch(':id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('users.manage')
  update(@Param('id') id: string, @Body() dto: UpdateUserDto, @CurrentUser() actor: Actor) {
    return this.users.update(id, dto, actor);
  }

  @Post(':id/toggle-active')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('users.manage')
  toggleActive(@Param('id') id: string, @CurrentUser() actor: Actor) {
    return this.users.toggleActive(id, actor);
  }

  @Get(':id/portfolio-assignments')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('users.manage')
  getPortfolioAssignments(@Param('id') id: string) {
    return this.users.getPortfolioAssignments(id);
  }

  @Put(':id/portfolio-assignments')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('users.manage')
  updatePortfolioAssignments(
    @Param('id') id: string,
    @Body() dto: UpdateUserPortfoliosDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.users.updatePortfolioAssignments(id, dto.portfolioIds, userId);
  }
}
