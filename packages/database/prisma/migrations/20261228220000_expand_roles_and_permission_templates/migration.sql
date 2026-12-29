-- Expand UserRole enum with Secretaría and Secretario roles
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'SECRETARIA';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'SECRETARIO';

-- Add configurable role permission templates to system settings
ALTER TABLE "system_settings" ADD COLUMN IF NOT EXISTS "role_permission_templates" JSONB;
