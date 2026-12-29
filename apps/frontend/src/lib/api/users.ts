import { api } from '../api';
import type {
  ApiResponse,
  EditableUserRole,
  GranularPermissions,
  PermissionKey,
  UserPermissions,
  UserRole,
} from '@inversiones/shared';

export type RolePermissionTemplateMap = Record<EditableUserRole, GranularPermissions>;

export type ApplyRoleTemplateMode = 'future_and_unmodified' | 'reset_all_role_users';

export interface UserItem {
  id: string;
  name: string;
  username: string;
  email: string;
  role: UserRole;
  active: boolean;
  permissions?: UserPermissions | null;
  rawPermissions?: Partial<Record<PermissionKey, boolean>> | null;
  portfolioIds?: string[];
  isCustomized?: boolean;
  activePermissionsCount?: number;
  totalPermissionsCount?: number;
  commissionRate?: number | null;
  createdAt: string;
}

export interface UserDirectoryItem {
  id: string;
  name: string;
  role: UserRole;
  active: boolean;
}

export interface CreateUserInput {
  name: string;
  username: string;
  password: string;
  role: UserRole;
  permissions?: Partial<GranularPermissions> | null;
  commissionRate?: number | null;
  portfolioIds?: string[];
}

export interface UpdateUserInput {
  name?: string;
  role?: UserRole;
  permissions?: Partial<GranularPermissions> | null;
  commissionRate?: number | null;
  password?: string;
  resetPermissionsToRole?: boolean;
}

export interface RoleTemplatesResponse {
  templates: Record<EditableUserRole, GranularPermissions>;
  defaults: Record<UserRole, GranularPermissions>;
}

export interface UpdateRoleTemplateInput {
  permissions: Record<string, boolean>;
  applyMode?: ApplyRoleTemplateMode;
}

export interface UpdateRoleTemplateResponse {
  role?: EditableUserRole;
  permissions?: GranularPermissions;
  templates?: Record<EditableUserRole, GranularPermissions>;
  defaults?: Record<UserRole, GranularPermissions>;
}

export async function getUsers(): Promise<UserItem[]> {
  const { data } = await api.get<ApiResponse<UserItem[]>>('/users');
  return data.data ?? [];
}

export async function getUserDirectory(): Promise<UserDirectoryItem[]> {
  const { data } = await api.get<ApiResponse<UserDirectoryItem[]>>('/users/directory');
  return data.data ?? [];
}

export async function createUser(dto: CreateUserInput): Promise<UserItem> {
  const { data } = await api.post<ApiResponse<UserItem>>('/users', dto);
  return data.data as UserItem;
}

export async function updateUser(id: string, dto: UpdateUserInput): Promise<UserItem> {
  const { data } = await api.patch<ApiResponse<UserItem>>(
    `/users/${encodeURIComponent(id)}`,
    dto,
  );
  return data.data as UserItem;
}

export async function toggleActiveUser(id: string): Promise<UserItem> {
  const { data } = await api.post<ApiResponse<UserItem>>(`/users/${id}/toggle-active`);
  return data.data as UserItem;
}

export async function getRoleTemplates(): Promise<RoleTemplatesResponse> {
  const { data } = await api.get<ApiResponse<RoleTemplatesResponse>>('/users/role-templates');
  return data.data as RoleTemplatesResponse;
}

export async function updateRoleTemplate(
  role: EditableUserRole,
  dto: UpdateRoleTemplateInput,
): Promise<UpdateRoleTemplateResponse> {
  const { data } = await api.put<ApiResponse<UpdateRoleTemplateResponse>>(
    `/users/role-templates/${encodeURIComponent(role)}`,
    dto,
  );
  return data.data as UpdateRoleTemplateResponse;
}

export async function getUserPortfolioAssignments(userId: string): Promise<string[]> {
  const { data } = await api.get<ApiResponse<{ portfolioIds: string[] }>>(
    `/users/${userId}/portfolio-assignments`,
  );
  return data.data?.portfolioIds ?? [];
}

export async function updateUserPortfolioAssignments(
  userId: string,
  portfolioIds: string[],
): Promise<string[]> {
  const { data } = await api.put<ApiResponse<{ portfolioIds: string[] }>>(
    `/users/${userId}/portfolio-assignments`,
    { portfolioIds },
  );
  return data.data?.portfolioIds ?? [];
}
