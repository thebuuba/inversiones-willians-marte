use crate::job_object::configure_background_command;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const BUNDLE_ARCHIVE: &str = "runtime-bundle.tar.gz";
const BUNDLE_SHA: &str = "runtime-bundle.sha256";

pub fn locate_bundle_archive(resource_dir: &Path) -> Option<(PathBuf, PathBuf)> {
    for base in [resource_dir.join("resources"), resource_dir.to_path_buf()] {
        let archive = base.join(BUNDLE_ARCHIVE);
        let sha = base.join(BUNDLE_SHA);
        if archive.is_file() && sha.is_file() {
            return Some((archive, sha));
        }
    }
    None
}

pub fn parse_bundle_key(sha_contents: &str) -> Result<String, String> {
    let token = sha_contents
        .split_whitespace()
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    if token.len() < 16 || !token.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Huella SHA-256 del paquete local inválida.".to_string());
    }
    Ok(token[..16].to_string())
}

/// Ensures the compressed runtime bundle (PostgreSQL + Backend + Frontend) is extracted once
/// into `<app_data_dir>/runtime/<hash-prefix>/`. Falls back to `resource_dir` if loose dev
/// directories are present instead of a compressed bundle.
pub fn ensure_runtime_extracted(resource_dir: &Path, app_data_dir: &Path) -> Result<PathBuf, String> {
    let Some((archive_path, sha_path)) = locate_bundle_archive(resource_dir) else {
        return Ok(resource_dir.to_path_buf());
    };

    let sha_contents = fs::read_to_string(&sha_path)
        .map_err(|e| format!("No se pudo leer la firma del paquete local: {e}"))?;
    let key = parse_bundle_key(&sha_contents)?;

    let runtime_root = app_data_dir.join("runtime");
    fs::create_dir_all(&runtime_root)
        .map_err(|e| format!("No se pudo crear la carpeta del runtime local: {e}"))?;

    let target_dir = runtime_root.join(&key);
    let ready_marker = target_dir.join(".ready");
    if ready_marker.is_file() {
        return Ok(target_dir);
    }

    let tmp_dir = runtime_root.join(format!("{key}.tmp"));
    let _ = fs::remove_dir_all(&tmp_dir);
    let _ = fs::remove_dir_all(&target_dir);
    fs::create_dir_all(&tmp_dir)
        .map_err(|e| format!("No se pudo preparar carpeta temporal del runtime: {e}"))?;

    let mut cmd = Command::new("tar");
    cmd.arg("-xf").arg(&archive_path).arg("-C").arg(&tmp_dir);
    configure_background_command(&mut cmd);

    let output = cmd
        .output()
        .map_err(|e| format!("No se pudo ejecutar tar para extraer el runtime local: {e}"))?;
    if !output.status.success() {
        let _ = fs::remove_dir_all(&tmp_dir);
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "No se pudo extraer el paquete del sistema local: {}",
            stderr.trim()
        ));
    }

    fs::rename(&tmp_dir, &target_dir)
        .map_err(|e| format!("No se pudo finalizar la instalación local del runtime: {e}"))?;
    fs::write(&ready_marker, &key)
        .map_err(|e| format!("No se pudo registrar el estado del runtime local: {e}"))?;

    // Clean up older extracted runtime versions to save disk space.
    if let Ok(entries) = fs::read_dir(&runtime_root) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path != target_dir {
                let _ = fs::remove_dir_all(&path);
            }
        }
    }

    Ok(target_dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_bundle_key_and_rejects_invalid() {
        let key = parse_bundle_key(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef  runtime-bundle.tar.gz\n",
        )
        .expect("should parse valid sha256");
        assert_eq!(key, "0123456789abcdef");
        assert!(parse_bundle_key("too-short").is_err());
        assert!(parse_bundle_key("zzzzzzzzzzzzzzzz").is_err());
    }

    #[test]
    fn falls_back_to_resource_dir_when_bundle_absent() {
        let dir = std::env::temp_dir().join("iwm_bundle_fallback_test");
        let resolved = ensure_runtime_extracted(&dir, &dir).expect("fallback should succeed");
        assert_eq!(resolved, dir);
    }
}
