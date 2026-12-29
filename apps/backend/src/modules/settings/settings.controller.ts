import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { SettingsService } from './settings.service';
import { fetchLiveBcrdMarketRates } from './bcrd-market-rates';
import { UpdateGeminiKeyDto } from './dto/update-gemini-key.dto';
import { UpdateCardPinVaultDto } from './dto/update-card-pin-vault.dto';

@Controller('settings')
@UseGuards(JwtAuthGuard)
export class SettingsController {
  constructor(private settings: SettingsService) {}

  @Get()
  get() {
    return this.settings.get();
  }

  @Patch()
  @UseGuards(PermissionsGuard)
  @RequirePermissions('settings.manage')
  update(@Body() dto: UpdateSettingsDto) {
    return this.settings.update(dto);
  }

  @Patch('card-pin-vault')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('settings.manage')
  updateCardPinVault(@Body() dto: UpdateCardPinVaultDto, @CurrentUser('id') userId: string) {
    return this.settings.updateCardPinVault(dto, userId);
  }

  @Patch('gemini-key')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('settings.manage')
  updateGeminiApiKey(@Body() dto: UpdateGeminiKeyDto, @CurrentUser('id') userId: string) {
    return this.settings.updateGeminiApiKey(dto.apiKey, userId);
  }

  @Get('market-rates')
  getMarketRates() {
    return fetchLiveBcrdMarketRates();
  }
}
