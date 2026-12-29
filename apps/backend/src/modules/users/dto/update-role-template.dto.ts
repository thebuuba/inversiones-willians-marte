import { IsIn, IsObject, IsOptional } from 'class-validator';

export class UpdateRoleTemplateDto {
  @IsObject()
  permissions: Record<string, boolean>;

  @IsOptional()
  @IsIn(['future_and_unmodified', 'reset_all_role_users'])
  applyMode?: 'future_and_unmodified' | 'reset_all_role_users';
}
