import { IsOptional, IsString, Matches } from 'class-validator';

export class UpdateCardPinVaultDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{4,8}$/)
  currentAccessPin?: string;

  @IsString()
  @Matches(/^\d{4,8}$/)
  newAccessPin: string;
}
