import { IsString, MaxLength, MinLength } from 'class-validator';

export class VoidPaymentDto {
  @IsString()
  @MinLength(3)
  @MaxLength(240)
  reason: string;
}
