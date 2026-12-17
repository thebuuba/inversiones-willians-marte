# Spec: `tauri-desktop-shell` (Module 3 of `004-desktop-offline-tauri`)

## Objective
Create the native `apps/desktop` workspace using **Tauri v2 (Rust)** so Inversiones Willians Marte runs as a lightweight, fast, native desktop application on Windows (`x86_64-pc-windows-msvc`), macOS Apple Silicon (`aarch64-apple-darwin`), and macOS Intel (`x86_64-apple-darwin`) — with native Embedded PostgreSQL 17, bundled Node.js 24 sidecar, zero zombie processes, and Polymet startup/error UX.

## Tech Stack
- Native Shell: Tauri v2 (`tauri = "2"`, `tauri-plugin-single-instance = "2"`, `tauri-plugin-opener = "2"`), Rust 2021 edition, Tokio async runtime
- OS Process Isolation: Windows Job Objects (`windows-sys`, `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`) on Windows; process groups + `pg_ctl -m fast stop` + `SIGTERM`/`SIGKILL` on macOS/Unix
- Embedded Database: Native PostgreSQL 17.12.0 (`theseus-rs/postgresql-binaries`) supervised directly by Rust (`initdb`, `postgres`, `pg_ctl`, `createdb`)
- Application Runtime: Single bundled Node.js 24 (`iwm-node` sidecar via `externalBin`) executing `runtime/desktop-launcher.mjs` → Prisma SQL migrations → NestJS (`apps/backend/dist/main.js`) + Next.js standalone (`server.js`) on dynamically allocated `127.0.0.1` ports

## Commands
- Stage runtime for current host: `pnpm --filter @inversiones/desktop run stage`
- Generate icons: `pnpm --filter @inversiones/desktop run icons`
- Verify JS/scripts: `pnpm --filter @inversiones/desktop test` && `pnpm --filter @inversiones/desktop lint`
- Verify Rust: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`
- Build Windows/macOS bundle: `pnpm --filter @inversiones/desktop run tauri:build`

## Project Structure (`apps/desktop`)
- `package.json`, `.gitignore`
- `splash/index.html` — Full-bleed Luminous Polymet startup/progress/recovery screen loaded instantly before local services finish booting.
- `runtime/desktop-launcher.mjs` (+ `.test.mjs`) — Runs `runPrismaMigrations`, starts NestJS on `127.0.0.1:<api_port>`, starts Next.js standalone on `127.0.0.1:<web_port>` with `IWM_DESKTOP=true` and `INTERNAL_API_URL=http://127.0.0.1:<api_port>/api/v1`, handles clean shutdown, and emits JSON lifecycle events on stdout.
- `scripts/stage-runtime.mjs` (+ `.test.mjs`) — Stages target-triple Node 24 sidecar (`src-tauri/binaries/iwm-node-<triple>[.exe]`), PostgreSQL 17.12.0 (`src-tauri/resources/postgres/`), backend deploy + Prisma migrations (`src-tauri/resources/backend/`), MediaPipe + Next.js standalone (`src-tauri/resources/frontend/`), and launcher (`src-tauri/resources/runtime/`). Downloads are SHA-256 verified and cached under `apps/desktop/.cache/`.
- `scripts/generate-icons.mjs` — Generates valid Tauri icon assets (`32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.ico`, `icon.icns`) from `apps/frontend/public/icons/icon-512.png`.
- `src-tauri/` — Rust Tauri v2 crate:
  - `src/ports.rs`: Allocates 3 free `127.0.0.1` TCP ports (`pg_port`, `api_port`, `web_port`).
  - `src/secrets.rs`: Generates/persists cryptographically random 64-hex `jwt_secret` and 32-hex `pg_password` in `<app_data_dir>/.desktop-secrets.json` (0600 on Unix).
  - `src/job_object.rs`: Windows Job Object guard (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`) so child processes terminate automatically on crash or force-close; no-op stub on non-Windows.
  - `src/postgres.rs`: Embedded Postgres 17 lifecycle (`initdb` on first launch, stale `postmaster.pid` recovery, `postgres` start on `127.0.0.1:<pg_port>`, readiness check, `iwm_local` database creation, graceful `pg_ctl -m fast stop` shutdown, friendly Spanish warning if run elevated as Windows Administrator).
  - `src/sidecar.rs`: Launches `iwm-node` (packaged) or `node` (dev) running `desktop-launcher.mjs`, streams logs to `<app_data_dir>/logs/desktop.log`, waits for `/api/v1/health` and web `/` readiness, kills cleanly on shutdown.
  - `src/lib.rs` & `src/main.rs`: Single-instance plugin, boot state manager emitting `desktop://boot-status` events, navigates main window from splash to `http://127.0.0.1:<web_port>` when ready, IPC commands (`get_boot_status`, `open_data_dir`, `open_logs_dir`, `restart_desktop_services`, `get_runtime_info`), clean `RunEvent::Exit` shutdown.
  - `capabilities/default.json`: Grants `core:default` and `opener:default` to `main` window for local splash AND `remote.urls: ["http://127.0.0.1:*/*", "http://localhost:*/*"]`.

## Boundaries
- **Always:** Bind Postgres, NestJS, and Next.js strictly to `127.0.0.1`; never commit downloaded binaries (`binaries/`, `resources/`, `.cache/`, `target/`); keep root `pnpm lint`, `pnpm test`, `pnpm build` green on Linux CI without requiring Rust.
- **Never:** Hardcode ports (`3000`, `3002`, `5432`); leak `JWT_SECRET` or `pg_password` into logs; leave orphaned `postgres` or `node` processes after exit.

## Success Criteria
1. `pnpm --filter @inversiones/desktop test` & `pnpm --filter @inversiones/desktop lint` pass.
2. `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml` passes (unit tests for `ports`, `secrets`, `postgres` arg/URI helpers, `sidecar` config).
3. Staging Windows runtime (`pnpm --filter @inversiones/desktop run stage`) + `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml` succeeds cleanly on Windows.
4. Root `pnpm test` and `pnpm lint` remain 100% green.
