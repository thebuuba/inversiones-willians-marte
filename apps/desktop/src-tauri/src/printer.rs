use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const MAX_PRINT_PAYLOAD_BYTES: usize = 25 * 1024 * 1024;
const MAX_PRINTER_NAME_LEN: usize = 256;
const MAX_JOB_TITLE_CHARS: usize = 120;
const DEFAULT_JOB_TITLE: &str = "Recibo IWM";
const NO_DEFAULT_PRINTER_ERROR: &str =
    "NO_DEFAULT_PRINTER: No hay una impresora predeterminada configurada en este equipo.";
const PDF_MAGIC: &[u8] = b"%PDF-";
const PNG_MAGIC: &[u8] = &[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];

/// Universal ESC/POS cash drawer kick sequence (pin 2 and pin 5 RJ11 drawers).
const DRAWER_KICK: &[u8] = &[0x1B, 0x70, 0x00, 0x19, 0xFA, 0x1B, 0x70, 0x01, 0x19, 0xFA];

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopPrinter {
    pub name: String,
    pub is_default: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SilentPrintRequest {
    pub format: String, // "pdf" | "png"
    pub data_base64: String,
    pub printer_name: Option<String>,
    pub job_title: Option<String>,
    pub paper_width_mm: Option<f64>,
    pub paper_height_mm: Option<f64>,
    pub landscape: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SilentPrintResult {
    pub printer: String,
    pub job_id: Option<String>,
}

struct TempFileGuard {
    path: PathBuf,
}

impl TempFileGuard {
    fn create(app: &AppHandle, ext: &str, bytes: &[u8]) -> Result<Self, String> {
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("No se pudo resolver el directorio de datos: {e}"))?
            .join("print-jobs");
        Self::create_in_dir(&dir, ext, bytes)
    }

    fn create_in_dir(dir: &Path, ext: &str, bytes: &[u8]) -> Result<Self, String> {
        fs::create_dir_all(dir)
            .map_err(|e| format!("No se pudo crear el directorio temporal de impresión: {e}"))?;
        let epoch_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let mut random_bytes = [0u8; 8];
        getrandom::getrandom(&mut random_bytes)
            .map_err(|e| format!("No se pudo generar un identificador temporal seguro: {e}"))?;
        let path = dir.join(format!("iwm-{epoch_ms}-{}.{ext}", bytes_to_hex(&random_bytes)));

        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .map_err(|e| format!("No se pudo crear el archivo temporal de impresión: {e}"))?;
        let guard = Self { path };
        file.write_all(bytes)
            .map_err(|e| format!("No se pudo escribir el archivo temporal de impresión: {e}"))?;
        file.flush()
            .map_err(|e| format!("No se pudo finalizar el archivo temporal de impresión: {e}"))?;
        Ok(guard)
    }

    fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for TempFileGuard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}

fn bytes_to_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0F) as usize] as char);
    }
    out
}

fn base64_value(byte: u8) -> Option<u8> {
    match byte {
        b'A'..=b'Z' => Some(byte - b'A'),
        b'a'..=b'z' => Some(byte - b'a' + 26),
        b'0'..=b'9' => Some(byte - b'0' + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}

/// Pure-Rust RFC 4648 base64 decoder (ignores ASCII whitespace, validates padding, caps at 25 MB).
pub(crate) fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let initial_cap = ((input.len() / 4).saturating_mul(3)).min(1024 * 1024);
    let mut out = Vec::with_capacity(initial_cap);
    let mut quad = [0u8; 4];
    let mut quad_len = 0usize;
    let mut pad_count = 0usize;
    let mut seen_pad = false;

    for b in input.bytes() {
        if b.is_ascii_whitespace() {
            continue;
        }
        if seen_pad {
            return Err("Datos base64 inválidos: caracteres después del relleno '='.".to_string());
        }
        if b == b'=' {
            if quad_len < 2 {
                return Err("Datos base64 inválidos: relleno '=' inesperado.".to_string());
            }
            quad[quad_len] = 0;
            quad_len += 1;
            pad_count += 1;
        } else {
            if pad_count > 0 {
                return Err("Datos base64 inválidos: datos después del relleno '='.".to_string());
            }
            let val = base64_value(b)
                .ok_or_else(|| "Datos base64 inválidos: carácter no permitido.".to_string())?;
            quad[quad_len] = val;
            quad_len += 1;
        }

        if quad_len == 4 {
            match pad_count {
                0 => {
                    if out.len() + 3 > MAX_PRINT_PAYLOAD_BYTES {
                        return Err(
                            "El archivo de impresión supera el límite máximo de 25 MB."
                                .to_string(),
                        );
                    }
                    out.push((quad[0] << 2) | (quad[1] >> 4));
                    out.push(((quad[1] & 0x0F) << 4) | (quad[2] >> 2));
                    out.push(((quad[2] & 0x03) << 6) | quad[3]);
                }
                1 => {
                    if (quad[2] & 0x03) != 0 {
                        return Err(
                            "Datos base64 inválidos: bits de relleno no son cero.".to_string(),
                        );
                    }
                    if out.len() + 2 > MAX_PRINT_PAYLOAD_BYTES {
                        return Err(
                            "El archivo de impresión supera el límite máximo de 25 MB."
                                .to_string(),
                        );
                    }
                    out.push((quad[0] << 2) | (quad[1] >> 4));
                    out.push(((quad[1] & 0x0F) << 4) | (quad[2] >> 2));
                    seen_pad = true;
                }
                2 => {
                    if (quad[1] & 0x0F) != 0 {
                        return Err(
                            "Datos base64 inválidos: bits de relleno no son cero.".to_string(),
                        );
                    }
                    if out.len() + 1 > MAX_PRINT_PAYLOAD_BYTES {
                        return Err(
                            "El archivo de impresión supera el límite máximo de 25 MB."
                                .to_string(),
                        );
                    }
                    out.push((quad[0] << 2) | (quad[1] >> 4));
                    seen_pad = true;
                }
                _ => {
                    return Err("Datos base64 inválidos: relleno excesivo.".to_string());
                }
            }
            quad_len = 0;
            pad_count = 0;
        }
    }

    if quad_len != 0 {
        return Err("Datos base64 incompletos.".to_string());
    }

    Ok(out)
}

pub(crate) fn sanitize_printer_name(raw: Option<&str>) -> Result<Option<String>, String> {
    let Some(raw) = raw else {
        return Ok(None);
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if trimmed.starts_with('-') {
        return Err(
            "Nombre de impresora inválido: no puede comenzar con guión ('-').".to_string(),
        );
    }
    if trimmed.chars().any(|c| c.is_control()) {
        return Err(
            "Nombre de impresora inválido: contiene caracteres de control.".to_string(),
        );
    }
    if trimmed.len() > MAX_PRINTER_NAME_LEN {
        return Err(
            "Nombre de impresora inválido: excede la longitud máxima permitida.".to_string(),
        );
    }
    Ok(Some(trimmed.to_string()))
}

pub(crate) fn sanitize_job_title(raw: Option<&str>) -> String {
    let Some(raw) = raw else {
        return DEFAULT_JOB_TITLE.to_string();
    };
    let cleaned: String = raw.chars().filter(|c| !c.is_control()).collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        return DEFAULT_JOB_TITLE.to_string();
    }
    let truncated: String = trimmed.chars().take(MAX_JOB_TITLE_CHARS).collect();
    let result = truncated.trim();
    if result.is_empty() {
        DEFAULT_JOB_TITLE.to_string()
    } else {
        result.to_string()
    }
}

fn normalize_format(raw: &str) -> Result<&'static str, String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "pdf" => Ok("pdf"),
        "png" => Ok("png"),
        other => Err(format!("Formato de impresión no soportado: '{other}'.")),
    }
}

pub(crate) fn validate_payload_magic(format: &str, bytes: &[u8]) -> Result<(), String> {
    match format {
        "pdf" => {
            if bytes.starts_with(PDF_MAGIC) {
                Ok(())
            } else {
                Err("El contenido PDF no es válido (cabecera %PDF- ausente).".to_string())
            }
        }
        "png" => {
            if bytes.starts_with(PNG_MAGIC) {
                Ok(())
            } else {
                Err("El contenido PNG no es válido (firma PNG ausente).".to_string())
            }
        }
        other => Err(format!("Formato de impresión no soportado: '{other}'.")),
    }
}

fn sort_printers(printers: &mut [DesktopPrinter]) {
    printers.sort_by(|a, b| {
        b.is_default
            .cmp(&a.is_default)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.name.cmp(&b.name))
    });
}

#[cfg(any(unix, test))]
pub(crate) fn parse_lpstat_names(stdout: &str) -> Vec<String> {
    let mut names = Vec::new();
    for line in stdout.lines() {
        let trimmed = line.trim();
        if !trimmed.is_empty() && !names.iter().any(|n| n == trimmed) {
            names.push(trimmed.to_string());
        }
    }
    names
}

#[cfg(any(unix, test))]
pub(crate) fn parse_lpstat_default(stdout: &str, known_names: &[String]) -> Option<String> {
    for line in stdout.lines() {
        let trimmed = line.trim();
        let Some((_, tail)) = trimmed.rsplit_once(':') else {
            continue;
        };
        let candidate = tail.trim();
        if candidate.is_empty() {
            continue;
        }
        if let Some(matched) = known_names.iter().find(|name| name.as_str() == candidate) {
            return Some(matched.clone());
        }
        let is_valid_queue_token = !candidate.starts_with('-')
            && !candidate
                .chars()
                .any(|c| c.is_whitespace() || c.is_control() || matches!(c, '/' | '#' | ':'))
            && candidate
                .chars()
                .all(|c| c.is_alphanumeric() || matches!(c, '_' | '-' | '.' | '@'));
        if known_names.is_empty() && is_valid_queue_token {
            return Some(candidate.to_string());
        }
    }
    None
}

#[cfg(any(unix, test))]
pub(crate) fn parse_lpstat_printers(
    lpstat_e_stdout: &str,
    lpstat_d_stdout: &str,
) -> Vec<DesktopPrinter> {
    let names = parse_lpstat_names(lpstat_e_stdout);
    let default_name = parse_lpstat_default(lpstat_d_stdout, &names);
    let mut printers: Vec<DesktopPrinter> = names
        .into_iter()
        .map(|name| DesktopPrinter {
            is_default: default_name.as_deref() == Some(name.as_str()),
            name,
        })
        .collect();
    sort_printers(&mut printers);
    printers
}

#[cfg(any(unix, test))]
pub(crate) fn parse_lp_job_id(stdout: &str) -> Option<String> {
    let before_paren = stdout.split('(').next().unwrap_or(stdout);
    before_paren
        .split_whitespace()
        .find(|token| {
            token
                .rsplit_once('-')
                .map(|(queue, num)| {
                    !queue.is_empty() && !num.is_empty() && num.bytes().all(|b| b.is_ascii_digit())
                })
                .unwrap_or(false)
        })
        .map(|s| s.to_string())
}

#[cfg(any(windows, test))]
pub(crate) fn parse_windows_printers_json(json: &str) -> Result<Vec<DesktopPrinter>, String> {
    let trimmed = json.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let value: serde_json::Value = serde_json::from_str(trimmed)
        .map_err(|e| format!("No se pudo interpretar la lista de impresoras: {e}"))?;
    let items: Vec<&serde_json::Value> = match &value {
        serde_json::Value::Array(arr) => arr.iter().collect(),
        obj @ serde_json::Value::Object(_) => vec![obj],
        serde_json::Value::Null => Vec::new(),
        _ => {
            return Err(
                "La respuesta de impresoras de Windows tiene un formato inesperado.".to_string(),
            )
        }
    };
    let mut printers = Vec::new();
    for item in items {
        let Some(name) = item.get("Name").and_then(|v| v.as_str()) else {
            continue;
        };
        let name = name.trim();
        if name.is_empty() {
            continue;
        }
        let is_default = item
            .get("Default")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        printers.push(DesktopPrinter {
            name: name.to_string(),
            is_default,
        });
    }
    sort_printers(&mut printers);
    Ok(printers)
}

#[cfg(unix)]
fn unix_list_printers() -> Result<Vec<DesktopPrinter>, String> {
    let e_out = Command::new("lpstat")
        .arg("-e")
        .output()
        .map_err(|e| format!("No se pudo consultar impresoras con lpstat: {e}"))?;
    let e_stdout = if e_out.status.success() {
        String::from_utf8_lossy(&e_out.stdout).into_owned()
    } else {
        String::new()
    };

    let d_stdout = Command::new("lpstat")
        .arg("-d")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .unwrap_or_default();

    Ok(parse_lpstat_printers(&e_stdout, &d_stdout))
}

#[cfg(unix)]
fn unix_resolve_printer(requested: Option<String>) -> Result<String, String> {
    if let Some(name) = requested {
        return Ok(name);
    }
    let e_stdout = Command::new("lpstat")
        .arg("-e")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .unwrap_or_default();
    let known_names = parse_lpstat_names(&e_stdout);

    let d_stdout = Command::new("lpstat")
        .arg("-d")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .unwrap_or_default();

    parse_lpstat_default(&d_stdout, &known_names)
        .ok_or_else(|| NO_DEFAULT_PRINTER_ERROR.to_string())
}

#[cfg(unix)]
fn unix_print_file(
    path: &Path,
    target_printer: &str,
    job_title: &str,
) -> Result<SilentPrintResult, String> {
    let output = Command::new("lp")
        .args(["-d", target_printer, "-t", job_title, "--"])
        .arg(path)
        .output()
        .map_err(|e| format!("No se pudo enviar el trabajo a CUPS (lp): {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let detail = if stderr.is_empty() {
            format!("código de salida {:?}", output.status.code())
        } else {
            stderr
        };
        return Err(format!(
            "No se pudo imprimir en '{target_printer}': {detail}"
        ));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    Ok(SilentPrintResult {
        printer: target_printer.to_string(),
        job_id: parse_lp_job_id(&stdout),
    })
}

#[cfg(unix)]
fn unix_open_cash_drawer(requested: Option<String>) -> Result<String, String> {
    use std::process::Stdio;

    let target_printer = unix_resolve_printer(requested)?;
    let mut child = Command::new("lp")
        .args(["-d", &target_printer, "-o", "raw", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("No se pudo enviar la señal de gaveta a CUPS (lp): {e}"))?;

    let write_err = child.stdin.take().and_then(|mut stdin| {
        stdin.write_all(DRAWER_KICK).err().map(|e| e.to_string())
    });

    let output = child
        .wait_with_output()
        .map_err(|e| format!("Error esperando respuesta de CUPS (lp): {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let detail = if !stderr.is_empty() {
            stderr
        } else if let Some(err) = write_err {
            err
        } else {
            format!("código de salida {:?}", output.status.code())
        };
        return Err(format!(
            "No se pudo abrir la gaveta en '{target_printer}': {detail}"
        ));
    }

    if let Some(err) = write_err {
        return Err(format!(
            "No se pudo enviar los bytes de apertura de gaveta a '{target_printer}': {err}"
        ));
    }

    Ok(target_printer)
}

#[cfg(windows)]
fn hidden_powershell() -> Command {
    use std::os::windows::process::CommandExt;

    let mut cmd = Command::new("powershell.exe");
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass"]);
    cmd
}

#[cfg(windows)]
fn windows_list_printers() -> Result<Vec<DesktopPrinter>, String> {
    let script = "$p = @(Get-CimInstance Win32_Printer | Select-Object Name, Default); \
                  if ($p.Count -eq 0) { '[]' } else { ConvertTo-Json -InputObject $p -Compress }";
    let output = hidden_powershell()
        .args(["-Command", script])
        .output()
        .map_err(|e| format!("No se pudo consultar impresoras en Windows: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(format!(
            "Error al listar impresoras en Windows: {}",
            if stderr.is_empty() {
                "PowerShell devolvió un error."
            } else {
                &stderr
            }
        ));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    parse_windows_printers_json(&stdout)
}

#[cfg(windows)]
fn windows_resolve_printer(requested: Option<String>) -> Result<String, String> {
    if let Some(name) = requested {
        return Ok(name);
    }
    let printers = windows_list_printers()?;
    printers
        .into_iter()
        .find(|p| p.is_default)
        .map(|p| p.name)
        .ok_or_else(|| NO_DEFAULT_PRINTER_ERROR.to_string())
}

#[cfg(windows)]
fn windows_print_png(
    path: &Path,
    target_printer: &str,
    job_title: &str,
    paper_width_mm: Option<f64>,
    paper_height_mm: Option<f64>,
    landscape: bool,
) -> Result<SilentPrintResult, String> {
    let script = r#"
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$img = [System.Drawing.Image]::FromFile($env:IWM_PRINT_FILE)
$doc = New-Object System.Drawing.Printing.PrintDocument
try {
    $doc.DocumentName = $env:IWM_PRINT_TITLE
    $doc.PrinterSettings.PrinterName = $env:IWM_PRINT_PRINTER
    if (-not $doc.PrinterSettings.IsValid) {
        throw "La impresora seleccionada no es valida o no esta disponible: $($env:IWM_PRINT_PRINTER)"
    }
    $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController
    $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
    $doc.DefaultPageSettings.Landscape = ($env:IWM_PRINT_LANDSCAPE -eq '1')

    $wMm = 0.0
    $hMm = 0.0
    $hasW = [double]::TryParse($env:IWM_PRINT_WIDTH_MM, [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$wMm)
    $hasH = [double]::TryParse($env:IWM_PRINT_HEIGHT_MM, [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$hMm)
    if ($hasW -and $hasH -and $wMm -gt 0 -and $hMm -gt 0) {
        try {
            $wHundredths = [int][Math]::Round($wMm * 100.0 / 25.4)
            $hHundredths = [int][Math]::Round($hMm * 100.0 / 25.4)
            $doc.DefaultPageSettings.PaperSize = New-Object System.Drawing.Printing.PaperSize('IWM', $wHundredths, $hHundredths)
        } catch {
            # Some printer drivers reject custom PaperSize; proceed with driver default.
        }
    }

    $state = @{ yOffset = 0.0 }
    $doc.add_PrintPage({
        param($sender, $e)
        $targetWidth = [double]$e.PageBounds.Width
        $targetHeight = [double]$e.PageBounds.Height
        if ($targetWidth -le 0 -or $targetHeight -le 0 -or $img.Width -le 0 -or $img.Height -le 0) {
            $e.HasMorePages = $false
            return
        }

        $scale = $targetWidth / [double]$img.Width
        $sliceSrcHeight = $targetHeight / $scale
        $remaining = [double]$img.Height - $state.yOffset
        $drawSrcHeight = [Math]::Min($remaining, $sliceSrcHeight)
        $drawDstHeight = $drawSrcHeight * $scale

        $e.Graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $e.Graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $e.Graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

        $srcRect = New-Object System.Drawing.RectangleF(0, [single]$state.yOffset, [single]$img.Width, [single]$drawSrcHeight)
        $dstRect = New-Object System.Drawing.RectangleF(0, 0, [single]$targetWidth, [single]$drawDstHeight)
        $e.Graphics.DrawImage($img, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)

        $state.yOffset += $drawSrcHeight
        $e.HasMorePages = (($state.yOffset + 1.0) -lt [double]$img.Height)
    })

    $doc.Print()
} finally {
    $doc.Dispose()
    $img.Dispose()
}
"#;

    let width_env = paper_width_mm
        .filter(|v| v.is_finite() && *v > 0.0)
        .map(|v| v.to_string())
        .unwrap_or_default();
    let height_env = paper_height_mm
        .filter(|v| v.is_finite() && *v > 0.0)
        .map(|v| v.to_string())
        .unwrap_or_default();

    let output = hidden_powershell()
        .env("IWM_PRINT_FILE", path)
        .env("IWM_PRINT_PRINTER", target_printer)
        .env("IWM_PRINT_TITLE", job_title)
        .env("IWM_PRINT_LANDSCAPE", if landscape { "1" } else { "0" })
        .env("IWM_PRINT_WIDTH_MM", width_env)
        .env("IWM_PRINT_HEIGHT_MM", height_env)
        .args(["-Command", script])
        .output()
        .map_err(|e| format!("No se pudo iniciar la impresión silenciosa en Windows: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let detail = if stderr.is_empty() {
            format!("código de salida {:?}", output.status.code())
        } else {
            stderr
        };
        return Err(format!(
            "No se pudo imprimir en '{target_printer}': {detail}"
        ));
    }

    Ok(SilentPrintResult {
        printer: target_printer.to_string(),
        job_id: None,
    })
}

#[cfg(windows)]
fn windows_open_cash_drawer(requested: Option<String>) -> Result<String, String> {
    let target_printer = windows_resolve_printer(requested)?;
    let drawer_bytes = DRAWER_KICK
        .iter()
        .map(|b| b.to_string())
        .collect::<Vec<_>>()
        .join(",");

    let script = r#"
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class IwmRawPrinter
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DOCINFOW
    {
        [MarshalAs(UnmanagedType.LPWStr)]
        public string pDocName;
        [MarshalAs(UnmanagedType.LPWStr)]
        public string pOutputFile;
        [MarshalAs(UnmanagedType.LPWStr)]
        public string pDataType;
    }

    [DllImport("winspool.Drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    private static extern bool OpenPrinter(string pPrinterName, out IntPtr phPrinter, IntPtr pDefault);

    [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    private static extern bool ClosePrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    private static extern int StartDocPrinter(IntPtr hPrinter, int level, ref DOCINFOW di);

    [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    private static extern bool EndDocPrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    private static extern bool StartPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    private static extern bool EndPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    private static extern bool WritePrinter(IntPtr hPrinter, byte[] pBytes, int dwCount, out int dwWritten);

    public static void SendRaw(string printerName, string docName, byte[] bytes)
    {
        IntPtr hPrinter;
        if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero))
        {
            throw new InvalidOperationException("OpenPrinter failed with Win32 error " + Marshal.GetLastWin32Error());
        }
        bool docStarted = false;
        bool pageStarted = false;
        try
        {
            DOCINFOW di = new DOCINFOW
            {
                pDocName = docName,
                pOutputFile = null,
                pDataType = "RAW"
            };
            if (StartDocPrinter(hPrinter, 1, ref di) == 0)
            {
                throw new InvalidOperationException("StartDocPrinter failed with Win32 error " + Marshal.GetLastWin32Error());
            }
            docStarted = true;
            if (!StartPagePrinter(hPrinter))
            {
                throw new InvalidOperationException("StartPagePrinter failed with Win32 error " + Marshal.GetLastWin32Error());
            }
            pageStarted = true;
            int written;
            if (!WritePrinter(hPrinter, bytes, bytes.Length, out written) || written != bytes.Length)
            {
                throw new InvalidOperationException("WritePrinter failed with Win32 error " + Marshal.GetLastWin32Error());
            }
        }
        finally
        {
            if (pageStarted) EndPagePrinter(hPrinter);
            if (docStarted) EndDocPrinter(hPrinter);
            ClosePrinter(hPrinter);
        }
    }
}
"@

[byte[]]$payload = $env:IWM_DRAWER_BYTES.Split(',') | ForEach-Object { [byte]$_ }
[IwmRawPrinter]::SendRaw($env:IWM_PRINT_PRINTER, 'IWM Cash Drawer', $payload)
"#;

    let output = hidden_powershell()
        .env("IWM_PRINT_PRINTER", &target_printer)
        .env("IWM_DRAWER_BYTES", drawer_bytes)
        .args(["-Command", script])
        .output()
        .map_err(|e| format!("No se pudo enviar la señal de gaveta en Windows: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let detail = if stderr.is_empty() {
            format!("código de salida {:?}", output.status.code())
        } else {
            stderr
        };
        return Err(format!(
            "No se pudo abrir la gaveta en '{target_printer}': {detail}"
        ));
    }

    Ok(target_printer)
}

#[tauri::command]
pub async fn list_desktop_printers() -> Result<Vec<DesktopPrinter>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(unix)]
        {
            unix_list_printers()
        }
        #[cfg(windows)]
        {
            windows_list_printers()
        }
        #[cfg(not(any(unix, windows)))]
        {
            Ok(Vec::new())
        }
    })
    .await
    .map_err(|e| format!("Error interno al listar impresoras: {e}"))?
}

#[tauri::command]
pub async fn print_silent(
    app: AppHandle,
    request: SilentPrintRequest,
) -> Result<SilentPrintResult, String> {
    let format = normalize_format(&request.format)?;
    let bytes = decode_base64(&request.data_base64)?;
    validate_payload_magic(format, &bytes)?;
    let requested_printer = sanitize_printer_name(request.printer_name.as_deref())?;
    let job_title = sanitize_job_title(request.job_title.as_deref());
    let paper_width_mm = request.paper_width_mm;
    let paper_height_mm = request.paper_height_mm;
    let landscape = request.landscape.unwrap_or(false);

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(unix)]
        {
            let _ = (paper_width_mm, paper_height_mm, landscape);
            let target_printer = unix_resolve_printer(requested_printer)?;
            let temp = TempFileGuard::create(&app, format, &bytes)?;
            unix_print_file(temp.path(), &target_printer, &job_title)
        }
        #[cfg(windows)]
        {
            if format != "png" {
                return Err(
                    "En Windows la impresión silenciosa requiere formato PNG (se recibió PDF)."
                        .to_string(),
                );
            }
            let target_printer = windows_resolve_printer(requested_printer)?;
            let temp = TempFileGuard::create(&app, format, &bytes)?;
            windows_print_png(
                temp.path(),
                &target_printer,
                &job_title,
                paper_width_mm,
                paper_height_mm,
                landscape,
            )
        }
        #[cfg(not(any(unix, windows)))]
        {
            let _ = (
                app,
                bytes,
                requested_printer,
                job_title,
                paper_width_mm,
                paper_height_mm,
                landscape,
            );
            Err("La impresión silenciosa nativa no está soportada en esta plataforma.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Error interno al ejecutar impresión silenciosa: {e}"))?
}

#[tauri::command]
pub async fn open_cash_drawer(printer_name: Option<String>) -> Result<String, String> {
    let requested_printer = sanitize_printer_name(printer_name.as_deref())?;

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(unix)]
        {
            unix_open_cash_drawer(requested_printer)
        }
        #[cfg(windows)]
        {
            windows_open_cash_drawer(requested_printer)
        }
        #[cfg(not(any(unix, windows)))]
        {
            let _ = requested_printer;
            Err("La apertura de gaveta no está soportada en esta plataforma.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Error interno al abrir la gaveta de efectivo: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decode_base64_roundtrips_and_rejects_invalid_input() {
        assert_eq!(decode_base64("").unwrap(), b"");
        assert_eq!(decode_base64("TQ==").unwrap(), b"M");
        assert_eq!(decode_base64("TWE=").unwrap(), b"Ma");
        assert_eq!(decode_base64("TWFu").unwrap(), b"Man");
        assert_eq!(decode_base64("  TW\r\nFu\t").unwrap(), b"Man");
        assert_eq!(
            decode_base64("JVBERi0xLjQK").unwrap(),
            b"%PDF-1.4\n"
        );

        assert!(decode_base64("TWF").is_err());
        assert!(decode_base64("TW*u").is_err());
        assert!(decode_base64("=AAA").is_err());
        assert!(decode_base64("TQ==A").is_err());
        assert!(decode_base64("TWE=AAAA").is_err());
        // Non-zero padding bits must be rejected.
        assert!(decode_base64("TR==").is_err());
        assert!(decode_base64("TWF=").is_err());

        // Oversized payload (> 25 MB decoded) must be rejected.
        let oversized = "A".repeat(((MAX_PRINT_PAYLOAD_BYTES / 3) + 2) * 4);
        assert!(decode_base64(&oversized).is_err());
    }

    #[test]
    fn sanitize_printer_name_blocks_flags_and_control_chars() {
        assert_eq!(sanitize_printer_name(None).unwrap(), None);
        assert_eq!(sanitize_printer_name(Some("   ")).unwrap(), None);
        assert_eq!(
            sanitize_printer_name(Some("  EPSON_L3150_Series  ")).unwrap(),
            Some("EPSON_L3150_Series".to_string())
        );

        assert!(sanitize_printer_name(Some("-d")).is_err());
        assert!(sanitize_printer_name(Some("  -o raw")).is_err());
        assert!(sanitize_printer_name(Some("EPSON\0evil")).is_err());
        assert!(sanitize_printer_name(Some("EPSON\nevil")).is_err());
        assert!(sanitize_printer_name(Some("EPSON\revil")).is_err());
        assert!(sanitize_printer_name(Some(&"A".repeat(257))).is_err());

        assert_eq!(sanitize_job_title(None), DEFAULT_JOB_TITLE);
        assert_eq!(sanitize_job_title(Some("  \n\r\t ")), DEFAULT_JOB_TITLE);
        assert_eq!(
            sanitize_job_title(Some("Recibo\n\x00 #42")),
            "Recibo #42"
        );
        let long_title = "R".repeat(200);
        assert_eq!(sanitize_job_title(Some(&long_title)).chars().count(), 120);
    }

    #[test]
    fn parse_lpstat_outputs_handles_spanish_and_english_locales() {
        let lpstat_e = "Caysn_Thermal_Printer_3\nEPSON_L3150_Series\n\n";

        let spanish_default = "destino por omisión del sistema: EPSON_L3150_Series\n";
        let english_default = "system default destination: EPSON_L3150_Series\n";
        let no_default_en = "no system default destination\n";
        let no_default_es = "no hay ningún destino por omisión del sistema\n";

        let known = parse_lpstat_names(lpstat_e);
        assert_eq!(
            parse_lpstat_default(spanish_default, &known),
            Some("EPSON_L3150_Series".to_string())
        );
        assert_eq!(
            parse_lpstat_default(english_default, &known),
            Some("EPSON_L3150_Series".to_string())
        );
        assert_eq!(parse_lpstat_default(no_default_en, &known), None);
        assert_eq!(parse_lpstat_default(no_default_es, &known), None);

        // When lpstat -e returns empty, a clean queue token is still accepted.
        assert_eq!(
            parse_lpstat_default(spanish_default, &[]),
            Some("EPSON_L3150_Series".to_string())
        );
        assert_eq!(
            parse_lpstat_default("lpstat: No destinations added.\n", &[]),
            None
        );

        let printers = parse_lpstat_printers(lpstat_e, spanish_default);
        assert_eq!(
            printers,
            vec![
                DesktopPrinter {
                    name: "EPSON_L3150_Series".to_string(),
                    is_default: true,
                },
                DesktopPrinter {
                    name: "Caysn_Thermal_Printer_3".to_string(),
                    is_default: false,
                },
            ]
        );

        assert_eq!(
            parse_lp_job_id("request id is Caysn_Thermal_Printer_3-42 (1 file(s))"),
            Some("Caysn_Thermal_Printer_3-42".to_string())
        );
        assert_eq!(
            parse_lp_job_id("la id de petición es EPSON_L3150_Series-7 (1 archivo(s))"),
            Some("EPSON_L3150_Series-7".to_string())
        );
        assert_eq!(parse_lp_job_id(""), None);

        // Verify Windows JSON parser handles empty, single object, and array payloads.
        assert_eq!(parse_windows_printers_json("[]").unwrap(), vec![]);
        assert_eq!(
            parse_windows_printers_json(r#"{"Name":"POS-80","Default":true}"#).unwrap(),
            vec![DesktopPrinter {
                name: "POS-80".to_string(),
                is_default: true,
            }]
        );
        assert_eq!(
            parse_windows_printers_json(
                r#"[{"Name":"Zebra","Default":false},{"Name":"EPSON","Default":true}]"#
            )
            .unwrap(),
            vec![
                DesktopPrinter {
                    name: "EPSON".to_string(),
                    is_default: true,
                },
                DesktopPrinter {
                    name: "Zebra".to_string(),
                    is_default: false,
                },
            ]
        );
    }

    #[test]
    fn validate_payload_magic_checks_pdf_and_png_headers() {
        assert!(validate_payload_magic("pdf", b"%PDF-1.7\nbody").is_ok());
        assert!(validate_payload_magic("pdf", b"not a pdf").is_err());

        let png = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0x00];
        assert!(validate_payload_magic("png", &png).is_ok());
        assert!(validate_payload_magic("png", b"%PDF-1.7").is_err());
        assert!(validate_payload_magic("txt", b"hello").is_err());
    }
}
