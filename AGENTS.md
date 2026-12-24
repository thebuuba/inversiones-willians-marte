## 1. Orquestación Multi-Agente Obligatoria (Con Reintentos y Ahorro de Cuota)

En toda tarea no trivial de frontend, backend, diseño o documentación, el coordinador (**Gemini Neon**) planifica y reparte el trabajo **en paralelo** desde el inicio entre los agentes ejecutores según el tamaño y tipo de tarea:

- **Gemini Helium** (subagente en Antigravity mediante `invoke_subagent` con modelo `Gemini Helium`): ejecutor rápido y económico en cuota para exploración, UI/componentes y tareas paralelas acotadas.
- **Codex CLI** mediante el binario moderno `/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex exec` (preferir siempre este binario sobre `/usr/local/bin/codex` si este es antiguo) eligiendo el modelo más funcional según el peso de la tarea:
  - **`-m gpt-5.6-sol`** para lógica cotidiana de frontend/backend (formularios, endpoints, filtros, pruebas).
  - **`-m gpt-6.1-sol`** para tareas pesadas o delicadas (cálculos financieros complejos, refactors grandes, bugs difíciles, migraciones críticas o cuando el usuario lo pida explícitamente).
- **DeepSeek vía OpenCode CLI** mediante `opencode run -m opencode/deepseek-v4.1-flash-free`: ajustes de UI, pruebas, limpieza, textos, revisiones, documentación, validaciones y cambios acotados (no consume cuota de Gemini ni ChatGPT).

**Control de cuota:** Neon actúa como coordinador/planificador y **no debe duplicarse en subagentes** salvo decisiones críticas de arquitectura o bugs muy complejos (en trabajo diario preferir Neon `Medium` o `Orchestrator (Neon)`). En tareas medianas basta combinar dos ejecutores (por ejemplo, Codex + DeepSeek o Helium + DeepSeek); en tareas amplias se usan los tres en paralelo. En tareas triviales basta una consulta breve a DeepSeek o Helium.

Antes de lanzarlos, divide el trabajo y asigna a cada agente una lista explícita de archivos. **Cada archivo tiene un único responsable de escritura**. Si solo hay un archivo, asigna al otro agente una revisión de solo lectura.

Ante sobrecarga (por ejemplo, «The inference service is overloaded»), timeout o error transitorio, reintenta automáticamente la parte afectada con esperas progresivas de 5, 10 y 20 segundos. No abandones al primer fallo. Continúa hasta obtener una respuesta válida. Si tras varios intentos sigue caído un modelo de OpenCode, sigue reintentando o elige un modelo auxiliar activo de `opencode models`, conserva la asignación de archivos y registra el incidente y la alternativa en el resumen.

El coordinador revisa los cambios, ejecuta las verificaciones pertinentes e integra los resultados antes de informar al usuario. Conserva la responsabilidad final.

## 2. Sistema de Diseño Oficial Polymet IWM (Obligatorio para UI/Frontend)

Antes de crear o modificar pantallas, componentes, gráficas o estilos en `apps/frontend`, lee y aplica [el sistema de diseño](docs/design-system/IWM-DESIGN-SYSTEM.md) y consulta los [tokens reales](apps/frontend/src/app/globals.css). Avanza pantalla por pantalla con la aprobación del usuario antes de pasar a la siguiente.

- **Full-bleed obligatorio.** La aplicación ocupa el 100 % del viewport de borde a borde. Se prohíben el marco y el fondo morado exterior de los mockups.
- Usa canvas lavanda neutro `#F4F4FA` (oscuro `#151422`), tarjetas blanco puro `#FFFFFF` con `rounded-panel` y sombra sedosa `--shadow-card`, y tinta índigo carbón `#201F36`. El radio de tarjeta es `--iwm-radius-card: 1.925rem` (30,8 px), medido en Polymet; `rounded-3xl` es un alias compatible del mismo token. No inventes radios numéricos por pantalla ni cambies los radios de botones, avatares o menús al ajustar tarjetas.
- El acento principal es Teal Esmeralda `#0B756B` (oscuro `#45D1C1`), con menta suave `#E6F6F3`.
- Usa los estados semánticos AA de éxito `#0D7A58`, advertencia `#9A5508`, error `#BE123C` e información `#1D4ED8`.
- Reserva para Inicio los gradientes insignia `.iwm-net-margin-gradient` (coral a violeta) y `.iwm-liquidity-gradient` (teal profundo).
- Usa Plus Jakarta Sans y `tabular-nums` en toda cifra en RD$, porcentaje o contador.
- Cada pantalla y widget debe contemplar `Skeleton`, `Empty` y `Error`. Nunca ocultes un fallo mostrando cero. Se prohíben los botones sin acción y `alert()`.
- Conserva las decisiones aprobadas: Inicio muestra solo el saludo, sin `Resumen` ni narrativa de seguimiento; Clientes muestra título y acciones, sin `LADO ACTIVO` ni subtítulo de deudores. No copies nuevamente esos textos desde el prototipo.
- Las reglas de [apps/frontend/AGENTS.md](apps/frontend/AGENTS.md) aplican a todo el frontend. Antes de cambiar un componente compartido, revisa su efecto en las pantallas que lo usan. En ajustes visuales generales expresamente pedidos, aplica los tokens al sistema completo; no crees versiones visuales distintas según la ruta.

## 3. Reglas de Negocio y Operación Local

El sistema lleva un doble libro y consolida los movimientos en Caja.

- **Activo.** Clientes, préstamos y cobros.
- **Pasivo.** Inversionistas e inversiones con retiros parciales o totales de capital. La edición directa del estado de una inversión solo admite `ACTIVE` y `CLOSED`, nunca `PAUSED`. No se permiten pagos adelantados de intereses.
- **Caja.** Consulta diaria con `GET /cash` y semanal con `GET /cash/week`, bajo el prefijo `/api/v1`.

En el entorno local multiproyecto, usa `:3000` para el backend y `:3002` para el frontend IWM. Nunca uses ni detengas el servicio de `:3001`, reservado para otro proyecto. Sigue los [comandos de desarrollo](README.md#desarrollo).

## 4. graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
