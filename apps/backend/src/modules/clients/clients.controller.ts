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
  ParseIntPipe,
} from '@nestjs/common';
import { ClientsService, type ClientListFilter } from './clients.service';
import { ClientIntelligenceService } from './client-intelligence.service';
import { Throttle } from '@nestjs/throttler';
import { UpdateClientCardDto } from './dto/update-client-card.dto';
import { RevealClientCardPinDto } from './dto/reveal-client-card-pin.dto';
import { CreateClientDto } from './dto/create-client.dto';
import { CreateClientCardDto } from './dto/create-client-card.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { ImportClientsDto } from './dto/import-clients.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser, Roles } from '../../common/decorators';
import { RolesGuard } from '../../common/guards';
import { resolvePortfolioScope, type ScopeUser } from '../../common/portfolio-scope';

@Controller('clients')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ClientsController {
  constructor(
    private clients: ClientsService,
    private intelligence: ClientIntelligenceService,
  ) {}

  @Post()
  @Roles('ADMIN', 'COLLECTOR')
  create(@Body() dto: CreateClientDto, @CurrentUser('id') userId: string) {
    return this.clients.create(dto, userId);
  }

  @Post('import')
  @Roles('ADMIN', 'COLLECTOR')
  importClients(@Body() dto: ImportClientsDto, @CurrentUser('id') userId: string) {
    return this.clients.importClients(dto.clients, userId);
  }

  @Get()
  @Roles('ADMIN', 'COLLECTOR')
  async findAll(
    @CurrentUser() user: ScopeUser,
    @Query('search') search?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
    @Query('filter') filter?: string,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.clients.findAll(
      scope,
      search,
      take ? parseInt(take, 10) : 50,
      skip ? parseInt(skip, 10) : 0,
      (['CURRENT', 'UPCOMING', 'OVERDUE', 'NO_LOANS', 'NEW'].includes(filter ?? '')
        ? filter
        : 'ALL') as ClientListFilter,
    );
  }

  @Get('basic/:id')
  @Roles('ADMIN', 'COLLECTOR')
  async findBasic(@CurrentUser() user: ScopeUser, @Param('id', ParseIntPipe) id: number) {
    const scope = await resolvePortfolioScope(user);
    return this.clients.findBasic(scope, id);
  }

  @Get(':id/intelligence')
  @Roles('ADMIN', 'COLLECTOR')
  async getIntelligence(@CurrentUser() user: ScopeUser, @Param('id', ParseIntPipe) id: number) {
    return this.intelligence.getClientIntelligence(await resolvePortfolioScope(user), id);
  }

  @Get(':id')
  @Roles('ADMIN', 'COLLECTOR')
  async findOne(@CurrentUser() user: ScopeUser, @Param('id', ParseIntPipe) id: number) {
    const scope = await resolvePortfolioScope(user);
    return this.clients.findOne(scope, id);
  }

  @Post(':id/cards')
  @Roles('ADMIN', 'COLLECTOR')
  async addCard(
    @CurrentUser() user: ScopeUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateClientCardDto,
  ) {
    return this.clients.addCard(await resolvePortfolioScope(user), id, dto, user.id);
  }

  @Patch(':id/cards/:cardId')
  @Roles('ADMIN', 'COLLECTOR')
  async updateCard(
    @CurrentUser() user: ScopeUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('cardId') cardId: string,
    @Body() dto: UpdateClientCardDto,
  ) {
    return this.clients.updateCard(await resolvePortfolioScope(user), id, cardId, dto, user.id);
  }

  @Post(':id/cards/:cardId/reveal-pin')
  @Roles('ADMIN', 'COLLECTOR')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async revealCardPin(
    @CurrentUser() user: ScopeUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('cardId') cardId: string,
    @Body() dto: RevealClientCardPinDto,
  ) {
    return this.clients.revealCardPin(await resolvePortfolioScope(user), id, cardId, dto, user.id);
  }

  @Delete(':id/cards/:cardId')
  @Roles('ADMIN', 'COLLECTOR')
  async removeCard(
    @CurrentUser() user: ScopeUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('cardId') cardId: string,
  ) {
    return this.clients.removeCard(await resolvePortfolioScope(user), id, cardId, user.id);
  }

  @Patch(':id')
  @Roles('ADMIN', 'COLLECTOR')
  async update(
    @CurrentUser() user: ScopeUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateClientDto,
  ) {
    const scope = await resolvePortfolioScope(user);
    return this.clients.update(scope, id, dto, user.id);
  }

  @Delete(':id')
  @Roles('ADMIN')
  async remove(@CurrentUser() user: ScopeUser, @Param('id', ParseIntPipe) id: number) {
    const scope = await resolvePortfolioScope(user);
    return this.clients.remove(scope, id, user.id);
  }
}
