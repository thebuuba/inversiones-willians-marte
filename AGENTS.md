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

## 2. Sistema de Diseño Oficial Polymet IWM (Obligatorio para cualquier IA)

Antes de crear o rediseñar UI, leer [el contrato visual completo](docs/design-system/IWM-DESIGN-SYSTEM.md), empezando por la sección 0, [las reglas del frontend](apps/frontend/AGENTS.md), [los tokens CSS](apps/frontend/src/app/globals.css) y [las primitivas](apps/frontend/src/components/ui/visual-system.ts). También aplica a trabajos iniciados desde Antigravity, Codex, Claude, Cursor, Copilot y OpenCode.

- La referencia aprobada es la **ficha real del cliente** y su fila completa de acciones. Polymet aporta la composición, medidas y comportamiento; las decisiones expresas del usuario prevalecen sobre el prototipo y las specs históricas.
- **Verde oficial de relleno:** `--action-primary: oklch(69.6% 0.17 162.48)`; hover `--action-primary-hover: oklch(59.6% 0.145 163.225)`. Usar `bg-action-primary` / `hover:bg-action-primary-hover` en CTA de todo el sistema, sin inventar verdes por módulo. Es el verde medido del Nuevo préstamo aprobado (Tailwind v4 emerald-500); no sustituir por un hex aproximado. El antiguo `--primary` es tinta de marca legible y compatibilidad, no el relleno oficial.
- **Comportamiento uniforme:** acciones circulares de 44 px, CTA pill de 44 px; elevación de 2 px y sombra al hover, transición de 150 ms, foco visible, estados deshabilitados y reducción de movimiento. Reutilizar `actionMotionClass`, `roundActionClass` y `roundActionTones`; no omitir la animación en acciones restauradas ni aplicarla a KPIs de lectura.
- Conservar todos los botones operativos existentes. En la ficha: Llamar, WhatsApp, Estado de cuenta, Perfil crediticio, Editar perfil y Eliminar cliente siguen visibles junto a Nuevo préstamo. No esconderlos en un menú sin una petición expresa. Mantener sus colores pastel por función, tooltips, nombres accesibles, permisos y confirmaciones.
- **Full-bleed:** aplicación al 100 % del viewport, sin marco morado exterior. Canvas `#F4F4FA`, tarjetas `bg-card` / `rounded-panel` / `shadow-card`, tinta `#201F36`; oscuro según tokens. Radio de tarjeta `--iwm-radius-card: 1.925rem`; no aplicar ese radio a botones, pills ni menús.
- Plus Jakarta Sans, importes con `ScaledMoney` y `tabular-nums`. Estados de préstamo desde `loan-status-visuals.ts`; conservar los colores semánticos de alarma y las superficies auxiliares, sin convertir todo en verde.
- Todo widget contempla carga, vacío y error; nada de ceros engañosos, mocks de producción, botones sin función o `alert()`. Mantener datos reales, rutas, APIs, cachés y reglas financieras.
- Respetar decisiones de Inicio y directorios: saludo sin Resumen/narrativa; Clientes sin LADO ACTIVO/subtítulos; KPIs de resumen de solo lectura. No reintroducir un diseño descartado porque figure en una spec antigua.
- Trabajar dentro del alcance autorizado. Una aprobación global de tokens o reglas autoriza su actualización compartida sin volver a pedir permiso por pantalla; no implica reestructurar pantallas ajenas a la tarea. Comprobar escritorio/móvil y los temas afectados, y verificar TypeScript, ESLint y pruebas pertinentes.
- Si cambia una decisión visual, actualizar en la misma tarea esta norma, el contrato del frontend, la guía canónica y las entradas de otros agentes. Evitar valores contradictorios o guías duplicadas.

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
