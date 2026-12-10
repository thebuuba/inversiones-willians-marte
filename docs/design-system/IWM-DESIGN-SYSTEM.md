# Sistema de Diseño Oficial — Inversiones Willians Marte (IWM)

> **Estado:** Norma visual obligatoria para **todos los agentes** (Antigravity, Codex, DeepSeek/OpenCode, Claude, Copilot).
> **Referencia estética:** Fintech limpia de alto contraste (superficie neutra fría + tarjetas Bento blanco puro + acento verde lima/esmeralda + tipografía geométrica tabular).
> **Dominio:** Sistema profesional de gestión de préstamos, cobranza, caja, clientes, carteras e inversionistas en República Dominicana (`RD$`).

---

## 1. Principios Rectores del Lenguaje Visual

1. **90% Neutro, 10% Señal Financiera:** Las superficies son gris muy claro (`#F4F5F7`) y tarjetas blanco puro (`#FFFFFF`) con texto carbón (`#111315`). El color se reserva exclusivamente para datos financieros, acciones principales y estados semánticos.
2. **Cero Ruido Decorativo ("Anti-AI-Slop"):**
   - Prohibido usar paletas moradas/índigo genéricas.
   - Prohibido poner gradientes de fondo en tarjetas normales o headers vacíos. El **único** gradiente autorizado es la tarjeta insignia de **Caja / Cartera Activa** en el panel derecho de Inicio.
   - Prohibido usar sombras pesadas o bordes gruesos; la profundidad nace del contraste sutil entre canvas (`#F4F5F7`) y tarjeta (`#FFFFFF`) más un borde capilar `1px`.
3. **Números Primero (`tabular-nums`):** Toda cifra monetaria (`RD$`), porcentaje, conteo o fecha en tablas/KPIs usa `font-variant-numeric: tabular-nums lining-nums`.
4. **Contraste Accesible (WCAG 2.1 AA):**
   - El verde lima vibrante (`#82C944`) se usa para **rellenos visuales** (barras, arcos de salud, progreso, tarjeta hero).
   - **Nunca** usar lima claro para texto pequeño sobre blanco. Para texto verde legible sobre blanco o tintes suaves, usar siempre `--primary` (`#1F7A2E` en modo claro).
   - Nunca comunicar estado solo por color: acompañar siempre con etiqueta o ícono.
5. **Densidad Operativa Inteligente:** Suficiente aire (`20px` padding en tarjetas, `16px` entre módulos) para escanear KPIs en 2 segundos, sin desperdiciar pantalla en héroes gigantes.

---

## 2. Sistema de Color y Tokens CSS (Tailwind v4)

### Modo Claro (`:root` — Predeterminado)

| Rol | Token CSS | Hex | Uso exacto |
|---|---|---|---|
| Canvas / Página | `--page`, `--background` | `#F4F5F7` | Fondo general del workspace |
| Tarjeta / Panel | `--card`, `--surface-elevated` | `#FFFFFF` | Todas las tarjetas Bento y sidebar |
| Superficie Sutil | `--surface-subtle` | `#F6F7F9` | Inputs de búsqueda, pills de filtro (`7d`, `30d`), botones de acción rápida |
| Superficie Hover / Activa | `--surface-muted-ui` | `#EEF0F4` | Hover de ítems de navegación, track de barras inactivas (`#EBEDF0`) |
| Borde Capilar | `--border-soft`, `--border` | `#ECEEF2` | Borde estándar de tarjetas, divisores internos |
| Borde Fuerte / Input | `--border-strong-ui` | `#DCE0E7` | Inputs en reposo, selects, botones outline |
| Tinta Principal | `--text-primary`, `--ink` | `#111315` | KPIs, títulos, etiquetas activas, botón oscuro principal |
| Tinta Secundaria | `--text-secondary` | `#5C6370` | Subtítulos descriptivos, etiquetas de tablas, íconos inactivos |
| Tinta Muted | `--text-muted`, `--text-subtle` | `#8E95A2` | Fechas, placeholders, ejes de gráficas, metadatos |
| Acento Lima Visual | `--accent-lime` | `#82C944` | Barras de ingresos/cobros, barras de progreso, arco activo del gauge |
| Acento Lima Gradiente | `--accent-lime-start` / `end` | `#96D84F` → `#68B22C` | Exclusivo para la Tarjeta de Caja Activa |
| Verde Texto / Acción (AA) | `--primary` / `--primary-hover` | `#1F7A2E` / `#186224` | Texto de tendencias positivas, links, badges verdes, focus ring |
| Verde Suave | `--primary-soft` / `--primary-border` | `#ECF9E4` / `#C7EBB3` | Fondos de badges positivos y estados "Al día" |
| Serie Chartreuse (Interés/Meta) | `--chart-interest` | `#E3DF4E` | Segmento de interés/ahorro en gráficas y gauge (texto `#854D0E` sobre `#FEF9C3`) |
| Serie Coral/Ámbar (Egreso/Atención) | `--chart-outflow` / `--warning` | `#F5A25D` / `#B45309` | Barras de desembolsos/egresos, alertas de vencimiento próximo (`bg: #FFF4E8`) |
| Peligro / Mora Crítica | `--danger` / `--danger-bg` | `#DC2626` / `#FEECEC` | Mora vencida, pagos rechazados, acciones destructivas |
| Info / Neutro Técnico | `--info` / `--info-bg` | `#0F766E` / `#E6F6F4` | Documentos, préstamos indefinidos, avisos informativos |

### Modo Oscuro (`[data-theme='dark']`)
- Canvas: `#0B0C0E` | Tarjeta: `#14161A` | Superficie sutil: `#1C1F26` | Borde capilar: `#252932`
- Tinta principal: `#F3F4F6` | Secundaria: `#A1A8B3` | Muted: `#6F7785`
- Lima visual: `#8CD44C` | Verde texto AA sobre oscuro: `#7CE07E` | Coral egresos: `#F5A25D` | Peligro: `#F87171`

---

## 3. Tipografía y Jerarquía Visual

- **Familia principal:** `Plus Jakarta Sans` (cargada con `next/font/google` — auto-hospedada en build por Next.js, cero llamadas externas en runtime y 100% compatible con CSP), con fallback `'Nunito Sans', system-ui, sans-serif`.
- **Números financieros obligatorios:** `.tabular-nums` (`font-variant-numeric: tabular-nums lining-nums`) en **todos** los montos, porcentajes, contadores y columnas numéricas.

### Escala Tipográfica Estricta

| Nivel | Tamaño / Line-Height | Peso | Tracking | Uso |
|---|---|---|---|---|
| **KPI Hero** | `32px–36px` / `1.1` | `700` Bold | `-0.03em` | Balance principal, Cartera Activa Total |
| **KPI Secundario** | `22px–24px` / `1.15` | `700` Bold | `-0.025em` | Cobrado, Desembolsado, Caja Neta, Salud % |
| **Título de Página (`h1`)** | `22px–24px` / `1.2` | `700` Bold | `-0.02em` | Único `h1` por vista |
| **Título de Widget (`h2`/`h3`)** | `15px–16px` / `1.3` | `600` SemiBold | `-0.01em` | Encabezado de tarjeta Bento |
| **Subtítulo de Widget** | `12px` / `1.35` | `500` Medium | `0` | Micro-descripción bajo el título (`#8E95A2`) |
| **Texto Base / Tabla** | `14px` / `1.45` | `500` Medium | `0` | Filas de tablas, formularios, contenido |
| **Etiqueta / Pill / Badge** | `11.5px–12px` / `1.2` | `600` SemiBold | `0.01em` | Chips `7d`, badges de estado, tendencias `↗ 5.1%` |

### Formato Monetario y Fechas (RD)
- KPIs macro: `RD$ 1,245,000` (omitir `.00` si es exacto para máxima limpieza).
- Cobros, recibos, tablas de amortización y caja: `RD$ 12,450.00` (siempre 2 decimales).
- Movimientos en historial: prefijo explícito `+RD$ 4,500` (verde `#1F7A2E` para cobros/ingresos) y `-RD$ 25,000` (tinta `#111315` o coral `#B45309` para desembolsos/egresos).

---

## 4. Espaciado, Radios, Elevación y Layout

- **Escala de espaciado (base `4px`):** `4, 8, 12, 16, 20, 24, 32px`. Prohibido usar valores arbitrarios (`13px`, `19px`).
- **Radios consistentes:**
  - Tarjeta Bento principal: `20px` (`rounded-[20px]`).
  - Tarjeta interior destacada (Tarjeta de Caja): `16px` (`rounded-2xl`).
  - Botones primarios, inputs, ítem activo de sidebar, acciones rápidas: `12px` (`rounded-xl`).
  - Pills de filtro (`7d`, `30d`, `+ Nuevo`), badges y avatares: `9999px` (`rounded-full`).
- **Elevación:**
  - Tarjeta en reposo: `border border-[#ECEEF2] shadow-[0_1px_2px_rgba(16,24,40,0.03)]`.
  - Tooltip flotante de gráfica: `bg-white border border-[#ECEEF2] shadow-[0_10px_28px_rgba(16,24,40,0.10)] rounded-xl`.
  - Modal / Drawer: `shadow-[0_24px_60px_rgba(15,23,42,0.18)]`.
- **Breakpoints obligatorios:** `320px` (móvil compacto), `768px` (tablet), `1024px` (laptop), `1280px` / `1440px` (Bento 12 columnas completo).

---

## 5. Arquitectura del Shell (Sidebar + Topbar)

### Sidebar (`240px` expandido / `72px` colapsado)
- Fondo blanco puro `#FFFFFF`, borde derecho `1px solid #ECEEF2`.
- **Marca arriba:** isotipo limpio + `IWM` / `Willians Marte`.
- **Ítem activo:** fondo `#F3F4F6`, texto `#111315` (`font-semibold`) y **barra indicadora vertical negra** (`3px × 20px`, `rounded-r-full`, `#111315`) pegada al borde izquierdo.
- **Sub-menús con árbol sutil:** línea vertical `#E5E7EB` a la izquierda y contador en píldora oscura (`bg-[#111315] text-white text-[11px] font-semibold px-2 py-0.5 rounded-full`) para elementos que requieren acción (ej. solicitudes pendientes o cuotas hoy).
- **Tarjeta inferior útil (reemplaza el espacio "Upgrade" de la referencia):** mini tarjeta limpia con acceso rápido al flujo principal del día (**Cobro rápido / Cierre de caja**) con botón negro sólido (`bg-[#111315] text-white rounded-xl`).
- **Botón inferior:** `« Colapsar menú`.

### Topbar (`64px` altura)
- Izquierda: barra de búsqueda global en cápsula blanca (`Buscar cliente, préstamo, cédula... ⌘K`, ancho máx `360px`).
- Derecha: botones circulares/squircle blancos (`Notificaciones` con punto rojo, `Tema claro/oscuro`, `Configuración`), píldora de usuario (`Avatar + Nombre + Rol`) y CTA contextual (`+ Nuevo préstamo` o `+ Registrar cobro`).

---

## 6. Reglas de Componentes y Gráficas

### Botones
- **Primario (Acción dominante):** `bg-[#111315] text-white hover:bg-[#23272D] rounded-xl h-10 px-4 font-semibold` (alto contraste instantáneo, estilo fintech moderno).
- **Primario Financiero (Cobrar / Aprobar):** `bg-[#1F7A2E] text-white hover:bg-[#186224] rounded-xl h-10 px-4 font-semibold`.
- **Secundario / Pill:** `bg-white border border-[#DCE0E7] text-[#111315] hover:bg-[#F6F7F9] rounded-xl h-10 px-3.5 font-medium`.
- **Ghost / Icono:** `bg-white border border-[#ECEEF2] text-[#5C6370] hover:text-[#111315] hover:bg-[#F6F7F9] rounded-xl h-9 w-9`.

### Gráficas (Recharts — Estilo de la Referencia)
- **Barras apiladas con esquinas redondeadas** (`radius={[6, 6, 6, 6]}`), días sin foco en gris suave `#EBEDF0`, día activo/resaltado en **Lima (`#84CC46`) + Chartreuse (`#E3DF4E`) + Coral (`#F5A25D`)**.
- **Sin cuadrículas pesadas:** solo líneas horizontales ultra sutiles (`#F1F3F5`), sin líneas verticales ni bordes de ejes.
- **Gauge Semicircular Segmentado (Salud de Cartera):** arco dividido en bloques con separación blanca entre segmentos (lima → amarillo → gris track), valor porcentual grande centrado (`75%`–`94%`) + subtítulo corto debajo.
- **Barra de Composición Segmentada (Distribución de Cartera):** bloques horizontales con `gap-1` y bordes redondeados (`rounded-md`), acompañados debajo por leyenda de una línea con punto de color + nombre + porcentaje alineado a la derecha.
- **Tooltip flotante blanco:** fecha arriba en muted + filas con punto de color, nombre y monto `RD$` tabular.

### Estados Obligatorios en Todos los Widgets y Pantallas
1. **Skeleton:** bloques `animate-pulse bg-[#EEF0F4] rounded-xl` que imitan la forma exacta del widget (nunca pantallas en blanco ni spinners sueltos).
2. **Error:** tarjeta discreta con mensaje claro y botón `Reintentar` (nunca silenciar errores mostrando `RD$ 0`).
3. **Empty:** ícono limpio + título corto + 1 acción sugerida.

---

## 7. Arquitectura de Widgets Recomendada para Inicio (`/inicio`)

Grid Bento de **12 columnas** en escritorio (`8 cols izquierda/centro` + `4 cols rail derecho`, `gap-4`):

### Columna Principal (8 columnas)
1. **Resumen de Cartera y Flujo (Hero Card — 100% ancho de las 8 cols):**
   - **Izquierda (68%):** Monto grande **Cartera Activa** (`RD$ ...`), subtítulo `Balance general de préstamos`, selector de rango (`7d` / `30d` / `90d`) + toggle barras/línea + gráfica diaria/semanal (**Cobros capital**, **Intereses/Mora**, **Desembolsos**).
   - **Derecha (32%, separado por divisor vertical):** 3 bloques KPI apilados con flecha de tendencia vs período anterior:
     - **Cobrado** (`RD$ ...`, tendencia verde)
     - **Desembolsado** (`RD$ ...`, tendencia coral/neutra)
     - **Saldo en Caja / Utilidad** (`RD$ ...`, tendencia verde)
2. **Franja Operativa Media (2 tarjetas `50% / 50%`):**
   - **Meta de Cobro del Día:** barra horizontal de progreso en verde lima (`Cobrado hoy` vs `Esperado hoy`), botón lápiz/ver agenda.
   - **Alertas de Cobro Prioritarias:** resumen accionable en 2 líneas (cuotas que vencen hoy + clientes en mora crítica) con enlace `Gestionar ahora ›` → `/agenda` y gráfico decorativo minimalista de bloques lima/amarillo/coral.
3. **Fila Analítica Inferior (3 tarjetas iguales `33% / 33% / 33%`):**
   - **Composición de Cartera:** total colocado + barra horizontal segmentada + lista con porcentajes (*Al día*, *Por vencer*, *En mora*, *Indefinidos*, *Saldados*).
   - **Salud de Cartera:** monto recuperado + **gauge semicircular segmentado** con `% de cartera sana / recuperación` (filtro `30d`).
   - **Seguimiento por Cartera / Metas:** lista compacta de carteras activas (o metas de cobro) con barra de progreso individual (`RD$ cobrado / RD$ meta`) y acceso `+ Nueva cartera`.

### Rail Derecho (4 columnas)
4. **Caja Activa y Acciones Rápidas (Top Right):**
   - **Tarjeta Visual de Caja del Día** (gradiente lima `#96D84F → #68B22C`, texto blanco nítido, saldo disponible en caja + mini tarjeta asomando de *Capital Inversionistas*) con botón `+ Movimiento`.
   - **5 Botones de Acción Rápida** (squircle `#F6F7F9` + ícono + etiqueta corta): `Cobrar`, `Prestar`, `Cliente`, `Caja`, `Simular`.
   - **Cobro Rápido (Avatares):** tira horizontal de 5–6 clientes con cobro hoy o prioridad alta (avatar/iniciales + primer nombre); al hacer clic abre directo su cobro o modal de contacto.
5. **Historial Reciente (Bottom Right):**
   - Filtro `Hoy` / `7d` + lista limpia de los últimos cobros, desembolsos y pagos a inversionistas con badge de ícono, nombre + fecha, monto firmado (`+RD$` / `-RD$`) y estado (`Completado`, `Pendiente`, `Mora`).

---

## 8. Reglas de Implementación para Todos los Agentes

- **Un solo origen de verdad para tokens:** definir todos los colores/radios/sombras en `apps/frontend/src/app/globals.css` y exportar helpers semánticos en `apps/frontend/src/components/ui/visual-system.ts`. Prohibido hardcodear hex arbitrarios en componentes.
- **No estilos inline bloqueados por CSP:** preferir clases Tailwind y CSS variables; cualquier librería que use estilos inline (Recharts/Framer Motion) debe quedar cubierta en `middleware.ts`.
- **Componentes limpios (< 200 líneas cuando sea posible):** separar lógica de datos de componentes presentacionales reutilizables (`BentoCard`, `KpiTrend`, `SegmentedBar`, `HealthGauge`, `QuickActionButton`).
- **Paridad de datos reales:** cada widget de `/inicio` consume endpoints reales de `apps/backend` (sin datos falsos ni ceros silenciosos ante error).
