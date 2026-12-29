import { IsInt, IsOptional, IsString, Matches, Max, Min, MinLength } from 'class-validator';

export class EnsurePayrollMonthDto {
  @IsString() @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) periodMonth: string;
  @IsOptional() @IsInt() @Min(1) @Max(31) cutDay?: number | null;
  @IsOptional() @IsString() @MinLength(1) portfolioId?: string | null;
}
