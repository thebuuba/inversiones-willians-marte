import {
  IsArray,
  IsEmail,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateSettingsDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  graceDays?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  earlyPayoffMinInterestDays?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  companyName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  companyTaxId?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  companyEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  companyPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  companyAddress?: string;

  @IsOptional()
  @IsObject()
  whatsappTemplates?: Record<string, string>;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  holidays?: string[];
}
