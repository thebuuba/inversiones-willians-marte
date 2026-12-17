# Spec: `desktop-packaging` (Module 5 of `004-desktop-offline-tauri`)

## Objective
Provide automated, reproducible native installers for **Windows x64** (`.exe` NSIS), **macOS Apple Silicon M1–M4** (`aarch64-apple-darwin`, `.dmg`), and **macOS Intel** (`x86_64-apple-darwin`, `.dmg`) using Tauri v2 + GitHub Actions, plus clear Spanish operational documentation and ready-to-enable Apple/Windows code signing hooks.

## Deliverables
1. `.github/workflows/desktop-release.yml`:
   - Triggers on `push.tags: ['desktop-v*']` and `workflow_dispatch` (with optional `release_tag` input).
   - Matrix of 3 native runners so native dependencies (`sharp`, `node`, `postgres`, `rust`) match target hardware 100%:
     - `windows-latest` → `x86_64-pc-windows-msvc` → NSIS `.exe`
     - `macos-15` → `aarch64-apple-darwin` → Apple Silicon `.dmg`
     - `macos-15-intel` → `x86_64-apple-darwin` → Intel `.dmg`
   - Steps per runner: checkout, pnpm 10.8.0, Node 24, Rust stable + cache, `pnpm install --frozen-lockfile`, `node apps/desktop/scripts/generate-icons.mjs`, `node apps/desktop/scripts/stage-runtime.mjs --target <triple>`, `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`, `pnpm --filter @inversiones/desktop run tauri:build -- --target <triple>`, upload build artifacts (`actions/upload-artifact@v4`), and publish to GitHub Release on `desktop-v*` tags via `softprops/action-gh-release@v2` (or `tauri-apps/tauri-action`) with clear asset names:
     - `Inversiones-Willians-Marte-Windows-x64.exe`
     - `Inversiones-Willians-Marte-macOS-Apple-Silicon.dmg`
     - `Inversiones-Willians-Marte-macOS-Intel.dmg`
   - Passes optional Apple & Windows signing secrets (`APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`) so signing activates automatically as soon as secrets are configured in GitHub.
2. `docs/desktop-installer.md`:
   - Concise Spanish guide explaining local Windows build, GitHub Actions multi-OS release (Windows + Mac Intel + Mac serie M), first-run `/setup` modes, Online ↔ Offline sync behavior, `.iwmbackup` usage, local data/log paths, and macOS Gatekeeper + future Apple Developer signing setup.
3. Local Windows NSIS `.exe` verification:
   - Run `pnpm --filter @inversiones/desktop run tauri:build` on Windows locally (after Module 4 is committed and re-staged!) to prove a real working `.exe` installer is generated on disk.
