import {
  IsArray,
  ArrayMaxSize,
  IsNotEmpty,
  IsEnum,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { UserRoleEnum } from '@inversiones/shared';
import type { UserRole } from '@inversiones/shared';

export class CreateUserDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  portfolioIds?: string[];

  @IsString()
  @MinLength(2)
  name: string;

  @IsString()
  @MinLength(3)
  @Matches(/^[a-zA-Z0-9._-]+$/, {
    message: 'El nombre de usuario solo puede contener letras, números, punto, guion y guion bajo',
  })
  username: string;

  @IsString()
  @MinLength(10)
  password: string;

  @IsEnum(UserRoleEnum)
  role: UserRole;

  @IsOptional()
  @IsObject()
  permissions?: Record<string, boolean>;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  commissionRate?: number | null;
}
