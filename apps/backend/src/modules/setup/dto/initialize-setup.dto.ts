import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class InitializeSetupDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  adminName: string;

  @IsString()
  @MinLength(3)
  @MaxLength(60)
  @Matches(/^[a-zA-Z0-9._-]+$/, {
    message: 'El nombre de usuario solo puede contener letras, números, punto, guion y guion bajo',
  })
  adminUsername: string;

  @IsString()
  @MinLength(10)
  @MaxLength(200)
  adminPassword: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  companyName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  companyPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  companyAddress?: string;

  @IsOptional()
  @IsBoolean()
  seedDefaultProducts?: boolean;
}
