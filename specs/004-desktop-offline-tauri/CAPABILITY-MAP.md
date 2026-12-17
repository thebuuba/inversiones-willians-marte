# Capability Map: IWM Desktop Offline + Auto-Sync (Tauri v2 + Rust)

**Initiative:** `004-desktop-offline-tauri`  
**Status:** Approved by user  
**Target Platforms:** Windows x64 (`.exe` NSIS), macOS Apple Silicon M1–M4 (`aarch64-apple-darwin`, `.dmg`), macOS Intel (`x86_64-apple-darwin`, `.dmg`)  
**Runtime Stack:** Tauri v2 (Rust native shell + WebView2/WKWebView) + Native Embedded PostgreSQL 17 + Single Node.js 24 Runtime Sidecar (NestJS 11 + Next.js 16 standalone on same-origin loopback `127.0.0.1`).

## Modules

| Module ID | Responsibility | Depends on |
|---|---|---|
| `offline-readiness` | Prepare existing `apps/frontend` and `apps/backend` to run 100% offline on dynamic loopback `127.0.0.1`: configurable `UPLOADS_DIR`, graceful `sharp` fallback, `HOST` binding, desktop `output: 'standalone'` build mode without affecting Cloudflare Workers, runtime same-origin `/api/v1/[...path]` proxy, loopback-safe CSP/HSTS/cookies, service-worker bypass in desktop mode, and local MediaPipe asset staging + fallback. | — |
| `embedded-postgres` | Native Embedded PostgreSQL 17 lifecycle manager (Windows `x64`, macOS `arm64`, macOS `x64`), `initdb`/`pg_ctl` supervision in `app_data_dir/pgdata`, automatic Prisma SQL migration runner for all 47+ migrations, first-run `/setup` bootstrap API (create initial admin without fake seed data or restore backup), and local `.iwmbackup` export/import endpoints. | `offline-readiness` |
| `tauri-desktop-shell` | New `apps/desktop` workspace in Tauri v2 (Rust): supervises Embedded PostgreSQL + unified Node.js sidecar (NestJS + Next.js), picks dynamic free loopback ports, enforces single-instance lock, prevents zombie processes (Windows Job Objects / POSIX process groups), integrates WebView2/WKWebView printing, and displays Polymet native startup/onboarding UI (`/setup`). | `embedded-postgres` |
| `offline-sync` | Online ↔ Offline financial sync engine: backend `Idempotency-Key` middleware/table, `/api/v1/sync/*` delta & snapshot endpoints, local `desktop_sync_outbox` with chronological FIFO replay, local-to-cloud ID remapping (`Client`, `Loan`, `Investor`, `Investment`, `Request`), R2/local file sync, automatic Online (write-through + delta pull) ↔ Offline (local write + outbox) switching, Polymet header status pill, and Sync Conflict Center modal. | `tauri-desktop-shell` |
| `desktop-packaging` | Cross-platform installer bundling & CI/CD: architecture-specific binary staging (`node`, `postgres`, `sharp`, MediaPipe), `tauri.conf.json` bundle configuration (NSIS `.exe` + `.dmg`), GitHub Actions release workflow building Windows x64, macOS Apple Silicon (`aarch64`), and macOS Intel (`x86_64`), and optional Apple/Windows code-signing & notarization secrets hooks. | `tauri-desktop-shell`, `offline-sync` |

## Build Order

`offline-readiness` → `embedded-postgres` → `tauri-desktop-shell` → `offline-sync` → `desktop-packaging`

## Architecture Boundaries
- **Web/Cloudflare invariant:** Existing `pnpm --filter backend worker:build:staging` and `pnpm --filter @inversiones/frontend worker:build` MUST keep passing with zero behavioral regressions on Cloudflare Workers + Supabase.
- **No data loss / no silent financial overwrites:** Offline financial mutations use idempotency keys and explicit conflict surfacing instead of silent last-write-wins overwrites.
- **Polymet Design System:** Every new desktop UI surface (startup splash, `/setup` wizard, sync pill, Sync Center modal) follows `docs/design-system/IWM-DESIGN-SYSTEM.md` and `apps/frontend/AGENTS.md`.
