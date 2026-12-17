use crate::job_object::{configure_background_command, ProcessJobGuard};
use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const READY_TIMEOUT: Duration = Duration::from_secs(150);

#[derive(Debug, Clone)]
pub struct RuntimeLaunchConfig {
    pub resource_dir: PathBuf,
    pub app_data_dir: PathBuf,
    pub database_url: String,
    pub jwt_secret: String,
    pub api_port: u16,
    pub web_port: u16,
}

pub struct NodeRuntime {
    child: Option<Child>,
}

fn find_prefixed_binary(dir: &Path, prefix: &str) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = fs::read_dir(dir)
        .ok()?
        .filter_map(|entry| entry.ok())
        .map(|entry| entry.path())
        .filter(|path| path.is_file())
        .filter(|path| {
            path.file_name()
                .and_then(|name| name.to_str())
                .map(|name| name.starts_with(prefix))
                .unwrap_or(false)
        })
        .collect();

    candidates.sort_by_key(|path| {
        let is_exe = path
            .extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| ext.eq_ignore_ascii_case("exe"))
            .unwrap_or(false);
        (!is_exe, path.file_name().map(|name| name.to_os_string()))
    });
    candidates.into_iter().next()
}

fn locate_node_binary(resource_dir: &Path) -> PathBuf {
    let exact_name = if cfg!(windows) {
        "iwm-node.exe"
    } else {
        "iwm-node"
    };

    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            let direct = exe_dir.join(exact_name);
            if direct.is_file() {
                return direct;
            }
            if let Some(found) = find_prefixed_binary(exe_dir, "iwm-node") {
                return found;
            }
            if let Some(found) = find_prefixed_binary(&exe_dir.join("binaries"), "iwm-node") {
                return found;
            }
        }
    }

    if let Some(found) = find_prefixed_binary(&resource_dir.join("binaries"), "iwm-node") {
        return found;
    }
    if let Ok(current_dir) = std::env::current_dir() {
        if let Some(found) = find_prefixed_binary(&current_dir.join("binaries"), "iwm-node") {
            return found;
        }
    }

    PathBuf::from("node")
}

fn locate_launcher(resource_dir: &Path) -> Result<PathBuf, String> {
    let candidates = [
        resource_dir
            .join("resources")
            .join("runtime")
            .join("desktop-launcher.mjs"),
        resource_dir
            .join("runtime")
            .join("desktop-launcher.mjs"),
    ];
    for candidate in candidates {
        if candidate.is_file() {
            return Ok(candidate);
        }
    }
    Err(format!(
        "No se encontró runtime/desktop-launcher.mjs en los recursos de la aplicación ({}).",
        resource_dir.display()
    ))
}

fn resolve_resources_dir(launcher: &Path) -> Result<PathBuf, String> {
    for ancestor in launcher.ancestors().skip(1) {
        if ancestor.join("backend").is_dir() && ancestor.join("frontend").is_dir() {
            return Ok(ancestor.to_path_buf());
        }
    }
    Err(format!(
        "No se encontró el directorio de recursos con backend/ y frontend/ a partir de {}.",
        launcher.display()
    ))
}

fn http_status(port: u16, path: &str) -> Option<u16> {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_millis(500)).ok()?;
    stream.set_read_timeout(Some(Duration::from_millis(10_000))).ok()?;
    stream.set_write_timeout(Some(Duration::from_millis(1000))).ok()?;
    let request = format!(
        "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
    );
    stream.write_all(request.as_bytes()).ok()?;
    stream.flush().ok()?;

    let mut buffer = [0u8; 512];
    let read = stream.read(&mut buffer).ok()?;
    if read == 0 {
        return None;
    }
    let response = String::from_utf8_lossy(&buffer[..read]);
    let line = response.lines().next()?;
    let mut parts = line.split_whitespace();
    let version = parts.next()?;
    if !version.starts_with("HTTP/") {
        return None;
    }
    parts.next()?.parse::<u16>().ok()
}

fn wait_for_http<F>(
    child: &mut Child,
    port: u16,
    path: &str,
    accept: F,
    deadline: Instant,
    log_path: &Path,
) -> Result<(), String>
where
    F: Fn(u16) -> bool,
{
    loop {
        if let Some(status) = child
            .try_wait()
            .map_err(|e| format!("No se pudo consultar el proceso local: {e}"))?
        {
            return Err(format!(
                "El runtime local finalizó antes de tiempo ({status}). Revise {}.",
                log_path.display()
            ));
        }

        if let Some(status) = http_status(port, path) {
            if accept(status) {
                return Ok(());
            }
        }

        if Instant::now() >= deadline {
            return Err(format!(
                "Tiempo de espera agotado esperando http://127.0.0.1:{port}{path}. Revise {}.",
                log_path.display()
            ));
        }

        thread::sleep(Duration::from_millis(250));
    }
}

impl NodeRuntime {
    pub fn start(
        config: &RuntimeLaunchConfig,
        job_guard: &ProcessJobGuard,
    ) -> Result<Self, String> {
        let node_binary = locate_node_binary(&config.resource_dir);
        let launcher = locate_launcher(&config.resource_dir)?;
        let resources_dir = resolve_resources_dir(&launcher)?;
        let logs_dir = config.app_data_dir.join("logs");
        let uploads_dir = config.app_data_dir.join("uploads");
        fs::create_dir_all(&logs_dir)
            .map_err(|e| format!("No se pudo crear el directorio de registros: {e}"))?;
        fs::create_dir_all(&uploads_dir)
            .map_err(|e| format!("No se pudo crear el directorio de archivos: {e}"))?;
        let log_path = logs_dir.join("desktop.log");

        let log = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&log_path)
            .map_err(|e| format!("No se pudo abrir el registro {}: {e}", log_path.display()))?;
        let log_err = log
            .try_clone()
            .map_err(|e| format!("No se pudo preparar el registro {}: {e}", log_path.display()))?;

        let frontend_url = format!("http://127.0.0.1:{}", config.web_port);
        let internal_api_url = format!("http://127.0.0.1:{}/api/v1", config.api_port);

        let mut cmd = Command::new(&node_binary);
        cmd.arg(&launcher);
        cmd.current_dir(&resources_dir);
        cmd.env("IWM_DESKTOP", "true");
        cmd.env("NODE_ENV", "production");
        cmd.env("DATABASE_URL", &config.database_url);
        cmd.env("JWT_SECRET", &config.jwt_secret);
        cmd.env("UPLOADS_DIR", &uploads_dir);
        cmd.env("API_PORT", config.api_port.to_string());
        cmd.env("WEB_PORT", config.web_port.to_string());
        cmd.env("FRONTEND_URL", &frontend_url);
        cmd.env("INTERNAL_API_URL", &internal_api_url);
        cmd.env("IWM_RESOURCES_DIR", &resources_dir);
        cmd.env("IWM_DATA_DIR", &config.app_data_dir);
        configure_background_command(&mut cmd);
        cmd.stdin(Stdio::null())
            .stdout(Stdio::from(log))
            .stderr(Stdio::from(log_err));

        let mut child = cmd.spawn().map_err(|e| {
            format!(
                "No se pudo iniciar el runtime local con {}: {e}",
                node_binary.display()
            )
        })?;

        if let Err(err) = job_guard.assign_child(&child) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(format!(
                "No se pudo asignar el runtime local al Job Object: {err}"
            ));
        }

        let deadline = Instant::now() + READY_TIMEOUT;
        let readiness = (|| -> Result<(), String> {
            wait_for_http(
                &mut child,
                config.api_port,
                "/api/v1/health",
                |status| status == 200,
                deadline,
                &log_path,
            )?;
            wait_for_http(
                &mut child,
                config.web_port,
                "/login",
                |status| status < 500,
                deadline,
                &log_path,
            )?;
            Ok(())
        })();

        if let Err(err) = readiness {
            let _ = child.kill();
            let _ = child.wait();
            return Err(err);
        }

        Ok(Self { child: Some(child) })
    }

    pub fn stop(&mut self) {
        #[cfg(windows)]
        {
            if let Some(mut child) = self.child.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }

        #[cfg(unix)]
        {
            if let Some(mut child) = self.child.take() {
                let mut exited = matches!(child.try_wait(), Ok(Some(_)));
                if !exited {
                    let pid = child.id() as i32;
                    unsafe {
                        libc::kill(-pid, libc::SIGTERM);
                    }
                    let deadline = Instant::now() + Duration::from_secs(5);
                    while !exited && Instant::now() < deadline {
                        match child.try_wait() {
                            Ok(Some(_)) => exited = true,
                            _ => thread::sleep(Duration::from_millis(100)),
                        }
                    }
                    if !exited {
                        unsafe {
                            libc::kill(-pid, libc::SIGKILL);
                        }
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                }
            }
        }

        #[cfg(not(any(windows, unix)))]
        {
            if let Some(mut child) = self.child.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

impl Drop for NodeRuntime {
    fn drop(&mut self) {
        self.stop();
    }
}
