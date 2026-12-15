import { IsDateString, IsIn, IsNumber, IsString, Min, ValidateIf } from 'class-validator';

export class UpdateInvestmentDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  term?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  notes?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['ACTIVE', 'CLOSED'])
  status?: 'ACTIVE' | 'CLOSED';

  @ValidateIf((_, value) => value !== undefined)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  capital?: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  rate?: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsDateString({ strict: true })
  startDate?: string;
}
