import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';

export class WithdrawCapitalDto {
  @IsNumber({ allowInfinity: false, allowNaN: false, maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  @IsDateString({ strict: true })
  movementDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
