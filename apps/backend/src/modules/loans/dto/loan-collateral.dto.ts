import { IsIn, IsNumber, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';

export const LOAN_COLLATERAL_TYPES = [
  'VEHICLE',
  'PROPERTY',
  'APPLIANCE',
  'JEWELRY',
  'SALARY',
  'OTHER',
] as const;

export type LoanCollateralType = (typeof LOAN_COLLATERAL_TYPES)[number];

export class CreateLoanCollateralDto {
  @IsIn(LOAN_COLLATERAL_TYPES)
  type: LoanCollateralType;

  @IsString()
  @MinLength(2)
  @MaxLength(240)
  description: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  identifier?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  estimatedValue?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
