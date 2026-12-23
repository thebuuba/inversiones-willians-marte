mod bundle;
mod job_object;
mod ports;
mod postgres;
mod printer;
mod secrets;
mod sidecar;
mod updater;

use job_object::ProcessJobGuard;
use ports::{allocate_loopback_ports, DesktopPorts};
use postgres::EmbeddedPostgres;
use secrets::{build_database_url, load_or_create_secrets};
use sidecar::{NodeRuntime, RuntimeLaunchConfig};
use serde::Serialize;
use std::fs;
use std::io::Write;
use std::time::Instant;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};
use tauri_plugin_opener::OpenerExt;

const BOOT_STATUS_EVENT: &str = "desktop://boot-status";

#[derive(Debug, Clone, Serialize)]
pub struct BootStatus {
    pub phase: String,
    pub message: String,
    pub progress: u8,
    pub web_url: Option<String>,
    pub api_url: Option<String>,
    pub error: Option<String>,
    pub ready: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct RuntimeInfo {
    pub version: String,
    pub phase: String,
    pub message: String,
    pub ready: bool,
    pub web_url: Option<String>,
    pub api_url: Option<String>,
    pub pg_port: Option<u16>,
    pub api_port: Option<u16>,
    pub web_port: Option<u16>,
    pub data_dir: String,
    pub logs_dir: String,
    pub log_file: String,
}

struct Services {
    node: Option<NodeRuntime>,
    postgres: Option<EmbeddedPostgres>,
    job_guard: Option<Arc<ProcessJobGuard>>,
    ports: Option<DesktopPorts>,
}

impl Services {
    fn empty() -> Self {
        Self {
            node: None,
            postgres: None,
            job_guard: None,
            ports: None,
        }
    }
}

pub(crate) struct DesktopState {
    status: Mutex<BootStatus>,
    services: Mutex<Services>,
    generation: AtomicU64,
    boot_lock: Mutex<()>,
}

impl DesktopState {
    fn new() -> Self {
        Self {
            status: Mutex::new(BootStatus {
                phase: "starting".to_string(),
                message: "Iniciando Inversiones Willians Marte...".to_string(),
                progress: 0,
                web_url: None,
                api_url: None,
                error: None,
                ready: false,
            }),
            services: Mutex::new(Services::empty()),
            generation: AtomicU64::new(0),
            boot_lock: Mutex::new(()),
        }
    }
}

fn publish_status(app: &AppHandle, generation: u64, status: BootStatus) {
    let state = app.state::<DesktopState>();
    if state.generation.load(Ordering::SeqCst) != generation {
        return;
    }
    {
        let mut current = state
            .status
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *current = status.clone();
    }
    let _ = app.emit(BOOT_STATUS_EVENT, status);
}

fn is_current_generation(app: &AppHandle, generation: u64) -> bool {
    app.state::<DesktopState>()
        .generation
        .load(Ordering::SeqCst)
        == generation
}

pub(crate) fn shutdown_services(state: &DesktopState) {
    let (node, postgres, job_guard) = {
        let mut services = state
            .services
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let node = services.node.take();
        let postgres = services.postgres.take();
        let job_guard = services.job_guard.take();
        services.ports = None;
        (node, postgres, job_guard)
    };

    if let Some(mut node) = node {
        node.stop();
    }
    if let Some(mut postgres) = postgres {
        postgres.stop();
    }
    drop(job_guard);
}

fn boot_sequence(app: &AppHandle, generation: u64) -> Result<(), String> {
    let boot_started = Instant::now();
    if !is_current_generation(app, generation) {
        return Ok(());
    }

    publish_status(
        app,
        generation,
        BootStatus {
            phase: "ports".to_string(),
            message: "Iniciando...".to_string(),
            progress: 12,
            web_url: None,
            api_url: None,
            error: None,
            ready: false,
        },
    );

    let ports = allocate_loopback_ports()?;
    if !is_current_generation(app, generation) {
        return Ok(());
    }

    let resource_dir = app
        .path()
        .resource_dir()
        .map_err(|e| format!("No se pudo resolver el directorio de recursos: {e}"))?;
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("No se pudo resolver el directorio de datos: {e}"))?;
    fs::create_dir_all(&app_data_dir)
        .map_err(|e| format!("No se pudo crear el directorio de datos: {e}"))?;
    let logs_dir = app_data_dir.join("logs");
    fs::create_dir_all(&logs_dir)
        .map_err(|e| format!("No se pudo crear el directorio de registros: {e}"))?;
    let log_path = logs_dir.join("desktop.log");

    let secrets = load_or_create_secrets(&app_data_dir)?;
    let database_url = build_database_url(ports.pg_port, &secrets.pg_password, "iwm_local");
    let job_guard = Arc::new(ProcessJobGuard::new()?);

    publish_status(
        app,
        generation,
        BootStatus {
            phase: "extract".to_string(),
            message: "Preparando la aplicación...".to_string(),
            progress: 24,
            web_url: None,
            api_url: None,
            error: None,
            ready: false,
        },
    );
    let extract_started = Instant::now();
    let runtime_dir = bundle::ensure_runtime_extracted(&resource_dir, &app_data_dir)?;
    let extract_ms = extract_started.elapsed().as_millis();
    if !is_current_generation(app, generation) {
        return Ok(());
    }

    {
        let state = app.state::<DesktopState>();
        let mut services = state
            .services
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        services.job_guard = Some(Arc::clone(&job_guard));
        services.ports = Some(ports);
    }

    publish_status(
        app,
        generation,
        BootStatus {
            phase: "postgres".to_string(),
            message: "Preparando tu oficina...".to_string(),
            progress: 48,
            web_url: None,
            api_url: None,
            error: None,
            ready: false,
        },
    );

    let bundle_key = fs::read_to_string(runtime_dir.join(".ready")).ok()
        .map(|key| key.trim().to_string()).filter(|key| !key.is_empty());
    let config = RuntimeLaunchConfig {
        resource_dir: runtime_dir.clone(),
        app_data_dir: app_data_dir.clone(),
        database_url,
        jwt_secret: secrets.jwt_secret,
        api_port: ports.api_port,
        bundle_key,
    };
    let services_started = Instant::now();
    let launch_barrier = std::sync::Barrier::new(3);
    let (postgres_result, node_result) = std::thread::scope(|scope| {
        let barrier = &launch_barrier;
        let pg = scope.spawn(|| {
            barrier.wait();
            let result = EmbeddedPostgres::start(&runtime_dir, &app_data_dir, ports.pg_port,
                &secrets.pg_password, job_guard.as_ref(), &log_path);
            (result, services_started.elapsed().as_millis())
        });
        let node = scope.spawn(|| {
            barrier.wait();
            NodeRuntime::spawn_only(&config, job_guard.as_ref())
        });
        barrier.wait();
        (pg.join().unwrap_or_else(|_| (Err("El inicio de PostgreSQL fallo.".into()), 0)),
         node.join().unwrap_or_else(|_| Err("El inicio del runtime fallo.".into())))
    });
    // Keep both RAII results alive until both threads joined, then propagate errors.
    let (postgres_result, postgres_ms) = postgres_result;
    let postgres = postgres_result?;
    let mut node = node_result?;
    node.wait_until_ready(&config)?;
    let node_ms = services_started.elapsed().as_millis();
    if let Ok(mut log) = fs::OpenOptions::new().create(true).append(true).open(&log_path) {
        let _ = writeln!(log, "[boot] extract={}ms postgres={}ms node={}ms total={}ms",
            extract_ms, postgres_ms, node_ms, boot_started.elapsed().as_millis());
    }
    if !is_current_generation(app, generation) {
        return Ok(());
    }
    {
        let state = app.state::<DesktopState>();
        let mut services = state.services.lock().unwrap_or_else(|p| p.into_inner());
        services.postgres = Some(postgres);
    }
    if !is_current_generation(app, generation) {
        drop(node);
        return Ok(());
    }
    {
        let state = app.state::<DesktopState>();
        let mut services = state
            .services
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        services.node = Some(node);
    }

    let web_url = format!("http://127.0.0.1:{}", ports.web_port);
    let api_url = format!("http://127.0.0.1:{}/api/v1", ports.api_port);
    publish_status(
        app,
        generation,
        BootStatus {
            phase: "ready".to_string(),
            message: "Todo listo. Abriendo tu espacio...".to_string(),
            progress: 100,
            web_url: Some(web_url.clone()),
            api_url: Some(api_url.clone()),
            error: None,
            ready: true,
        },
    );

    if let Some(window) = app.get_webview_window("main") {
        let url = tauri::Url::parse(&format!("{web_url}/inicio"))
            .map_err(|e| format!("No se pudo interpretar la URL local: {e}"))?;
        window
            .navigate(url)
            .map_err(|e| format!("No se pudo abrir la aplicación local: {e}"))?;
    }

    Ok(())
}

pub(crate) fn request_boot(app: AppHandle) {
    let state = app.state::<DesktopState>();
    let generation = state.generation.fetch_add(1, Ordering::SeqCst) + 1;

    let initial = BootStatus {
        phase: "ports".to_string(),
        message: "Preparando el inicio...".to_string(),
        progress: 5,
        web_url: None,
        api_url: None,
        error: None,
        ready: false,
    };
    {
        let mut status = state
            .status
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *status = initial.clone();
    }
    let _ = app.emit(BOOT_STATUS_EVENT, initial);

    std::thread::spawn(move || {
        let state = app.state::<DesktopState>();
        let _boot_guard = state
            .boot_lock
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());

        // Recheck under the same lock used by the installer: a restart command
        // may have passed its busy check just before an update began.
        if app.state::<updater::UpdateState>().is_installing() {
            return;
        }

        if state.generation.load(Ordering::SeqCst) != generation {
            return;
        }

        shutdown_services(&state);
        if state.generation.load(Ordering::SeqCst) != generation {
            return;
        }

        if let Err(error) = boot_sequence(&app, generation) {
            shutdown_services(&state);
            if state.generation.load(Ordering::SeqCst) == generation {
                publish_status(
                    &app,
                    generation,
                    BootStatus {
                        phase: "error".to_string(),
                        message: "No pudimos completar el inicio.".to_string(),
                        progress: 0,
                        web_url: None,
                        api_url: None,
                        error: Some(error),
                        ready: false,
                    },
                );
            }
        }
    });
}

#[tauri::command]
fn get_boot_status(state: State<'_, DesktopState>) -> BootStatus {
    state
        .status
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone()
}

#[tauri::command]
fn get_runtime_info(
    app: AppHandle,
    state: State<'_, DesktopState>,
) -> Result<RuntimeInfo, String> {
    let status = state
        .status
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone();
    let ports = state
        .services
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .ports;
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("No se pudo resolver el directorio de datos: {e}"))?;
    let logs_dir = app_data_dir.join("logs");

    Ok(RuntimeInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        phase: status.phase,
        message: status.message,
        ready: status.ready,
        web_url: status.web_url,
        api_url: status.api_url,
        pg_port: ports.map(|value| value.pg_port),
        api_port: ports.map(|value| value.api_port),
        web_port: ports.map(|value| value.web_port),
        data_dir: app_data_dir.to_string_lossy().into_owned(),
        log_file: logs_dir.join("desktop.log").to_string_lossy().into_owned(),
        logs_dir: logs_dir.to_string_lossy().into_owned(),
    })
}

fn open_directory(app: &AppHandle, dir: &std::path::Path) -> Result<(), String> {
    fs::create_dir_all(dir)
        .map_err(|e| format!("No se pudo crear el directorio {}: {e}", dir.display()))?;
    app.opener()
        .open_path(dir.to_string_lossy().into_owned(), None::<&str>)
        .map_err(|e| format!("No se pudo abrir el directorio {}: {e}", dir.display()))
}

#[tauri::command]
fn open_data_dir(app: AppHandle) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("No se pudo resolver el directorio de datos: {e}"))?;
    open_directory(&app, &dir)
}

#[tauri::command]
fn open_logs_dir(app: AppHandle) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("No se pudo resolver el directorio de datos: {e}"))?
        .join("logs");
    open_directory(&app, &dir)
}

#[tauri::command]
fn retry_boot(app: AppHandle) -> BootStatus {
    if !app.state::<updater::UpdateState>().is_busy() {
        request_boot(app.clone());
    }
    app.state::<DesktopState>()
        .status
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone()
}

#[tauri::command]
fn restart_desktop_services(app: AppHandle) -> BootStatus {
    retry_boot(app)
}

pub(crate) fn app_context() -> tauri::Context<tauri::Wry> {
    tauri::generate_context!()
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(DesktopState::new())
        .manage(updater::UpdateState::new())
        .invoke_handler(tauri::generate_handler![
            get_boot_status,
            get_runtime_info,
            open_data_dir,
            open_logs_dir,
            retry_boot,
            restart_desktop_services,
            updater::get_update_status,
            updater::check_for_update,
            updater::install_update,
            printer::list_desktop_printers,
            printer::print_silent,
            printer::open_cash_drawer
        ])
        .setup(|app| {
            request_boot(app.handle().clone());
            updater::start_background_update_loop(app.handle().clone());
            Ok(())
        })
        .build(app_context())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            if let RunEvent::Exit = event {
                let state = app_handle.state::<DesktopState>();
                state.generation.fetch_add(1, Ordering::SeqCst);
                shutdown_services(&state);
            }
        });
}
