import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  ValidateNested,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Type } from 'class-transformer';
import { LoanStatusEnum, PaymentFrequencyEnum } from '@inversiones/shared';
import type { LoanStatus, PaymentFrequency } from '@inversiones/shared';

export class UpdateLoanScheduleItemDto {
  @IsString()
  @IsNotEmpty()
  id: string;

  @IsDateString()
  dueDate: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  principalPart: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  interestPart: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount?: number;
}

export class UpdateLoanDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(360)
  @ValidateNested({ each: true })
  @Type(() => UpdateLoanScheduleItemDto)
  scheduleUpdates?: UpdateLoanScheduleItemDto[];

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsEnum(LoanStatusEnum)
  status?: LoanStatus;

  @IsOptional()
  @IsString()
  portfolioId?: string | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  interestRate?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  principal?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(360)
  term?: number;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  customPayment?: number | null;

  @IsOptional()
  @IsEnum(PaymentFrequencyEnum)
  paymentFrequency?: PaymentFrequency;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  firstPaymentDate?: string;

  @IsOptional()
  @IsBoolean()
  lateFeeEnabled?: boolean;

  @IsOptional()
  @IsIn(['PER_INSTALLMENT', 'DAILY'])
  lateFeeMode?: 'PER_INSTALLMENT' | 'DAILY';

  @IsOptional()
  @IsIn(['PERCENTAGE', 'AMOUNT'])
  lateFeeCalculation?: 'PERCENTAGE' | 'AMOUNT';

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  lateFeeValue?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  lateFeeGraceDays?: number;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(160)
  guarantorName?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(160)
  guarantorIdentification?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(160)
  guarantorPhone?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(160)
  guarantorRelation?: string | null;

  @IsOptional()
  @IsBoolean()
  skipNonWorkingDays?: boolean;
}
