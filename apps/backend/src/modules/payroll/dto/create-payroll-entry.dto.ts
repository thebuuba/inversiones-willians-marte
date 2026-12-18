import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import type { PaymentApplicationMode } from '@inversiones/shared';

export class PayrollLoanAllocationDto {
  @IsString() @MinLength(1) loanId: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999999999999.99) amount: number;
  @IsOptional()
  @IsIn(['AUTOMATIC', 'INSTALLMENT', 'REDUCE_INSTALLMENT', 'PAYOFF', 'INTEREST_ONLY_SHIFT'])
  applicationMode?: PaymentApplicationMode;
}

export class CreatePayrollEntryDto {
  @IsInt() @Min(1) clientId: number;
  @IsOptional() @IsString() @MinLength(1) cardId?: string | null;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999999999999.99) withdrawnAmount: number;
  @IsDateString() withdrawnDate: string;
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PayrollLoanAllocationDto)
  loans: PayrollLoanAllocationDto[];
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}
