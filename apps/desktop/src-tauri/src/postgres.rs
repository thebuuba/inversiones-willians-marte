use crate::job_object::{configure_background_command, ProcessJobGuard};
use std::fs::{self, OpenOptions};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const DATABASE_NAME: &str = "iwm_local";
const START_TIMEOUT: Duration = Duration::from_secs(30);

fn executable_name(base: &str) -> String {
    if cfg!(windows) {
        format!("{base}.exe")
    } else {
        base.to_string()
    }
}

pub fn locate_postgres_bin_dir(resource_dir: &Path) -> Result<PathBuf, String> {
    let candidates = [
        resource_dir.join("resources").join("postgres").join("bin"),
        resource_dir.join("postgres").join("bin"),
    ];
    for candidate in candidates {
        if candidate.is_dir() {
            return Ok(candidate);
        }
    }
    Err(format!(
        "No se encontró el directorio bin de PostgreSQL en los recursos de la aplicación ({}).",
        resource_dir.display()
    ))
}

#[cfg(windows)]
pub fn is_windows_elevated() -> bool {
    use std::ffi::c_void;
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    unsafe {
        let mut token: HANDLE = Default::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return false;
        }
        let mut elevation: TOKEN_ELEVATION = std::mem::zeroed();
        let mut returned: u32 = 0;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            &mut elevation as *mut _ as *mut c_void,
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut returned,
        );
        CloseHandle(token);
        ok != 0 && elevation.TokenIsElevated != 0
    }
}

#[cfg(not(windows))]
pub fn is_windows_elevated() -> bool {
    false
}

fn is_port_open(port: u16) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    TcpStream::connect_timeout(&addr, Duration::from_millis(300)).is_ok()
}

fn open_log_stdio(log_path: &Path) -> Result<Stdio, String> {
    if let Some(parent) = log_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("No se pudo crear el directorio de registros: {e}"))?;
    }
    let file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(log_path)
        .map_err(|e| format!("No se pudo abrir el registro {}: {e}", log_path.display()))?;
    Ok(Stdio::from(file))
}

fn pg_is_ready(bin_dir: &Path, port: u16) -> bool {
    let mut cmd = Command::new(bin_dir.join(executable_name("pg_isready")));
    cmd.arg("-h")
        .arg("127.0.0.1")
        .arg("-p")
        .arg(port.to_string())
        .arg("-U")
        .arg("postgres")
        .arg("-d")
        .arg("postgres")
        .arg("-q")
        .arg("-t")
        .arg("1");
    configure_background_command(&mut cmd);
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    cmd.status().map(|status| status.success()).unwrap_or(false)
}

fn ensure_database(
    bin_dir: &Path,
    port: u16,
    password: &str,
    child: &mut Child,
) -> Result<(), String> {
    let mut cmd = Command::new(bin_dir.join(executable_name("createdb")));
    cmd.arg("-h")
        .arg("127.0.0.1")
        .arg("-p")
        .arg(port.to_string())
        .arg("-U")
        .arg("postgres")
        .arg("-w")
        .arg(DATABASE_NAME);
    cmd.env("PGPASSWORD", password);
    cmd.env("PGCONNECT_TIMEOUT", "5");
    configure_background_command(&mut cmd);
    cmd.stdin(Stdio::null());

    let output = cmd.output().map_err(|e| {
        format!("No se pudo ejecutar createdb para la base local: {e}")
    })?;
    if output.status.success() {
        return Ok(());
    }

    let stderr = String::from_utf8_lossy(&output.stderr);
    let normalized = stderr.to_lowercase();
    if normalized.contains("already exists") || normalized.contains("ya existe") {
        return Ok(());
    }

    let _ = child.kill();
    let _ = child.wait();
    Err(format!(
        "No se pudo crear la base de datos local {DATABASE_NAME}: {}",
        stderr.trim()
    ))
}

fn wait_for_postgres(
    bin_dir: &Path,
    port: u16,
    child: &mut Child,
    log_path: &Path,
) -> Result<(), String> {
    let deadline = Instant::now() + START_TIMEOUT;
    loop {
        if let Some(status) = child
            .try_wait()
            .map_err(|e| format!("No se pudo consultar el proceso de PostgreSQL: {e}"))?
        {
            return Err(format!(
                "PostgreSQL finalizó durante el inicio ({status}). Revise {}.",
                log_path.display()
            ));
        }

        if is_port_open(port) && pg_is_ready(bin_dir, port) {
            return Ok(());
        }

        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            return Err(format!(
                "Tiempo de espera agotado esperando PostgreSQL en 127.0.0.1:{port}. Revise {}.",
                log_path.display()
            ));
        }

        thread::sleep(Duration::from_millis(200));
    }
}

pub struct EmbeddedPostgres {
    bin_dir: PathBuf,
    pgdata: PathBuf,
    child: Option<Child>,
}

impl EmbeddedPostgres {
    pub fn start(
        resource_dir: &Path,
        app_data_dir: &Path,
        port: u16,
        password: &str,
        job_guard: &ProcessJobGuard,
        log_path: &Path,
    ) -> Result<Self, String> {
        if is_windows_elevated() {
            return Err(
                "Inversiones Willians Marte no puede ejecutarse como administrador en Windows. Cierre esta ventana e inicie la aplicación con un usuario sin privilegios elevados."
                    .to_string(),
            );
        }

        let bin_dir = locate_postgres_bin_dir(resource_dir)?;
        let base_dir = app_data_dir.join("postgres");
        let pgdata = base_dir.join("data");
        fs::create_dir_all(&base_dir)
            .map_err(|e| format!("No se pudo crear el directorio de PostgreSQL: {e}"))?;

        if !pgdata.join("PG_VERSION").exists() {
            let password_file = base_dir.join(".pgpass.tmp");
            let init_result = (|| -> Result<(), String> {
                fs::write(&password_file, password)
                    .map_err(|e| format!("No se pudo escribir el archivo temporal de contraseña: {e}"))?;
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    let _ = fs::set_permissions(&password_file, fs::Permissions::from_mode(0o600));
                }

                let mut cmd = Command::new(bin_dir.join(executable_name("initdb")));
                cmd.arg("-D")
                    .arg(&pgdata)
                    .arg("-U")
                    .arg("postgres")
                    .arg("--pwfile")
                    .arg(&password_file)
                    .arg("--auth-host=scram-sha-256")
                    .arg("--auth-local=trust")
                    .arg("-E")
                    .arg("UTF8");
                configure_background_command(&mut cmd);
                cmd.stdin(Stdio::null())
                    .stdout(open_log_stdio(log_path)?)
                    .stderr(open_log_stdio(log_path)?);

                let status = cmd.status().map_err(|e| {
                    format!("No se pudo ejecutar initdb: {e}")
                })?;
                if !status.success() {
                    return Err(format!(
                        "initdb finalizó con error ({status}). Revise {}.",
                        log_path.display()
                    ));
                }
                Ok(())
            })();
            let _ = fs::remove_file(&password_file);
            init_result?;
        }

        let pid_file = pgdata.join("postmaster.pid");
        if pid_file.exists() && !is_port_open(port) {
            let _ = fs::remove_file(&pid_file);
        }

        #[cfg(unix)]
        let pg_run = {
            let dir = base_dir.join("run");
            fs::create_dir_all(&dir)
                .map_err(|e| format!("No se pudo crear el directorio de ejecución de PostgreSQL: {e}"))?;
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = fs::set_permissions(&dir, fs::Permissions::from_mode(0o700));
            }
            dir
        };

        let mut cmd = Command::new(bin_dir.join(executable_name("postgres")));
        cmd.arg("-D")
            .arg(&pgdata)
            .arg("-h")
            .arg("127.0.0.1")
            .arg("-p")
            .arg(port.to_string())
            .arg("-c")
            .arg("listen_addresses=127.0.0.1")
            .arg("-c")
            .arg("log_timezone=UTC")
            .arg("-c")
            .arg("timezone=UTC");
        #[cfg(unix)]
        cmd.arg("-k").arg(&pg_run);
        configure_background_command(&mut cmd);
        cmd.stdin(Stdio::null())
            .stdout(open_log_stdio(log_path)?)
            .stderr(open_log_stdio(log_path)?);

        let mut child = cmd.spawn().map_err(|e| {
            format!("No se pudo iniciar PostgreSQL: {e}")
        })?;

        if let Err(err) = job_guard.assign_child(&child) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(format!(
                "No se pudo asignar PostgreSQL al Job Object: {err}"
            ));
        }

        wait_for_postgres(&bin_dir, port, &mut child, log_path)?;
        ensure_database(&bin_dir, port, password, &mut child)?;

        Ok(Self {
            bin_dir,
            pgdata,
            child: Some(child),
        })
    }

    pub fn stop(&mut self) {
        if self.child.is_none() {
            return;
        }

        let mut cmd = Command::new(self.bin_dir.join(executable_name("pg_ctl")));
        cmd.arg("-D")
            .arg(&self.pgdata)
            .arg("-m")
            .arg("fast")
            .arg("-w")
            .arg("stop");
        configure_background_command(&mut cmd);
        cmd.stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        let _ = cmd.status();

        if let Some(mut child) = self.child.take() {
            let already_exited = matches!(child.try_wait(), Ok(Some(_)));
            if !already_exited {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

impl Drop for EmbeddedPostgres {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_root(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("time should move forward")
            .as_nanos();
        std::env::temp_dir().join(format!("iwm-pg-{label}-{}-{nanos}", std::process::id()))
    }

    #[test]
    fn locates_nested_resources_bin_dir() {
        let root = temp_root("nested");
        let bin = root.join("resources").join("postgres").join("bin");
        fs::create_dir_all(&bin).expect("create bin");
        let located = locate_postgres_bin_dir(&root).expect("bin should be located");
        assert_eq!(located, bin);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn locates_direct_bin_dir() {
        let root = temp_root("direct");
        let bin = root.join("postgres").join("bin");
        fs::create_dir_all(&bin).expect("create bin");
        let located = locate_postgres_bin_dir(&root).expect("bin should be located");
        assert_eq!(located, bin);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn reports_missing_bin_dir() {
        let root = temp_root("missing");
        let result = locate_postgres_bin_dir(&root);
        assert!(result.is_err());
    }
}
