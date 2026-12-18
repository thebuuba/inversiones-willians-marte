import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateClientCardDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  bank: string;

  @IsString()
  @MinLength(4)
  @MaxLength(4)
  @Matches(/^\d{4}$/)
  last4: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  storageLocation?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4,6}$/)
  pin?: string;

  @IsOptional()
  @IsBoolean()
  inCustody?: boolean;
}
