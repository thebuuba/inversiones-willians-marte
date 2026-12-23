import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsString,
  IsNumber,
  IsOptional,
  Min,
} from 'class-validator';
import type { PaymentApplicationMode } from '@inversiones/shared';

export class CreatePaymentDto {
  @IsString()
  loanId: string;

  @IsInt()
  clientId: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount: number;

  @IsDateString()
  paymentDate: string;

  @IsOptional()
  @IsString()
  paymentMethod?: string;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsIn(['AUTOMATIC', 'INSTALLMENT', 'REDUCE_INSTALLMENT', 'PAYOFF', 'INTEREST_ONLY_SHIFT'])
  applicationMode?: PaymentApplicationMode;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  lateFeeOverride?: number | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  interestAmount?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  principalAmount?: number;

  @IsOptional()
  @IsBoolean()
  affectsBalance?: boolean;
}
