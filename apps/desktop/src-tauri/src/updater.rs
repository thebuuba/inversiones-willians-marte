use crate::{request_boot, shutdown_services, DesktopState};
use serde::Serialize;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

const UPDATE_STATUS_EVENT: &str = "desktop://update-status";
const INITIAL_CHECK_DELAY_SECS: u64 = 4;
const BACKGROUND_CHECK_INTERVAL_SECS: u64 = 10 * 60;
const DOWNLOAD_ERROR: &str =
    "No se pudo descargar la actualización. Verifica tu conexión e inténtalo de nuevo.";
const INSTALL_ERROR: &str = "No se pudo completar la instalación. Los servicios locales se reiniciaron para que puedas seguir trabajando.";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopUpdateStatus {
    pub state: String,
    pub current_version: String,
    pub version: Option<String>,
    pub notes: Option<String>,
    pub progress: Option<u8>,
    pub error: Option<String>,
}

impl DesktopUpdateStatus {
    fn new(state: &str) -> Self {
        Self {
            state: state.to_string(),
            current_version: env!("CARGO_PKG_VERSION").to_string(),
            version: None,
            notes: None,
            progress: None,
            error: None,
        }
    }

    fn for_update(state: &str, update: &Update) -> Self {
        Self {
            version: Some(update.version.clone()),
            notes: update.body.as_deref().map(str::trim)
                .filter(|body| !body.is_empty()).map(str::to_string),
            ..Self::new(state)
        }
    }
}

pub struct UpdateState {
    status: Mutex<DesktopUpdateStatus>,
    pending: Mutex<Option<Update>>,
    checking: AtomicBool,
    busy: AtomicBool,
}

impl UpdateState {
    pub fn new() -> Self {
        Self {
            status: Mutex::new(DesktopUpdateStatus::new("idle")),
            pending: Mutex::new(None),
            checking: AtomicBool::new(false),
            busy: AtomicBool::new(false),
        }
    }

    pub(crate) fn is_busy(&self) -> bool {
        self.busy.load(Ordering::SeqCst)
    }

    pub(crate) fn is_installing(&self) -> bool {
        self.current().state == "installing"
    }

    fn current(&self) -> DesktopUpdateStatus {
        self.status.lock().unwrap_or_else(|p| p.into_inner()).clone()
    }
}

// Reset even when a future is cancelled or a task unwinds.
struct FlagReset<'a> {
    flag: &'a AtomicBool,
    armed: bool,
}

impl<'a> FlagReset<'a> {
    fn new(flag: &'a AtomicBool) -> Self {
        Self { flag, armed: true }
    }
}

impl Drop for FlagReset<'_> {
    fn drop(&mut self) {
        if self.armed {
            self.flag.store(false, Ordering::SeqCst);
        }
    }
}

pub fn publish_update_status(app: &AppHandle, next: DesktopUpdateStatus) {
    let state = app.state::<UpdateState>();
    *state.status.lock().unwrap_or_else(|p| p.into_inner()) = next.clone();
    let _ = app.emit(UPDATE_STATUS_EVENT, next);
}

fn log_update(app: &AppHandle, message: &str) {
    if let Ok(dir) = app.path().app_data_dir() {
        let dir = dir.join("logs");
        if fs::create_dir_all(&dir).is_ok() {
            if let Ok(mut log) = OpenOptions::new().create(true).append(true)
                .open(dir.join("desktop.log"))
            {
                let _ = writeln!(log, "[updater] {}", message.replace(['\r', '\n'], " "));
            }
        }
    }
}

fn friendly_spanish_error(error: &impl std::fmt::Display) -> String {
    let message = error.to_string().to_lowercase();
    if message.contains("signature") || message.contains("pubkey") {
        "No se pudo verificar la actualización. Inténtalo de nuevo más tarde.".to_string()
    } else {
        "No se pudo buscar actualizaciones. Verifica tu conexión e inténtalo de nuevo.".to_string()
    }
}

pub fn start_background_update_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(INITIAL_CHECK_DELAY_SECS)).await;
        loop {
            let state = app.state::<UpdateState>();
            if !state.is_busy()
                && !matches!(state.current().state.as_str(), "downloading" | "installing")
            {
                run_check_for_update(&app, false).await;
            }
            tokio::time::sleep(Duration::from_secs(BACKGROUND_CHECK_INTERVAL_SECS)).await;
        }
    });
}

#[tauri::command]
pub fn get_update_status(app: AppHandle) -> DesktopUpdateStatus {
    app.state::<UpdateState>().current()
}

#[tauri::command]
pub async fn check_for_update(app: AppHandle, manual: bool) -> DesktopUpdateStatus {
    run_check_for_update(&app, manual).await
}

pub async fn run_check_for_update(app: &AppHandle, manual: bool) -> DesktopUpdateStatus {
    let state = app.state::<UpdateState>();
    if state.is_busy() || state.checking.swap(true, Ordering::SeqCst) {
        return state.current();
    }
    let _checking = FlagReset::new(&state.checking);
    // An install may have acquired busy between the two atomic operations.
    if state.is_busy() {
        return state.current();
    }
    let previous = state.current();
    if manual {
        publish_update_status(app, DesktopUpdateStatus::new("checking"));
    }
    let result = match app.updater() {
        Ok(updater) => tokio::time::timeout(Duration::from_secs(30), updater.check()).await
            .unwrap_or_else(|_| Err(std::io::Error::new(
                std::io::ErrorKind::TimedOut, "Update check timed out").into())),
        Err(error) => Err(error),
    };
    match result {
        Ok(Some(update)) => {
            let next = DesktopUpdateStatus::for_update("available", &update);
            *state.pending.lock().unwrap_or_else(|p| p.into_inner()) = Some(update);
            publish_update_status(app, next);
        }
        Ok(None) => {
            *state.pending.lock().unwrap_or_else(|p| p.into_inner()) = None;
            if manual || previous.state != "idle" {
                publish_update_status(app, DesktopUpdateStatus::new(
                    if manual { "up_to_date" } else { "idle" }));
            }
        }
        Err(error) => {
            log_update(app, &format!("Update check failed: {error}"));
            if manual {
                let mut next = DesktopUpdateStatus::new("check_error");
                next.error = Some(friendly_spanish_error(&error));
                publish_update_status(app, next);
            } else if !matches!(previous.state.as_str(), "idle" | "available") {
                // Preserve any pending offer, without surfacing a background failure.
                let next = state.pending.lock().unwrap_or_else(|p| p.into_inner())
                    .as_ref().map(|update| DesktopUpdateStatus::for_update("available", update))
                    .unwrap_or_else(|| DesktopUpdateStatus::new("idle"));
                publish_update_status(app, next);
            }
        }
    }
    state.current()
}

fn download_percentage(downloaded: u64, total: Option<u64>) -> u8 {
    total.filter(|total| *total > 0)
        .map(|total| ((u128::from(downloaded) * 100 / u128::from(total)).min(100)) as u8)
        .unwrap_or(0)
}

fn should_emit_progress(previous: u8, next: u8) -> bool {
    next > previous && (next == 100 || next.saturating_sub(previous) >= 2)
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> DesktopUpdateStatus {
    let state = app.state::<UpdateState>();
    if state.busy.swap(true, Ordering::SeqCst) {
        return state.current();
    }
    let mut busy = FlagReset::new(&state.busy);
    // Drain an existing check so it cannot replace pending/status during download.
    while state.checking.load(Ordering::SeqCst) {
        tokio::time::sleep(Duration::from_millis(25)).await;
    }
    let pending = state.pending.lock().unwrap_or_else(|p| p.into_inner()).take();
    let update = match pending {
        Some(update) => Some(update),
        None => {
            let result = match app.updater() {
                Ok(updater) => tokio::time::timeout(Duration::from_secs(30), updater.check()).await
                    .unwrap_or_else(|_| Err(std::io::Error::new(
                        std::io::ErrorKind::TimedOut, "Update check timed out").into())),
                Err(error) => Err(error),
            };
            match result {
                Ok(update) => update,
                Err(error) => {
                    log_update(&app, &format!("Pre-install check failed: {error}"));
                    let mut next = DesktopUpdateStatus::new("check_error");
                    next.error = Some(friendly_spanish_error(&error));
                    publish_update_status(&app, next);
                    return state.current();
                }
            }
        }
    };
    let Some(update) = update else {
        publish_update_status(&app, DesktopUpdateStatus::new("up_to_date"));
        return state.current();
    };
    let mut next = DesktopUpdateStatus::for_update("downloading", &update);
    next.progress = Some(0);
    publish_update_status(&app, next.clone());
    let task_app = app.clone();
    tauri::async_runtime::spawn(async move {
        let state = task_app.state::<UpdateState>();
        let _busy = FlagReset::new(&state.busy);
        download_and_install(&task_app, update).await;
    });
    busy.armed = false; // The spawned task now owns the busy flag.
    next
}

async fn download_and_install(app: &AppHandle, update: Update) {
    let mut downloaded = 0u64;
    let mut last_progress = 0u8;
    let result = update.download(|chunk_len, content_len| {
        downloaded = downloaded.saturating_add(chunk_len as u64);
        let pct = download_percentage(downloaded, content_len);
        if should_emit_progress(last_progress, pct) {
            last_progress = pct;
            let mut next = DesktopUpdateStatus::for_update("downloading", &update);
            next.progress = Some(pct);
            publish_update_status(app, next);
        }
    }, || {}).await;
    let bytes = match result {
        Ok(bytes) => bytes,
        Err(error) => {
            log_update(app, &format!("Download/verification failed: {error}"));
            let mut next = DesktopUpdateStatus::for_update("error", &update);
            next.error = Some(DOWNLOAD_ERROR.to_string());
            *app.state::<UpdateState>().pending.lock().unwrap_or_else(|p| p.into_inner()) = Some(update);
            publish_update_status(app, next);
            return;
        }
    };
    let mut next = DesktopUpdateStatus::for_update("installing", &update);
    next.progress = Some(100);
    publish_update_status(app, next);

    let install_app = app.clone();
    // Both service shutdown and installer IO block; keep them off the async executor.
    let result = tauri::async_runtime::spawn_blocking(move || {
        let desktop = install_app.state::<DesktopState>();
        desktop.generation.fetch_add(1, Ordering::SeqCst);
        let _boot = desktop.boot_lock.lock().unwrap_or_else(|p| p.into_inner());
        shutdown_services(&desktop);
        update.install(bytes)
    }).await;
    match result {
        Ok(Ok(())) => {
            log_update(app, "Update installed; restarting application");
            app.restart();
        }
        error => {
            log_update(app, &format!("Installation failed: {error:?}"));
            let mut next = app.state::<UpdateState>().current();
            next.state = "error".to_string();
            next.progress = None;
            next.error = Some(INSTALL_ERROR.to_string());
            publish_update_status(app, next);
            request_boot(app.clone());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn background_update_cadence_stays_fast() {
        assert!(INITIAL_CHECK_DELAY_SECS <= 5);
        assert!(BACKGROUND_CHECK_INTERVAL_SECS <= 600);
    }

    #[test]
    fn initial_status_matches_frontend_contract() {
        let status = UpdateState::new();
        assert!(!status.is_busy());
        assert!(!status.checking.load(Ordering::SeqCst));
        assert!(status.pending.lock().unwrap().is_none());
        assert_eq!(serde_json::to_value(status.current()).unwrap(), serde_json::json!({
            "state": "idle", "currentVersion": env!("CARGO_PKG_VERSION"),
            "version": null, "notes": null, "progress": null, "error": null
        }));
    }

    #[test]
    fn progress_clamps_and_handles_unknown_or_zero_length() {
        assert_eq!(download_percentage(50, Some(100)), 50);
        assert_eq!(download_percentage(1000, Some(100)), 100);
        assert_eq!(download_percentage(u64::MAX, Some(1)), 100);
        assert_eq!(download_percentage(u64::MAX, Some(u64::MAX)), 100);
        assert_eq!(download_percentage(50, None), 0);
        assert_eq!(download_percentage(50, Some(0)), 0);
        assert_eq!(download_percentage(0, Some(100)), 0);
    }

    #[test]
    fn progress_is_throttled_but_completion_is_always_emitted_once() {
        assert!(!should_emit_progress(0, 1));
        assert!(should_emit_progress(0, 2));
        assert!(!should_emit_progress(50, 49));
        assert!(should_emit_progress(99, 100));
        assert!(!should_emit_progress(100, 100));
    }

    #[test]
    fn friendly_errors_never_expose_internal_details() {
        for raw in ["https://secret:password@private/token", "C:\\private\\file\nsecret", "timeout"] {
            let friendly = friendly_spanish_error(&raw);
            assert!(friendly.starts_with("No se pudo buscar"));
            assert!(!friendly.contains(raw));
        }
        assert!(friendly_spanish_error(&"invalid signature: private data").starts_with("No se pudo verificar"));
    }

    #[test]
    fn flags_reset_on_normal_return_and_unwind() {
        let flag = AtomicBool::new(true);
        { let _guard = FlagReset::new(&flag); }
        assert!(!flag.load(Ordering::SeqCst));
        flag.store(true, Ordering::SeqCst);
        let _ = std::panic::catch_unwind(|| {
            let _guard = FlagReset::new(&flag);
            panic!("simulated cancellation");
        });
        assert!(!flag.load(Ordering::SeqCst));
    }

    #[test]
    fn capability_grants_remote_loopback_access_to_all_app_commands() {
        let capability: serde_json::Value =
            serde_json::from_str(include_str!("../capabilities/default.json")).unwrap();
        let permissions: Vec<&str> = capability["permissions"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|v| v.as_str())
            .collect();
        for required in [
            "core:default",
            "opener:default",
            "updater:default",
            "allow-get-boot-status",
            "allow-get-runtime-info",
            "allow-open-data-dir",
            "allow-open-logs-dir",
            "allow-retry-boot",
            "allow-restart-desktop-services",
            "allow-get-update-status",
            "allow-check-for-update",
            "allow-install-update",
            "allow-list-desktop-printers",
            "allow-print-silent",
            "allow-open-cash-drawer",
        ] {
            assert!(
                permissions.contains(&required),
                "capabilities/default.json missing required permission: {required}"
            );
        }
        let remote_urls: Vec<&str> = capability["remote"]["urls"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|v| v.as_str())
            .collect();
        assert!(remote_urls.contains(&"http://127.0.0.1:*/*"));
        assert!(remote_urls.contains(&"http://localhost:*/*"));
    }

    #[test]
    fn runtime_authority_allows_app_commands_only_on_loopback_and_local() {
        let mut context = crate::app_context();
        let authority = context.runtime_authority_mut();
        for url in [
            "http://127.0.0.1:47821/",
            "http://127.0.0.1:47821/inicio",
            "http://127.0.0.1:47821/clientes/nuevo",
            "http://127.0.0.1:47821/prestamos/nuevo?cliente=42",
            "http://localhost:47821/nomina",
        ] {
            let origin = tauri::ipc::Origin::Remote {
                url: url.parse().unwrap(),
            };
            for cmd in [
                "get_boot_status",
                "get_runtime_info",
                "open_data_dir",
                "open_logs_dir",
                "retry_boot",
                "restart_desktop_services",
                "get_update_status",
                "check_for_update",
                "install_update",
                "list_desktop_printers",
                "print_silent",
                "open_cash_drawer",
            ] {
                assert!(
                    authority.resolve_access(cmd, "main", "main", &origin).is_some(),
                    "Expected {cmd} to be allowed by Tauri ACL on {url}"
                );
            }
        }
        for cmd in ["get_boot_status", "get_update_status", "install_update"] {
            assert!(
                authority
                    .resolve_access(cmd, "main", "main", &tauri::ipc::Origin::Local)
                    .is_some(),
                "Expected {cmd} to be allowed locally"
            );
        }
        let untrusted = tauri::ipc::Origin::Remote {
            url: "https://evil.example/inicio".parse().unwrap(),
        };
        assert!(
            authority
                .resolve_access("install_update", "main", "main", &untrusted)
                .is_none(),
            "External origins must remain denied"
        );
    }
}
