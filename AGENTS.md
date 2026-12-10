## Subagente predeterminado

Para cada solicitud de programación, usa DeepSeek mediante OpenCode como agente auxiliar antes de finalizar. En tareas triviales basta una consulta breve; en tareas no triviales, delega primero el análisis o la implementación a:

`opencode run --pure -m opencode/deepseek-v4.1-flash-free`

Codex debe revisar, probar e integrar el resultado y conserva la responsabilidad final sobre cada cambio.

## Sistema de Diseño (Obligatorio para UI/Frontend)

Antes de crear o modificar cualquier pantalla, componente, gráfica o estilo en `apps/frontend`, lee y cumple estrictamente:
- `docs/design-system/IWM-DESIGN-SYSTEM.md`

Reglas rápidas no negociables:
- Estética fintech limpia: canvas `#F4F5F7`, tarjetas Bento `#FFFFFF` (`rounded-[20px]`, borde `#ECEEF2`), tinta `#111315`, acento visual lima `#82C944`, texto verde accesible AA `#1F7A2E`, series chartreuse `#E3DF4E` y coral `#F5A25D`.
- Tipografía `Plus Jakarta Sans` con `tabular-nums` obligatorio en toda cifra `RD$`, porcentaje o contador.
- Cero botones muertos, cero `alert()`, cero ceros silenciosos en error: todo widget/pantalla debe tener estados `Skeleton`, `Empty` y `Error`.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
