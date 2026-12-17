# Spec: `offline-readiness` (Module 1 of `004-desktop-offline-tauri`)

## Objective
Make `apps/backend` and `apps/frontend` run cleanly and completely offline on a dynamic `127.0.0.1:<port>` loopback origin without breaking local development (`:3000`/`:3002`) or Cloudflare Workers production builds.

## Tech Stack
- Backend: NestJS 11, TypeScript, Prisma 6, `sharp` (optional in runtime fallback)
- Frontend: Next.js 16.4.6 (`output: 'standalone'` when `IWM_NEXT_STANDALONE=true`), React 19, Axios, MediaPipe Tasks Vision

## Commands
- Backend test: `pnpm --filter backend test`
- Backend lint/tsc: `pnpm --filter backend lint` && `pnpm --filter backend exec tsc --noEmit`
- Frontend test: `pnpm --filter @inversiones/frontend test`
- Frontend lint/tsc: `pnpm --filter @inversiones/frontend lint` && `pnpm --filter @inversiones/frontend exec tsc --noEmit`
- Desktop standalone build test: `IWM_NEXT_STANDALONE=true NEXT_PUBLIC_API_URL=/api/v1 IWM_DESKTOP=true pnpm --filter @inversiones/frontend build`

## Scope & Contracts

### 1. Backend (`apps/backend`)
1. **Configurable `UPLOADS_DIR` (`src/common/storage/file-storage.service.ts`):**
   - Resolve `uploadsDir` from `process.env.UPLOADS_DIR?.trim() || join(process.cwd(), 'uploads')` so packaged read-only app bundles store files in writable OS user-data folders.
   - Maintain path-traversal protection (`resolve(root, key)` must stay inside `root`).
2. **Loopback binding, readiness signal & safe `sharp` init (`src/main.ts`):**
   - Support `process.env.HOST` (defaults to `undefined` for normal dev/container, `'127.0.0.1'` when `IWM_DESKTOP=true` and `HOST` unset).
   - Wrap `configureSharpDocumentImageProcessor()` in safe dynamic/try-catch handling so if `sharp` native bindings are unavailable in a constrained environment, document upload still works (storing original without crashing startup).
   - Support `PORT=0` (OS-assigned ephemeral port) and log the actual bound URL (`Server running on http://<host>:<port>`).
3. **Skip unnecessary keepalive cron in desktop mode (`src/common/services/keepalive.service.ts`):**
   - Skip periodic `SELECT 1` keepalive when `process.env.IWM_DESKTOP === 'true'` (local embedded Postgres never sleeps).

### 2. Frontend (`apps/frontend`)
1. **Conditional `standalone` build & loopback-safe headers (`next.config.ts`):**
   - When `process.env.IWM_NEXT_STANDALONE === 'true'`, set `output: 'standalone'` and skip `initOpenNextCloudflareForDev()`.
   - When `process.env.IWM_DESKTOP === 'true' || process.env.IWM_NEXT_STANDALONE === 'true'`, omit `Strict-Transport-Security` header so `http://127.0.0.1` is never forced to HTTPS.
   - Keep default `next.config.ts` behavior unchanged for dev and Cloudflare Worker builds.
2. **Runtime Same-Origin API Proxy (`src/app/api/v1/[...path]/route.ts`):**
   - Active whenever `process.env.IWM_DESKTOP === 'true'` or `process.env.INTERNAL_API_URL` is explicitly configured for local proxying.
   - Forwards `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS` from `/api/v1/<path>?<query>` to `${INTERNAL_API_URL}/<path>?<query>`, streaming request/response bodies (JSON, multipart uploads, binary documents/PDFs) and preserving safe headers (`authorization`, `content-type`, `x-idempotency-key`, `content-disposition`, `cache-control`, `set-cookie`).
   - Returns `404` when neither `IWM_DESKTOP=true` nor `INTERNAL_API_URL` is configured (so Cloudflare web routing is unaffected).
3. **Loopback-safe Auth Session Proxy (`src/lib/server/auth-session-proxy.ts`):**
   - Prefer absolute `process.env.INTERNAL_API_URL` over relative `NEXT_PUBLIC_API_URL` (e.g. `/api/v1`) when resolving the server-side backend URL.
   - Set `secure: process.env.NODE_ENV === 'production' && process.env.IWM_DESKTOP !== 'true'` on the refresh cookie so macOS WKWebView over `http://127.0.0.1` accepts the `httpOnly` cookie while HTTPS web production keeps `secure: true`.
4. **Loopback-safe Middleware CSP (`src/middleware.ts`):**
   - Never emit `upgrade-insecure-requests` when `process.env.IWM_DESKTOP === 'true'` or when `request.nextUrl.hostname` is `127.0.0.1` or `localhost`.
   - Handle relative `NEXT_PUBLIC_API_URL` (`/api/v1`) gracefully in `resolveBackendOrigin()` (return empty string / `'self'` instead of falling back to wrong port).
5. **Service Worker bypass in desktop runtime (`src/components/pwa/service-worker-register.tsx`):**
   - If running inside Tauri (`'__TAURI_INTERNALS__' in window`) or `process.env.NEXT_PUBLIC_DESKTOP === 'true'` or `hostname === '127.0.0.1'`, unregister any stale service workers and do not register `/sw.js`.
6. **Offline-ready MediaPipe face crop (`src/lib/face-crop.ts` + `scripts/stage-mediapipe.mjs`):**
   - Add script `apps/frontend/scripts/stage-mediapipe.mjs` that stages WASM runtime files from `node_modules/@mediapipe/tasks-vision/wasm` and `blaze_face_short_range.tflite` into `apps/frontend/public/mediapipe/` (gitignored).
   - Update `face-crop.ts` to try local `/mediapipe/wasm` + `/mediapipe/blaze_face_short_range.tflite` first, falling back to CDN only when local assets are absent.

## Boundaries
- **Always:** Add unit tests for every new behavior (`file-storage.service.spec.ts`, `auth-session-proxy.test.ts`, `api-v1-proxy.test.ts`, `middleware.test.ts`, `pwa.test.ts`). Keep Cloudflare builds green.
- **Ask first:** Adding new runtime npm dependencies or changing database schema.
- **Never:** Commit 30 MB+ WASM binaries to Git; weaken HTTPS/cookie/CSP protections on web production; stage `apps/frontend/next-env.d.ts`.

## Success Criteria
1. All existing and new backend + frontend tests pass (`tsc --noEmit`, `eslint`, `jest`, `tsx --test`).
2. `IWM_NEXT_STANDALONE=true IWM_DESKTOP=true NEXT_PUBLIC_API_URL=/api/v1 pnpm --filter @inversiones/frontend build` succeeds and emits `.next/standalone/apps/frontend/server.js`.
3. Running the built standalone server on a random loopback port with `INTERNAL_API_URL` proxies `/api/v1/health` and `/api/auth/session/*` with `httpOnly` cookies over plain `http://127.0.0.1` without `HSTS` or `upgrade-insecure-requests`.
