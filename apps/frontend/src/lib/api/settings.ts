import { api } from '../api';
import type { ApiResponse } from '@inversiones/shared';

export interface DrMarketRates {
  source: 'bcrd-live' | 'fallback';
  sourceLabel: string;
  fetchedAt: string;
  tpmAnnual: number;
  activeBankRateAnnual: number;
  passiveBankRateAnnual: number;
  interbankRateAnnual: number;
  inflationAnnual: number;
  usdBuy: number;
  usdSell: number;
  tpmPeriod: string | null;
  bankRatesPeriod: string | null;
  exchangeRateDate: string | null;
}

export async function getDrMarketRates(): Promise<DrMarketRates> {
  const { data } = await api.get<ApiResponse<DrMarketRates>>('/settings/market-rates');
  return data.data as DrMarketRates;
}

export interface SystemSettings {
  graceDays: number;
  earlyPayoffMinInterestDays?: number;
  companyName: string;
  companyTaxId: string | null;
  companyEmail: string | null;
  companyPhone: string | null;
  companyAddress: string | null;
  hasCardPinVaultCode?: boolean;
}

export type UpdateSettingsInput = Partial<
  Pick<
    SystemSettings,
    | 'graceDays'
    | 'earlyPayoffMinInterestDays'
    | 'companyName'
    | 'companyTaxId'
    | 'companyEmail'
    | 'companyPhone'
    | 'companyAddress'
  >
>;

export async function getSettings() {
  const { data } = await api.get<ApiResponse<SystemSettings>>('/settings');
  return data.data as SystemSettings;
}

export async function updateSettings(input: UpdateSettingsInput | number) {
  const body = typeof input === 'number' ? { graceDays: input } : input;
  const { data } = await api.patch<ApiResponse<SystemSettings>>('/settings', body);
  return data.data as SystemSettings;
}

export async function updateCardPinVault(input: {
  currentAccessPin?: string;
  newAccessPin: string;
}): Promise<{ hasCardPinVaultCode: boolean }> {
  const { data } = await api.patch<ApiResponse<{ hasCardPinVaultCode: boolean }>>(
    '/settings/card-pin-vault',
    input,
  );
  return data.data as { hasCardPinVaultCode: boolean };
}
