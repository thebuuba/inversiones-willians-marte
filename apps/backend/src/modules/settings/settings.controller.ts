import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { RolesGuard } from '../../common/guards';
import { CurrentUser, Roles } from '../../common/decorators';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { SettingsService } from './settings.service';
import { fetchLiveBcrdMarketRates } from './bcrd-market-rates';
import { UpdateCardPinVaultDto } from './dto/update-card-pin-vault.dto';

@Controller('settings')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SettingsController {
  constructor(private settings: SettingsService) {}

  @Get()
  @Roles('ADMIN', 'COLLECTOR')
  get() {
    return this.settings.get();
  }

  @Patch()
  @Roles('ADMIN')
  update(@Body() dto: UpdateSettingsDto) {
    return this.settings.update(dto);
  }

  @Patch('card-pin-vault')
  @Roles('ADMIN')
  updateCardPinVault(@Body() dto: UpdateCardPinVaultDto, @CurrentUser('id') userId: string) {
    return this.settings.updateCardPinVault(dto, userId);
  }

  @Get('market-rates')
  @Roles('ADMIN', 'COLLECTOR')
  getMarketRates() {
    return fetchLiveBcrdMarketRates();
  }
}
