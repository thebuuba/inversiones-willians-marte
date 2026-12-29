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
import { PortfoliosService } from './portfolios.service';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';
import { UpdatePortfolioDto } from './dto/update-portfolio.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { normalizePagination } from '../../common/pagination';
import { resolvePortfolioScope, type ScopeUser } from '../../common/portfolio-scope';

@Controller('portfolios')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PortfoliosController {
  constructor(private portfolios: PortfoliosService) {}

  @Post()
  @RequirePermissions('portfolios.manage')
  create(@Body() dto: CreatePortfolioDto, @CurrentUser('id') userId: string) {
    return this.portfolios.create(dto, userId);
  }

  @Get()
  @RequirePermissions('portfolios.view')
  async findAll(
    @CurrentUser() user: ScopeUser,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
    @Query('lite') lite?: string,
  ) {
    const scope = await resolvePortfolioScope(user);
    const pagination = normalizePagination(Number(take ?? 100), Number(skip ?? 0), 100);
    return this.portfolios.findAll(
      scope,
      pagination.take,
      pagination.skip,
      lite === 'true' || lite === '1',
    );
  }

  @Get(':id')
  @RequirePermissions('portfolios.view')
  async findOne(@CurrentUser() user: ScopeUser, @Param('id') id: string) {
    const scope = await resolvePortfolioScope(user);
    return this.portfolios.findOne(scope, id);
  }

  @Patch(':id')
  @RequirePermissions('portfolios.manage')
  async update(
    @CurrentUser() user: ScopeUser,
    @Param('id') id: string,
    @Body() dto: UpdatePortfolioDto,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.portfolios.update(scope, id, dto, user.id);
  }

  @Delete(':id')
  @RequirePermissions('portfolios.delete')
  async remove(@Param('id') id: string, @CurrentUser() user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return this.portfolios.remove(scope, id, user.id);
  }
}
