import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { InvestorsService } from './investors.service';
import { CreateInvestorDto } from './dto/create-investor.dto';
import { UpdateInvestorDto } from './dto/update-investor.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { normalizePagination } from '../../common/pagination';

@Controller('investors')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class InvestorsController {
  constructor(private investors: InvestorsService) {}

  @Post()
  @RequirePermissions('investors.manage')
  create(@Body() dto: CreateInvestorDto, @CurrentUser('id') userId: string) {
    return this.investors.create(dto, userId);
  }

  @Get()
  @RequirePermissions('investors.view')
  findAll(@Query('take') take?: string, @Query('skip') skip?: string) {
    const pagination = normalizePagination(Number(take ?? 500), Number(skip ?? 0), 500);
    return this.investors.findAll(pagination.take, pagination.skip);
  }

  @Get(':id')
  @RequirePermissions('investors.view')
  findOne(@Param('id') id: string) {
    return this.investors.findOne(id);
  }

  @Patch(':id')
  @RequirePermissions('investors.manage')
  update(@Param('id') id: string, @Body() dto: UpdateInvestorDto) {
    return this.investors.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('investors.delete')
  remove(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.investors.remove(id, userId);
  }
}
