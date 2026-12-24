import { OFFICE_PAYMENT_METHODS, type OfficePaymentMethod } from '@inversiones/shared';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';

export class UpdatePortfolioDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsIn(OFFICE_PAYMENT_METHODS)
  defaultPaymentMethod?: OfficePaymentMethod;
}
