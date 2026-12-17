use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;

const SECRETS_FILE: &str = ".desktop-secrets.json";
const JWT_SECRET_HEX_LEN: usize = 64;
const PG_PASSWORD_HEX_LEN: usize = 32;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DesktopSecrets {
    pub jwt_secret: String,
    pub pg_password: String,
}

fn random_hex(byte_len: usize) -> Result<String, String> {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut bytes = vec![0u8; byte_len];
    getrandom::getrandom(&mut bytes)
        .map_err(|e| format!("No se pudieron generar los secretos locales: {e}"))?;
    let mut output = String::with_capacity(byte_len * 2);
    for byte in bytes {
        output.push(HEX[(byte >> 4) as usize] as char);
        output.push(HEX[(byte & 0x0f) as usize] as char);
    }
    Ok(output)
}

fn write_private_file(path: &Path, contents: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("No se pudo crear el directorio de datos: {e}"))?;
    }

    let mut options = OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }

    let mut file = options
        .open(path)
        .map_err(|e| format!("No se pudo abrir el archivo de secretos: {e}"))?;
    file.write_all(contents.as_bytes())
        .map_err(|e| format!("No se pudo escribir el archivo de secretos: {e}"))?;
    file.sync_all()
        .map_err(|e| format!("No se pudo sincronizar el archivo de secretos: {e}"))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600))
            .map_err(|e| format!("No se pudieron ajustar los permisos de los secretos: {e}"))?;
    }

    Ok(())
}

pub fn load_or_create_secrets(data_dir: &Path) -> Result<DesktopSecrets, String> {
    fs::create_dir_all(data_dir)
        .map_err(|e| format!("No se pudo crear el directorio de datos: {e}"))?;
    let path = data_dir.join(SECRETS_FILE);

    if path.exists() {
        let raw = fs::read_to_string(&path)
            .map_err(|e| format!("No se pudo leer el archivo de secretos: {e}"))?;
        let secrets: DesktopSecrets = serde_json::from_str(&raw)
            .map_err(|e| format!("El archivo de secretos locales no es válido: {e}"))?;
        if secrets.jwt_secret.len() != JWT_SECRET_HEX_LEN
            || secrets.pg_password.len() != PG_PASSWORD_HEX_LEN
        {
            return Err("El archivo de secretos locales tiene longitudes inesperadas.".to_string());
        }
        return Ok(secrets);
    }

    let secrets = DesktopSecrets {
        jwt_secret: random_hex(JWT_SECRET_HEX_LEN / 2)?,
        pg_password: random_hex(PG_PASSWORD_HEX_LEN / 2)?,
    };
    let json = serde_json::to_string_pretty(&secrets)
        .map_err(|e| format!("No se pudieron serializar los secretos locales: {e}"))?;
    write_private_file(&path, &json)?;
    Ok(secrets)
}

pub fn build_database_url(port: u16, password: &str, db_name: &str) -> String {
    format!("postgresql://postgres:{password}@127.0.0.1:{port}/{db_name}?sslmode=disable")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("time should move forward")
            .as_nanos();
        std::env::temp_dir().join(format!("iwm-secrets-{label}-{}-{nanos}", std::process::id()))
    }

    #[test]
    fn creates_and_reuses_secrets() {
        let dir = temp_dir("reuse");
        let first = load_or_create_secrets(&dir).expect("secrets should be created");
        assert_eq!(first.jwt_secret.len(), 64);
        assert_eq!(first.pg_password.len(), 32);
        assert!(first.jwt_secret.chars().all(|c| c.is_ascii_hexdigit()));
        assert!(first.pg_password.chars().all(|c| c.is_ascii_hexdigit()));

        let second = load_or_create_secrets(&dir).expect("secrets should be reloaded");
        assert_eq!(first, second);

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(dir.join(SECRETS_FILE))
                .expect("secrets file metadata")
                .permissions()
                .mode()
                & 0o777;
            assert_eq!(mode, 0o600);
        }

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn builds_local_database_url() {
        assert_eq!(
            build_database_url(54321, "abc123", "iwm_local"),
            "postgresql://postgres:abc123@127.0.0.1:54321/iwm_local?sslmode=disable"
        );
    }
}
