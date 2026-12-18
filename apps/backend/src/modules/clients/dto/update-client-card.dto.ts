import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class UpdateClientCardDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  bank?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  label?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  storageLocation?: string | null;

  @IsOptional()
  @IsBoolean()
  inCustody?: boolean;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString()
  @Matches(/^\d{4,6}$/)
  pin?: string | null;
}
