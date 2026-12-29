import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreatePayrollRunDto {
  @IsString() @MinLength(2) @MaxLength(120) title: string;
  @IsOptional() @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) periodMonth?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(31) cutDay?: number | null;
  @IsOptional() @IsString() @MinLength(1) portfolioId?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}
