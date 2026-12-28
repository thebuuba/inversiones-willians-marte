import { IsOptional, IsString, MaxLength } from 'class-validator';

export class VoidPaymentDto {
  @IsOptional()
  @IsString()
  @MaxLength(240)
  reason?: string;
}
