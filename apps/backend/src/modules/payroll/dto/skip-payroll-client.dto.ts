import { IsDateString, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class SkipPayrollClientDto {
  @IsInt() @Min(1) clientId: number;
  @IsOptional() @IsString() @MaxLength(160) reason?: string;
  @IsOptional() @IsDateString() date?: string;
}
