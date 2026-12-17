# Spec: `embedded-postgres` (Module 2 of `004-desktop-offline-tauri`)

## Objective
Provide runtime-independent PostgreSQL schema migration execution (without requiring the Prisma CLI binary), a secure first-run `/setup` initialization flow (no fake seed data), and portable `.iwmbackup` full database + file backup/restore that works identically on Web (Cloudflare + Supabase) and Desktop (Tauri + Embedded PostgreSQL 17).

## Commands
- Database build & test: `pnpm --filter @inversiones/database build` && `pnpm --filter @inversiones/database test`
- Backend lint/tsc/test: `pnpm --filter backend lint` && `pnpm --filter backend exec tsc --noEmit` && `pnpm --filter backend test`
- Frontend lint/tsc/test: `pnpm --filter @inversiones/frontend lint` && `pnpm --filter @inversiones/frontend exec tsc --noEmit` && `pnpm --filter @inversiones/frontend test`

## Scope & Contracts

### 1. Prisma-Compatible SQL Migration Runner (`packages/database`)
- `packages/database/src/migrations.ts` (exported from `packages/database/src/index.ts`):
  - `runPrismaMigrations({ connectionString, migrationsDir, logger? })` using `pg.Client`.
  - Creates `_prisma_migrations` table matching Prisma's schema if absent.
  - Lists subdirectories in `migrationsDir` sorted lexicographically, skips any with `finished_at IS NOT NULL AND rolled_back_at IS NULL`.
  - Runs each pending `migration.sql` inside `BEGIN ... COMMIT` (rolling back on error) and records SHA-256 checksum & timestamp in `_prisma_migrations`.
  - Unit tested in `packages/database/src/migrations.test.ts` (with fake/mock client verifying ordering, checksums, idempotent skipping, and rollback on failure).

### 2. First-Run Setup & Portable `.iwmbackup` Backend (`apps/backend`)
- `apps/backend/src/modules/auth/auth.service.ts` + `auth.module.ts`:
  - Export `AuthService` from `AuthModule` and expose `createPersistentSessionForUser(user)` (reusing existing `createPersistentSession` logic cleanly).
- `apps/backend/src/modules/setup/`:
  - `GET /api/v1/setup/status` (public): returns `{ needsSetup, desktopMode, hasUsers, companyName }`.
  - `POST /api/v1/setup/initialize` (public ONLY when `userCount === 0`, else `409 Conflict`):
    - Creates initial `ADMIN` user (validated username + password ≥ 10 chars), upserts `SystemSettings` (`id: 1`), optionally seeds 3 standard DR `LoanProduct` templates (default `true`), NEVER creates fake clients/tasks/loans, and returns `{ accessToken, refreshToken, user }`.
  - `POST /api/v1/setup/restore` (public ONLY when `userCount === 0`, else `409 Conflict`):
    - Accepts multipart file (`file`) `.iwmbackup` archive and delegates to `BackupService.restoreArchive(buffer)`.
- `apps/backend/src/modules/backup/`:
  - `GET /api/v1/backup/export` (`ADMIN` only):
    - Exports all operational tables in FK-safe order (excluding `auth_sessions`) plus referenced files from `FileStorageService`, adds SHA-256 integrity checksum, gzips into `.iwmbackup` (`application/gzip`).
  - `POST /api/v1/backup/restore` (`ADMIN` only):
    - Accepts multipart `.iwmbackup` file (max 50 MB compressed, 150 MB uncompressed zip-bomb guard), verifies `formatVersion === 1` and `checksumSha256`, replaces rows inside a single transaction in FK-safe order, resets Postgres autoincrement sequences (`clients_id_seq`, `loans_loan_number_seq`), and writes restored files via `FileStorageService`.
- Note: Use `node:zlib` (`gzipSync`/`gunzipSync` with `maxOutputLength`) so it stays Node/Workers-compatible without extra npm dependencies.

### 3. First-Run `/setup` Wizard & Settings Backup UI (`apps/frontend`)
- `apps/frontend/src/app/api/auth/session/setup/route.ts`: proxies `POST` to `/setup/initialize` and sets the `httpOnly` refresh cookie via `setRefreshCookie`.
- `apps/frontend/src/lib/api/setup.ts`: typed helpers for setup status, setup init, setup restore, admin backup download, and admin backup restore.
- `apps/frontend/src/app/setup/page.tsx` + `apps/frontend/src/app/setup/page.test.ts`:
  - Full-bleed Luminous Polymet onboarding wizard with 3 choices:
    1. **Empezar oficina local nueva** (create Admin + company name → auto-login → `/inicio`)
    2. **Restaurar respaldo (`.iwmbackup`)** (upload `.iwmbackup` → shows restored counts → `/login`)
    3. **Conectar con mi cuenta en la nube** (explains cloud sync readiness / direct import from web backup; full live sync wires in Module 4)
  - Redirects away to `/login` or `/inicio` if `needsSetup === false`.
- `apps/frontend/src/components/layout/app-shell.tsx` & `apps/frontend/src/app/login/page.tsx`:
  - Include `'/setup'` in `publicRoutes`.
  - On `/login`, check `getSetupStatus()` and redirect to `/setup` when `needsSetup === true`.
- `apps/frontend/src/components/settings/settings-page.tsx`:
  - Add a Polymet **"Respaldo y restauración (.iwmbackup)"** card in Settings (ADMIN only) with Download Backup button + Restore Backup flow with explicit confirmation modal (no `alert()`/`confirm()`).

## Boundaries
- **Always:** Enforce strict Polymet tokens (no hardcoded hex, no `bg-black`/`bg-text-primary`, no `alert()`), clean UTF-8 Spanish, and unit tests for every new service/route/page.
- **Never:** Allow `/setup/initialize` or `/setup/restore` when at least one user already exists; never include `auth_sessions` in backup exports; never break existing Cloudflare Worker builds.
