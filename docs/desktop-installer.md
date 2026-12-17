# Instalador de escritorio IWM

## Arquitectura

La aplicación usa Tauri v2 y Rust para gestionar la ventana y los procesos locales. Incluye PostgreSQL 17 nativo embebido, Node 24 como sidecar, el frontend Next.js standalone y el backend NestJS. No requiere Docker ni una instalación previa de Node o PostgreSQL en el equipo del usuario. La compilación descarga y prepara los binarios propios de cada arquitectura.

## Compilar en Windows x64

Instala Node 24, pnpm 10.8.0, Rust estable con el target `x86_64-pc-windows-msvc`, Microsoft C++ Build Tools (carga de trabajo de escritorio C++) y WebView2. Desde la raíz del repositorio, en PowerShell:

```powershell
pnpm install --frozen-lockfile
pnpm db:generate
pnpm --filter @inversiones/desktop run icons
pnpm --filter @inversiones/desktop run stage --target x86_64-pc-windows-msvc
pnpm --filter @inversiones/desktop test
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --target x86_64-pc-windows-msvc
pnpm --filter @inversiones/desktop run tauri:build --target x86_64-pc-windows-msvc
```

El instalador NSIS queda en `apps/desktop/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`. Repite `stage` después de cambiar el frontend, backend o runtime para incluir los cambios en el instalador. La preparación requiere internet para descargar las dependencias nativas.

## Generar los tres instaladores con GitHub Actions

El workflow [Desktop release](../.github/workflows/desktop-release.yml) compila y prueba en tres runners nativos: Windows x64, Mac serie M (M1/M2/M3/M4) y Mac Intel. Para publicar una versión desde el commit que se quiere distribuir:

```bash
git tag desktop-v0.1.0 && git push origin desktop-v0.1.0
```

Cuando terminan correctamente los tres trabajos, GitHub Release adjunta estos archivos y sus respectivos `.sha256`:

| Equipo | Instalador |
| --- | --- |
| Windows x64 | `Inversiones-Willians-Marte-Windows-x64.exe` |
| Mac serie M | `Inversiones-Willians-Marte-macOS-Apple-Silicon.dmg` |
| Mac Intel | `Inversiones-Willians-Marte-macOS-Intel.dmg` |

También puedes abrir **Actions → Desktop release → Run workflow**. Una ejecución sobre una rama permite descargar los tres artefactos desde el resumen de la ejecución, sin crear una Release. La publicación requiere una referencia `desktop-v*`; al ejecutar manualmente sobre esa etiqueta, `publish_draft: true` crea la Release como borrador. Su valor predeterminado es `false`. El workflow debe estar presente en la rama predeterminada para aparecer en la interfaz de ejecución manual.

En Windows, compara `Get-FileHash .\Inversiones-Willians-Marte-Windows-x64.exe -Algorithm SHA256` con el archivo `.sha256`. En macOS, coloca ambos archivos en la misma carpeta y ejecuta `shasum -a 256 -c Inversiones-Willians-Marte-macOS-Apple-Silicon.dmg.sha256` (cambia el nombre para Intel).

## Primer inicio y respaldos

Al iniciar una instalación nueva se abre `/setup`, con tres opciones:

- **Conectar con la nube:** autentica la cuenta y descarga los datos de la oficina para habilitar el trabajo local y la sincronización.
- **Empezar oficina local nueva:** crea la oficina y su administrador local; puedes vincular la nube posteriormente.
- **Importar `.iwmbackup`:** selecciona un respaldo válido para restaurar una oficina existente mediante el asistente.

Conserva los archivos `.iwmbackup` en una ubicación segura fuera del equipo. Antes de actualizar o realizar una restauración, genera un respaldo desde la aplicación.

## Sincronización Online ↔ Offline

La oficina permite trabajar con sus datos locales sin internet. Al vincularla con la nube y recuperar la conexión, los cambios pendientes se envían y se reciben las actualizaciones remotas. Revisa el indicador de conexión y abre el **Centro de Sincronización** para consultar la última sincronización, los pendientes, errores y conflictos.

Un conflicto requiere revisar el movimiento y su versión en la nube. Un administrador puede **Reintentar** después de corregir la causa o **Descartar** el envío con confirmación. Descartar hace que ese cambio deje de enviarse a la nube; comprueba el resultado en ambas oficinas antes de continuar. Usa el centro para reintentar errores y no interpretes un estado con pendientes o conflictos como una sincronización completada.

## Datos y diagnóstico

La carpeta base depende del sistema operativo:

| Sistema | Carpeta base |
| --- | --- |
| Windows | `%APPDATA%\com.inversioneswilliansmarte.desktop\` |
| macOS | `~/Library/Application Support/com.inversioneswilliansmarte.desktop/` |

Dentro de esa carpeta se encuentran:

- `postgres/data/`: directorio `pgdata` del clúster PostgreSQL (nombre real en disco: `postgres/data`, no `pgdata`).
- `uploads/`: archivos adjuntos locales.
- `logs/desktop.log`: diagnóstico de arranque y procesos locales.
- `.desktop-secrets.json`: credenciales locales generadas para la instalación; no lo publiques ni lo adjuntes a incidencias.

Para soporte, revisa `logs/desktop.log` y elimina información sensible antes de compartirlo. Usa respaldos de la aplicación para transportar datos; evita copiar el clúster mientras PostgreSQL está en ejecución.

## macOS: instalación y Gatekeeper

Abre el DMG correspondiente al procesador y arrastra **Inversiones Willians Marte** a **Aplicaciones**. Mientras no se disponga de firma comercial y notarización, Gatekeeper puede bloquear el primer inicio. En Finder, haz **clic derecho → Abrir** sobre la aplicación y confirma si macOS ofrece esa opción. Si tu versión de macOS lo requiere, revisa **Ajustes del Sistema → Privacidad y seguridad → Abrir igualmente** después del primer intento.

Para una descarga propia y verificada, también puedes retirar la cuarentena de esa aplicación desde Terminal:

```bash
xattr -cr "/Applications/Inversiones Willians Marte.app"
```

Después vuelve a abrirla. Esta operación elimina los atributos extendidos de esa copia de la aplicación.

## Activar firma y notarización de Apple

Al adquirir la membresía Apple Developer, crea un certificado **Developer ID Application**, expórtalo junto a su clave privada en formato `.p12` y configura exactamente estos GitHub Secrets en **Settings → Secrets and variables → Actions**:

| Secret | Contenido |
| --- | --- |
| `APPLE_CERTIFICATE` | Archivo `.p12` codificado en base64. |
| `APPLE_CERTIFICATE_PASSWORD` | Contraseña de exportación del `.p12`. |
| `APPLE_SIGNING_IDENTITY` | Identidad completa `Developer ID Application: Nombre (TEAMID)`. |
| `APPLE_ID` | Correo de la cuenta Apple Developer. |
| `APPLE_PASSWORD` | Contraseña específica de aplicación para esa cuenta. |
| `APPLE_TEAM_ID` | Identificador del equipo Apple Developer. |

El workflow entrega estas variables estándar a Tauri durante la compilación; sin secrets configurados permanecen vacías. Con los seis valores válidos, las compilaciones de macOS pueden firmarse y notarizarse. Comprueba el resultado de ambos trabajos macOS antes de distribuir la versión firmada.
