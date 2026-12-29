import { IsEnum, IsOptional, IsString, Matches, MinLength } from 'class-validator';

import { UserRoleEnum, type UserRole } from '@inversiones/shared';

export class RegisterDto {
  @IsOptional()
  @IsEnum(UserRoleEnum)
  role?: UserRole;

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
}
