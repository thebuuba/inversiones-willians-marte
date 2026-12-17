# Spec: `offline-sync` (Module 4 of `004-desktop-offline-tauri`)

## Objective
Enable automatic, financially safe **Online ↔ Offline synchronization** for the Tauri desktop app:
- When online and linked to Cloud IWM: mutations write through to Cloud with `X-Idempotency-Key` (authoritative IDs, receipt numbers, and loan numbers) and update local Embedded PostgreSQL automatically, plus periodic delta/head checks pull remote changes.
- When offline: all reads and writes continue smoothly against Local Embedded PostgreSQL and queue ordered mutations in `desktop_sync_outbox`.
- When connectivity returns: the background worker replays the outbox in FIFO order with `X-Idempotency-Key`, remaps offline-created entity IDs, uploads queued documents/photos, surfaces any real business conflicts in a **Centro de Sincronización** modal (never silently overwriting money), and reconciles local DB with Cloud without logging the user out.

## Database Tables (`packages/database/prisma/schema.prisma`)
1. `SyncIdempotencyKey` (`sync_idempotency_keys`): `id`, `key` (`@unique`), `method`, `path`, `userId`, `statusCode`, `responseBody` (`Json`), `createdAt`.
2. `DesktopSyncConfig` (`desktop_sync_config`, singleton `id = 1`): `cloudApiUrl`, `cloudUsername`, `cloudRefreshToken`, `cloudAccessToken`, `cloudTokenExpiresAt`, `enabled`, `lastSyncedAt`, `lastError`, `updatedAt`.
3. `DesktopSyncOutbox` (`desktop_sync_outbox`): `id`, `idempotencyKey` (`@unique`), `method`, `path`, `queryString`, `bodyJson`, `contentType`, `fileStorageKey`, `fileFieldName`, `fileName`, `fileMimeType`, `localEntityType`, `localEntityId`, `remoteEntityId`, `status`, `attempts`, `lastError`, `createdAt`, `syncedAt`.

All 3 tables have PostgreSQL RLS enabled with `anon`/`authenticated` revoked and `app_backend` policy granted (matching Supabase security conventions).

## Backend Contracts (`apps/backend/src/modules/sync/`)
- `IdempotencyInterceptor` (global): caches 2xx responses for authenticated mutating requests carrying `x-idempotency-key` (16–128 chars) so retries never double-apply payments/loans.
- `BackupService.restoreArchive(buffer, options?: { preserveLocalAuthAndSync?: boolean })`: preserves local `auth_sessions`, `desktop_sync_config`, and `desktop_sync_outbox` during background sync pulls so users are never signed out mid-work.
- `GET /api/v1/sync/head` (`JwtAuthGuard`): lightweight cloud change check `{ serverTime, latestMutationAt, counts }`.
- `GET /api/v1/sync/status` (`JwtAuthGuard`): returns `{ desktopMode, linked, cloudApiUrl, cloudUsername, online, syncing, pendingCount, conflictCount, failedCount, lastSyncedAt, lastError }`.
- `GET /api/v1/sync/outbox` (`JwtAuthGuard`): returns pending/conflict/failed outbox entries.
- `POST /api/v1/sync/link` (public when `userCount === 0` for `/setup`, else `ADMIN` only): authenticates against Cloud API, stores link config, pulls initial authoritative backup snapshot into local Postgres.
- `POST /api/v1/sync/unlink` (`ADMIN` only): disables & clears cloud link config without deleting local business data.
- `POST /api/v1/sync/now` (`JwtAuthGuard`): triggers an immediate sync cycle.
- `POST /api/v1/sync/outbox/:id/retry` & `POST /api/v1/sync/outbox/:id/discard` (`ADMIN` only): resolve conflict/failed items cleanly.
- `DesktopSyncInterceptor` (global, active ONLY when `IWM_DESKTOP === 'true'`): handles Online write-through with seamless Offline fallback & outbox enqueueing on network failures, and FIFO queueing whenever offline or pending items exist.

## Frontend Contracts (`apps/frontend`)
- `src/lib/api/sync.ts`: typed client for all `/sync/*` endpoints.
- `src/components/layout/sync-status-pill.tsx` & `src/components/layout/sync-center-modal.tsx`: Luminous Polymet header pill (shown ONLY when `desktopMode === true`) + full **Centro de Sincronización** modal (status, manual sync, cloud link/unlink, pending/conflict queue with retry/discard).
- `src/components/layout/app-shell.tsx`: renders `<SyncStatusPill />` cleanly in header without affecting web production UI.
- `src/app/setup/page.tsx`: wires the **"Conectar con la nube"** onboarding tab directly to `linkCloudAccount(...)` so a fresh Windows/Mac install syncs from live Cloud in one step!

## Boundaries
- **Always:** Never log tokens or passwords; never overwrite money silently on 4xx/409 conflicts; keep Web/Cloudflare builds green and zero visual change on web (`desktopMode === false`).
- **Never:** Delete local `auth_sessions` during background sync pull; never expose `/sync/link` without auth once any user exists.
