# Sistema de Diseño Oficial — Inversiones Willians Marte (IWM)

> **Estado:** Norma visual obligatoria para **todos los agentes** (Codex, DeepSeek/OpenCode, Claude, Copilot, Antigravity).
> **Referencia estética:** **Polymet Fintech IWM** — canvas lavanda-neutro `#F4F4FA` a **pantalla completa (full-bleed) sin marco/fondo morado exterior**, tarjetas blanco puro `rounded-panel` (`30.8px` vía token) con sombra sedosa, relleno de acción **Verde IWM `oklch(69.6% 0.17 162.48)`**, tinta índigo carbón `#201F36`, menta suave `#EBFBF3`, y la tarjeta **Saldo en caja** en el verde aprobado; **Inversionistas** usa superficie blanca y bloques pastel. La superficie plana coral de `Margen neto` permanece como token histórico disponible, pero ya no se renderiza en `/inicio`.
> **Dominio:** Gestión profesional de préstamos, cobranza, caja, clientes, carteras e inversionistas en República Dominicana (`RD$`).
> **Fuente de verdad técnica:** tokens y clases definidos en `apps/frontend/src/app/globals.css` y helpers en `apps/frontend/src/components/ui/visual-system.ts`.

---

## 0. Aprobación vigente: cómo reproducir el diseño sin reinterpretarlo

Esta sección es normativa para cualquier IA o agente. La **ficha de cliente real aprobada**, con todos sus botones y su hover uniforme, es el patrón de interacción del sistema. Las pantallas nuevas y los rediseños autorizados reutilizan este lenguaje. No eliminar accesos para acercarse a una captura incompleta.

### Fuentes y orden de precedencia

1. Instrucciones expresas del usuario y decisiones aprobadas en el producto.
2. Esta guía, `apps/frontend/AGENTS.md`, los tokens de `globals.css` y las primitivas de `visual-system.ts`, mantenidos juntos.
3. [Prototipo Polymet](https://dev-untitled-pro-7u3spwv7.polymet.app/?tab=prestamos) y [canvas con código](https://polymet.ai/canvas/da023636-2600-4308-ac3e-9872c05a9bc5): consultar `src/index.css`, `src/polymet/components/client-header.tsx`, `profile-tab.tsx` y `src/polymet/lib/colors.ts` para medidas, jerarquía y comportamiento.
4. Specs y planes históricos describen decisiones pasadas; no autorizan volver a un estilo descartado.

Se revisaron el CSS y el encabezado del canvas. **El tema de Polymet usa `--primary: oklch(0.709 0.134 159)`, pero el Nuevo préstamo de la ficha local aprobado por el usuario usa el emerald-500 real de Tailwind v4. No son el mismo color.** La aprobación local prevalece: conservar el segundo como relleno global de acción. No tomar muestras de una captura ni reemplazarlo por `#10B981`, `#16B877`, `#0B8250` o el antiguo teal `#0B756B`.

### Verde oficial y roles de color

| Rol | Token estable | Valor exacto / utilidad |
|---|---|---|
| Relleno dominante aprobado | `--action-primary` | `oklch(69.6% 0.17 162.48)`; `bg-action-primary` |
| Hover del relleno dominante | `--action-primary-hover` | `oklch(59.6% 0.145 163.225)`; `hover:bg-action-primary-hover` |
| Texto del CTA aprobado | `--action-foreground` | `#FFFFFF`; `text-action-foreground` |
| Texto de contraste alternativo sobre el mismo verde | `--action-contrast-foreground` | `#092118`; `text-action-contrast-foreground` |
| Tinta verde legible sobre blanco/menta | `--primary` / `--primary-hover` (compatibilidad) | `#0B8250` / `#086C43` en claro; `#34D399` / `#4ADEA8` en oscuro; `text-primary` |
| Superficie suave / borde de marca | `--primary-soft` / `--primary-border` | `#EBFBF3` / `#B2EFD4` en claro; `#113325` / `#1E543D` en oscuro |

Los OKLCH anteriores están congelados en CSS: no depender de que una versión futura del framework conserve sus valores predeterminados. `#00BC7D` es solo una aproximación sRGB recortada para identificar el verde visualmente, **no** una sustitución exacta. Las utilidades `bg-emerald-500` / `hover:bg-emerald-600` de la ficha existente son equivalentes en la versión instalada; al crear o rediseñar controles usar los tokens semánticos.

El relleno aprobado se reutiliza en todos los módulos para acciones dominantes. No cambiar a otro verde por tratarse de Caja, Clientes o Inversionistas. Los textos, alarmas, estados, series de gráfica, carteras y acciones pastel conservan su función semántica: la aprobación del verde no convierte toda la UI en monocromo. Las superficies históricas de las secciones inferiores no redefinen el color de los botones.

**Contraste real:** el CTA blanco sobre el verde vivo reproduce la referencia aprobada, pero no alcanza 4.5:1 para texto pequeño. No declarar que esa combinación cumple AA ni oscurecer el fondo aprobado silenciosamente. Cuando el alcance requiera una variante AA, mantener el verde y usar `text-action-contrast-foreground`; conservar las tintas legibles para enlaces, etiquetas y cuerpos sobre blanco. `--text-inverse` no debe convertirse globalmente a tinta oscura porque también se usa en controles destructivos y superficies oscuras.

### Contrato de acciones, independiente del módulo

| Elemento | Tamaño y forma | Comportamiento |
|---|---|---|
| Acción rápida de icono | 44 × 44 px, `size-11 rounded-full`, icono 16–18 px | Hover: subir 2 px y `shadow-md`; nombre accesible y tooltip al hover/foco |
| CTA principal | Alto 44 px, `h-11 rounded-full px-5`, 14 px/600 | Mismo hover de elevación + sombra; relleno verde oficial y hover definido arriba |
| Control compacto operativo existente | Conservar 28–36 px cuando la tabla lo requiera | Foco visible y feedback consistentes; no agrandarlo por un cambio en tarjetas |
| KPI de solo lectura | Tarjeta o métrica | Sin elevación, cursor de acción, enlace ni affordance de clic |

Reutilizar `actionMotionClass`, `roundActionClass`, `roundActionTones` y `buttonVariants` de `apps/frontend/src/components/ui/visual-system.ts`.

- Duración de transición: **150 ms** (`duration-150 ease-out`). Elevación: **−2 px** (`hover:-translate-y-0.5`). No usar cambios de `top`, márgenes o alturas que muevan el resto del layout.
- Foco de teclado visible: `focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2`. El tooltip acompaña al icono y al foco; no sustituye `aria-label`.
- Deshabilitado/cargando: impedir duplicados, reflejar `disabled` o `aria-disabled` y suprimir elevación/sombra/navegación. Un ancla inactiva no conserva un `href` operativo.
- Movimiento reducido: `motion-reduce:translate-y-0 motion-reduce:transition-none`. En Tailwind v4, `transform-none` por sí solo no cancela la propiedad independiente `translate`.
- Usar `<a>` / `Link` para destinos y `<button type="button">` para abrir paneles o ejecutar acciones. Activación por teclado y foco correctos; no simular controles con `div`.
- La fila completa de acciones comparte el mismo feedback. Restaurar una función implica restaurar también su hover, foco, tooltip y estado deshabilitado.

### Colores de acciones rápidas aprobados

| Función | Claro | Oscuro |
|---|---|---|
| Llamar | `bg-sky-100 text-sky-700` | `dark:bg-sky-500/15 dark:text-sky-300` |
| WhatsApp / mensaje | `bg-emerald-100 text-emerald-700` | `dark:bg-emerald-500/15 dark:text-emerald-300` |
| Estado de cuenta | `bg-amber-100 text-amber-800` | `dark:bg-amber-500/15 dark:text-amber-300` |
| Perfil crediticio | `bg-teal-100 text-teal-700` | `dark:bg-teal-500/15 dark:text-teal-300` |
| Editar | `bg-violet-100 text-violet-700` | `dark:bg-violet-500/15 dark:text-violet-300` |
| Eliminar | `bg-rose-100 text-rose-700` | `dark:bg-rose-500/15 dark:text-rose-300` |

### Receta mínima reutilizable

```tsx
import { buttonVariants, roundActionClass, roundActionTones } from '@/components/ui/visual-system';
import { cn } from '@/lib/utils';

<button type="button" aria-label="Editar perfil" className={cn(roundActionClass, roundActionTones.edit)} onClick={openProfileEditor}>
  <Pencil className="size-4" aria-hidden="true" />
</button>
<Link href={newLoanHref} className={cn('inline-flex h-11 items-center gap-1.5 rounded-full px-5 text-sm font-semibold', buttonVariants.primary)}>
  <Plus className="size-4" aria-hidden="true" /> Nuevo préstamo
</Link>
```

En el código de producción se añaden los tooltips compartidos del contexto, permisos y estados reales. No copiar el store de ejemplo, datos ficticios, autenticación simulada ni cálculo financiero del prototipo.

### Comprobación antes de dar por terminado un rediseño

- Leer los componentes reales y preservar acciones, permisos, rutas, API, cachés y reglas de negocio; inventariar accesos antes/después.
- Usar el verde oficial para CTA y las formas/espacios de esta guía. Respetar el shell full-bleed y las excepciones aprobadas por pantalla.
- Comparar la UI renderizada en escritorio y móvil; comprobar todos los botones de una fila, hover/foco, teclado, carga, vacío, error y movimiento reducido. Revisar oscuro si se afectan colores compartidos.
- Ejecutar TypeScript, ESLint y pruebas pertinentes. No declarar fidelidad o contraste solo por coincidencia de clases.
- Las reglas de `AGENTS.md`, `apps/frontend/AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.github/copilot-instructions.md` y `.agent/rules/iwm-design-system.md` remiten a esta guía; evitar crear otra paleta independiente.

---

## 1. Principios Rectores

1. **Full-Bleed obligatorio al 100% del viewport:** la aplicación ocupa todo el ancho y alto (`min-h-screen bg-page`, `#F4F4FA` en claro / `#151422` en oscuro). **Prohibido** envolver la app con un marco, borde o fondo morado/decorativo exterior. El sidebar blanco nace pegado al borde izquierdo y el contenido al lienzo.
2. **Paleta Esmeralda Vivo + canvas frío + tarjetas blanco puro:** el relleno dominante es Verde IWM (`--action-primary`, sección 0), con tinta verde legible `--primary` y tinte menta (`#EBFBF3`) para ítems activos, acciones secundarias (`Cobrar`) y superficies suaves. Las tarjetas y paneles principales son blanco puro (`--card: #FFFFFF`) con `rounded-panel` y sombra `--shadow-card`. Los radios siguen la jerarquía semántica de la sección 4: no todas las clases `rounded-*` comparten el radio de tarjeta principal.
3. **Números primero:** toda cifra monetaria, porcentaje o contador usa `.tabular-nums` (`font-variant-numeric: tabular-nums lining-nums`). Los montos usan el componente `ScaledMoney`: prefijo `RD$` escalado a `0.64em` y atenuado, centavos atenuados cuando existen.
4. **Contraste verificado por rol:** las tintas semánticas de lectura se comprueban en `visual-system.test.ts`. La excepción del CTA blanco aprobado y su alternativa de contraste se documentan en la sección 0; no extrapolar la prueba de las tintas al relleno vivo.
5. **Densidad operativa limpia:** `gap-6` entre bloques principales, `gap-3.5`/`gap-4` entre KPIs, `p-5` en tarjetas, divisores capilares `border-border-soft` y sombras suaves; sin bordes pesados ni cajas anidadas innecesarias.
6. **Widgets siempre con estado:** ningún widget/pantalla puede mostrar ceros silenciosos ante error ni botones muertos. Obligatorios `Skeleton`, `Empty` y `Error` con reintento.
7. **Encabezados y columnas aprobados por el usuario:** en `/clientes`, mostrar solo el título `Clientes` y sus acciones (sin `LADO ACTIVO` ni subtítulo de deudores y puntualidad); cada fila muestra `#id` antes de la foto de perfil, datos del cliente, balance/estado y solo el conteo numérico de préstamos activos en la columna `Préstamos` (sin `PunctualityRing` ni textos `Excelente`/`Riesgo`), con paginación automática adaptable a la altura del viewport (`calculateClientPageSize` + filas `md:h-16` de `64 px` en escritorio y `5` filas en móvil) para evitar scroll vertical innecesario. En `/inicio`, conservar solo el saludo, sin `Resumen` ni narrativa sobre cobros o casos en seguimiento; la tira de 3 KPIs es de resumen, no clickeable, y muestra solo etiqueta y cifra; en `/clientes`, la tira de 4 KPIs de resumen (`Total clientes`, `Al día`, `Con atraso`, `Sin préstamo`) también es de solo lectura (no clickeable). Estas decisiones prevalecen sobre los textos del prototipo de Polymet.

---

## 2. Tokens de Color Exactos (Modo Claro y Modo Oscuro)

Todos los tokens viven en `apps/frontend/src/app/globals.css` y se exponen a Tailwind v4 vía `@theme inline` (`bg-page`, `bg-card`, `text-text-primary`, `bg-primary-soft`, `border-border-soft`, `text-state-danger`, etc.).

### Modo Claro (`:root` — Predeterminado)

| Rol | Token CSS | Hex exacto | Uso |
|---|---|---|---|
| Canvas / Página | `--page`, `--background` | `#F4F4FA` | Fondo general del workspace |
| Tarjeta / Panel | `--card`, `--surface-elevated` | `#FFFFFF` | Tarjetas Bento, sidebar, modales |
| Superficie sutil | `--surface-subtle` | `#F0EFF7` | Inputs, pills de filtro, filas hover, iconos de tarjeta |
| Superficie hover / track | `--surface-muted-ui` | `#EAE8F5` | Hover de controles, skeleton, track de barras |
| Borde capilar | `--border-soft`, `--border` | `#E6E5F0` / `#E2E1EC` | Bordes de tarjetas, divisores internos |
| Borde fuerte | `--border-strong-ui`, `--border-strong` | `#D8D6E6` | Inputs en reposo, scrollbar, botones outline |
| Tinta principal | `--text-primary`, `--ink` | `#201F36` | KPIs, títulos, etiquetas activas |
| Tinta secundaria | `--text-secondary` | `#53516C` | Subtítulos, ítems inactivos, tablas |
| Tinta muted | `--text-muted` | `#686681` | Fechas, placeholders, ejes, metadatos |
| Tinta subtle | `--text-subtle` | `#7E7C96` | Texto de baja jerarquía |
| Tinta verde legible / compatibilidad | `--primary`, `--primary-accent`, `--brand-600` | `#0B8250` | Links, texto, foco; para relleno oficial de CTA usar `--action-primary` (sección 0) |
| Hover de tinta de compatibilidad | `--primary-hover`, `--brand-800` | `#086C43` | Hover de tinta/enlaces; CTA usa `action-primary-hover` |
| Primario suave | `--primary-soft`, `--brand-100` | `#EBFBF3` | ítem activo del sidebar, botón `Cobrar`, badges |
| Borde primario | `--primary-border`, `--brand-200` | `#B2EFD4` | Bordes de botones soft y chips |
| Texto inverso | `--text-inverse`, `--ink-inverse` | `#FFFFFF` | Texto inverso en superficies oscuras; CTA usa `action-foreground` |
| Éxito | `--state-success` / `--state-success-bg` / `--state-success-dot` | `#0B8250` / `#EBFBF3` / `#16B877` | Éxito genérico, aprobado, ingresos; los badges de préstamos usan `loanStatusVisuals.CURRENT` |
| Advertencia | `--state-warning` / `--state-warning-bg` / `--state-warning-dot` | `#9A5508` / `#FEF4E4` / `#F59E0B` | Atrasado (`LATE`), atención |
| Peligro | `--state-danger` / `--state-danger-bg` / `--state-danger-dot` | `#BE123C` / `#FEECEF` / `#F43F5E` | Mora, egresos, acciones destructivas |
| Información | `--state-info` / `--state-info-bg` / `--state-info-dot` | `#1D4ED8` / `#EBF2FE` / `#3B82F6` | Pendiente (`PENDING`), avisos informativos |
| Neutro | `--state-neutral` / `--state-neutral-bg` / `--state-neutral-dot` | `#475569` / `#F0EFF7` / `#64748B` | Saldado / Pagado (`PAID`), inactivo, retirado, sin datos |
| Acento visual (relleno vibrante) | `--accent-lime`, `--highlight`, `--chart-interest` | `#16B877` / `#F5B938` / `#F5B938` | Punto de notificación nueva y serie de interés/meta |
| Series de gráfica | `--chart-outflow`, `--chart-muted` | `#F43F5E` / `#EAE8F5` | Salidas/egresos y series inactivas |
| Superficie caja plana | `--accent-lime-start` / `--accent-lime-end` | `var(--action-primary)` / `var(--action-primary)` | `.iwm-cash-card-gradient` (sólida, sin gradiente) |

### Modo Oscuro (`[data-theme='dark']`)

| Rol | Token CSS | Hex exacto |
|---|---|---|
| Canvas | `--page`, `--background`, `--surface` | `#151422` |
| Tarjeta | `--card` | `#1D1C2E` |
| Superficie elevada | `--surface-elevated` | `#232236` |
| Superficie sutil | `--surface-subtle` | `#25243A` |
| Superficie hover / track | `--surface-muted-ui` | `#2C2B44` |
| Borde capilar | `--border-soft`, `--border` | `#2E2D45` |
| Borde fuerte | `--border-strong-ui` | `#3E3C5C` |
| Tinta principal | `--text-primary` | `#F2F1FA` |
| Tinta secundaria | `--text-secondary` | `#ABA9C2` |
| Tinta muted / subtle | `--text-muted` / `--text-subtle` | `#8886A3` / `#767490` |
| Texto inverso | `--text-inverse` | `#092118` |
| Tinta verde oscura / compatibilidad | `--primary`, `--primary-accent` | `#34D399` |
| Hover de tinta de compatibilidad | `--primary-hover` | `#4ADEA8` |
| Primario suave / borde | `--primary-soft` / `--primary-border` | `#113325` / `#1E543D` |
| Éxito | `--state-success` / bg / dot | `#34D399` / `#113325` / `#34D399` |
| Advertencia | `--state-warning` / bg / dot | `#FBBF24` / `#352714` / `#FBBF24` |
| Peligro | `--state-danger` / bg / dot | `#FB7185` / `#3B1925` / `#FB7185` |
| Información | `--state-info` / bg / dot | `#60A5FA` / `#172742` / `#60A5FA` |
| Neutro | `--state-neutral` / bg / dot | `#CBD5E1` / `#27263D` / `#94A3B8` |
| Series de gráfica | `--chart-interest` / `--chart-outflow` / `--chart-muted` | `#FBBF24` / `#FB7185` / `#2A2940` |

En modo oscuro las tarjetas agregan `dark:ring-1 dark:ring-white/5` como borde sutil (sin border visible en claro).

### Superficies Insignia Planas (solo clases autorizadas)

| Clase CSS | Fondo exacto | Uso |
|---|---|---|
| `.iwm-net-margin-gradient` | `#E15B7C` (sólido, sin `linear-gradient`) | Token histórico disponible; **ya no se renderiza** en `/inicio` (la tarjeta `Margen neto` fue eliminada) |
| `.iwm-liquidity-gradient` | `var(--action-primary)` (sólido, sin `linear-gradient`) | Superficie histórica disponible; Inicio usa `action-primary` en Saldo en caja y una tarjeta blanca para Inversionistas |
| `.iwm-cash-card-gradient` | `var(--action-primary)` (sólido, sin `linear-gradient`) | Tarjeta de caja activa heredada del sistema |
| `.iwm-investor-hero-gradient` | `#5B4EE6` (sólido, sin `linear-gradient`) | Hero de expediente de inversionista, cabecera del pago rápido de intereses y riel de vista previa |
| `.iwm-client-hero-gradient` | `var(--action-primary)` (sólido, sin `linear-gradient`) | Hero de expediente de préstamo, carteras y solicitudes |
| `.iwm-collection-hero-gradient` | `var(--action-primary)` (sólido, sin `linear-gradient`) | Hero de la mesa de registro de cobros (`/prestamos/cobrar`) |

Los nombres de clase se conservan por compatibilidad aunque ya no aplican `linear-gradient`.

---

## 3. Tipografía y Formato RD$

- **Familia principal:** `Plus Jakarta Sans` (variable `--font-jakarta` de `next/font/google`, auto-hospedada) con fallback `'Nunito Sans'` (auto-hospedada vía `@font-face` en `/fonts/nunito-sans-latin.woff2`, pesos 400–800) y `system-ui, sans-serif`. El `body` aplica `var(--font-jakarta)` y antialiasing.
- **Alineación numérica obligatoria:** `.tabular-nums { font-variant-numeric: tabular-nums lining-nums; }` en todos los montos, porcentajes, contadores, fechas numéricas y columnas de tablas.

### Escala Tipográfica Real

| Nivel | Clase / Tamaño | Peso | Tracking | Uso |
|---|---|---|---|---|
| **KPI insignia** | `text-[32px]` / `text-[30px]` | Extrabold | `-0.03em` | Monto de la tarjeta insignia `Inversionistas` |
| **KPI hero** | `text-2xl` (`24px`) | Bold | `tight` | Título de página `h1` (único por vista) |
| **KPI tarjeta** | `text-[20px]` 2xl / `text-[17px]` base | Bold | `tight` | `Cartera activa`, `Cobrado hoy`, `Capital en mora` |
| **KPI compacto** | `text-[16px]` | Extrabold | Normal | `Saldo en caja hoy` |
| **Título de widget** | `text-[15px]` | Bold | `tight` | `Salud de la cartera`, `Entradas y salidas`, `Cobro rápido`, `Actividad reciente` |
| **Subtítulo / metadato** | `text-xs` (`12px`) / `text-[11px]` | Medium | Normal | Descripciones bajo títulos, fechas, ejes |
| **Cuerpo / filas** | `text-sm` (`14px`) / `text-[13px]` | Semibold / Medium | Normal | Tablas, formularios, navegación |
| **Etiqueta / badge / pill** | `text-[10px]`–`text-[11.5px]` | Bold / Semibold | `0.12em`–`0.14em` uppercase en eyebrows | `INVERSIONES`, grupos del sidebar, badges de riesgo |

### Tipografía verificada de `Salud de la cartera`

- **Título:** `Salud de la cartera` usa `15px` (`text-[15px]`) bold con `tracking-tight`.
- **Centro del donut:** etiqueta `ACTIVA` en `10px` semibold uppercase sobre el monto; el monto central usa `16px` (`text-base`) extrabold y `tabular-nums`, **sin** `tracking-tight` y **sin** margen superior (`mt-*`).
- **Leyenda:** nombre del estado `13px` semibold; metadato de conteo y porcentaje `11px` muted con `tabular-nums`.
- **Monto de leyenda:** `14px` semibold con `tracking-tight`; el prefijo `RD$` se renderiza a `0.62em` medium con opacidad `60` (`opacity-60`) y margen derecho `0.25em`.

### Formato Monetario (`ScaledMoney`)

Implementado en `apps/frontend/src/components/dashboard/widgets/polymet-analytics.tsx`:

- Envuelve la cifra en `span.tabular-nums`.
- **Prefijo `RD$`:** `span` interno `text-[0.64em] font-semibold opacity-65` (configurable con `prefixClassName`) y margen derecho `0.22em`; en superficies insignia planas se usa `prefixClassName="text-white/75"` o `text-white/80`.
- **Parte entera:** tamaño heredado, sin separador de miles localizado manualmente (`toLocaleString('en-US')`).
- **Centavos:** cuando `decimals > 0`, el fragmento decimal se renderiza en `span` con `text-[0.82em] font-semibold opacity-60` (`centsClassName`). En tarjetas de resumen se suele usar `decimals={0}`; en caja/ledger `decimals={2}`.
- **Signo:** prefijo opcional `+` o `−` (`sign`).
- **Convención:** KPIs macro `RD$ 1,245,000` (sin `.00` si es exacto); caja, recibos, amortización y movimientos con 2 decimales. Tendencias positivas/ingresos en `text-emerald-600`/`text-primary`; egresos/mora en `text-rose-600` o `text-state-danger`. Tooltips y formatos de apoyo usan `formatDop(value, { space: true, decimals })`.

---

## 4. Radios, Sombras y Espaciado

### Radios consistentes

El radio verificado de la tarjeta principal de Polymet es **`1.925rem` (`30.8px`)**, definido como token semántico en `apps/frontend/src/app/globals.css`:

```css
--iwm-radius-card: 1.925rem;
--radius-panel: var(--iwm-radius-card); /* alias */
```

Se expone a Tailwind vía `@theme inline` como la utilidad semántica `rounded-panel`. `rounded-3xl` es un **alias compatible** con el mismo radio (`30.8px`); para tarjetas y paneles principales blancos o insignia planos se utiliza `rounded-panel`. Los radios se asignan por rol, nunca con un override global indiscriminado.

| Elemento | Radio | Clase / Token |
|---|---|---|
| Tarjeta o panel principal (blanco o insignia plana: KPIs, widgets, secciones, rail, banner de error) | `1.925rem` (`30.8px`) | `rounded-panel` (`--iwm-radius-card: 1.925rem`; `--radius-panel` alias; `rounded-3xl` alias legado con el mismo radio) |
| Tarjetas internas / subtarjetas anidadas (filas, inputs de cobro, skeleton) | `20px` | `rounded-2xl` (configurado en `1.25rem`) |
| Modal, menú flotante, dropdown y panel de resultados | `20px` explícito | `rounded-[20px]` (no usar `rounded-panel` en menús) |
| Inputs e ítems de navegación; controles operativos compactos existentes | `12px` | `rounded-xl` (`--radius-control: 0.75rem`) |
| Controles compactos / cómodos | `10px` / `14px` | `--radius-control-compact: 0.625rem`, `--radius-control-comfortable: 0.875rem` |
| CTA pill, acciones rápidas circulares, buscador global, pills, avatares, puntos, contadores | `9999px` | `rounded-full` |
| Badges/contadores en sidebar y selects | `6px–8px` | `rounded-md` / `rounded-lg` |

Reglas de radios:

- **Fuente de verdad:** `--iwm-radius-card` / `--radius-panel` en `globals.css`. **Prohibido** hardcodear radios numéricos de tarjeta en componentes (`rounded-[24px]`, `rounded-[28px]`, `rounded-[30.8px]`, etc.) o duplicar el valor en estilos locales.
- **Sin override global:** no aplicar un radio general a `*`, a todas las clases `rounded-*` ni a contenedores genéricos; cada elemento consume la utilidad semántica que le corresponde.
- **Jerarquía:** tarjeta principal = `rounded-panel` (`30.8px`); subtarjeta anidada = `rounded-2xl` (`20px`); modal/menú = `rounded-[20px]` explícito; inputs/controles operativos = `12px`; botones de CTA y acciones rápidas = `rounded-full`; pills = `rounded-full`. No usar `rounded-panel` para botones, controles, pills ni menús.
- **Pills de directorio y KPIs de resumen:** en pantallas de directorio (`/clientes`, `/prestamos`, `/inversionistas`) las CTA principales de la cabecera de página usan el relleno `action-primary`; las CTA y las barras de filtros segmentados usan píldoras `rounded-full`, como en Polymet. Las tiras de KPIs de resumen en `/inicio`, `/clientes`, `/prestamos` y `/inversionistas` usan tarjetas `rounded-panel` con medallones de icono circulares (`rounded-full`) y son de solo lectura (no clickeables); en `/clientes` la tira de 4 KPIs es `Total clientes`, `Al día`, `Con atraso` y `Sin préstamo`.
- **Compatibilidad de superficies existentes:** algunos diálogos, calendarios, avisos flotantes, iconos y skeletons ya tenían un radio de `1.5rem` (`24px`). Se conserva explícitamente como `rounded-[1.5rem]` al separar esos elementos del antiguo `rounded-panel`/`rounded-3xl`; no son tarjetas principales ni deben heredar automáticamente su radio. Una tarea sobre tarjetas no autoriza rediseñar esos elementos.

### Elevación (sombras reales de `globals.css`)

| Token | Valor en claro | Valor en oscuro | Uso |
|---|---|---|---|
| `--shadow-soft` | `0 1px 2px rgba(42, 38, 72, 0.05)` | `0 2px 8px rgba(0, 0, 0, 0.24)` | Buscador, controles elevados, iconos |
| `--shadow-card` | `0 1px 2px rgba(42, 38, 72, 0.04), 0 8px 24px -12px rgba(42, 38, 72, 0.12)` | `0 1px 2px rgba(0, 0, 0, 0.25)` | **Sombra sedosa obligatoria** en todas las tarjetas `bg-card` |
| `--shadow-action` | `0 8px 18px -6px rgba(11, 130, 80, 0.34)` | `0 10px 20px rgba(0, 0, 0, 0.38)` | Botón/logo circular esmeralda, KPI circles |
| `--shadow-modal` | `0 24px 60px rgba(32, 31, 54, 0.2)` | `0 24px 60px rgba(0, 0, 0, 0.58)` | Modales, dropdown de perfil, centro de notificaciones |
| Sombras de tarjetas insignia planas | `0 18px 36px -16px rgba(7, 78, 83, 0.55)` (liquidez) / `0 18px 36px -14px rgba(239, 114, 130, 0.45)` (margen) | Igual | Solo tarjetas insignia |

### Espaciado y breakpoints

- Base `4px`: `p-5` en tarjetas, `p-3.5`/`p-4` en KPIs, `gap-6` entre secciones y columnas del grid de inicio, `gap-3.5`/`gap-4` entre KPIs, `space-y-6` en rail derecho y columna principal.
- Contenedor de página: `px-4 sm:px-6 xl:px-8`, `pb-10`, `pt-2` (móvil con barra superior de `64px`).
- Breakpoints: móvil `< 640px`, `sm 640px`, `lg 1024px` (sidebar fijo + topbar), `xl 1280px` (grid inicio 2 columnas + rail sticky + fecha visible), `2xl 1536px` (rail `344px`, KPIs más grandes).

---

## 5. Arquitectura del Shell (Sidebar `216px` + Topbar `76px`)

### Sidebar (`216px` expandido / `72px` colapsado; móvil drawer `224px`)

Archivo: `apps/frontend/src/components/layout/sidebar.tsx`.

- **Fondo:** `bg-card` blanco puro, texto `text-text-primary`, sin borde pesado; en oscuro `dark:border-r dark:border-border-soft`. Colapso persistido en `localStorage` (`sidebar-collapsed`). Ancho `w-[216px]` / `w-[72px]` con transición `200ms ease-out`.
- **Marca superior (arriba):** logo circular `h-9 w-9 rounded-full bg-action-primary text-action-foreground shadow-action` con texto `IW` (`text-[13px] font-extrabold tracking-tighter`), burbuja decorativa `bg-white/20` arriba a la derecha; al lado `Willians Marte` (`text-[15px] font-extrabold tracking-tight`) y debajo `INVERSIONES` (`text-[10px] font-semibold uppercase tracking-[0.14em] text-text-muted`). Enlace a `/inicio`.
- **Grupos y orden de navegación:** conservar todos los accesos y sus permisos. Operación: Inicio → Préstamos → Clientes → Cobranza → Nómina → Solicitudes. Finanzas: Inversionistas → Caja → Carteras → Reportes. Gestión: Recibos → Configuración. Los grupos vacíos por permisos no aparecen.
- **Ítems:** altura de 44 px, iconos Lucide de 18 px, etiqueta de 13 px y grupos discretos de 10 px. Inactivos con tinta secundaria; activo en cápsula menta `bg-primary-soft text-primary`, borde suave y acento lateral del verde oficial. Todos usan movimiento, foco y reducción de movimiento de `actionMotionClass`.
- **Contadores:** conservar los conteos reales de Cobranza y Solicitudes y sus permisos. No inventar ceros durante carga. Mantener las cachés existentes (120 s Cobranza, 300 s Solicitudes), precarga al hover/foco y coincidencia de Agenda con Cobranza. En modo colapsado, tooltip visible también al foco y nombre accesible con contador cuando existe.
- **Colapso:** control circular discreto junto a la marca; en modo compacto se apila debajo del logo. Mantener persistencia y anchos 216/72 px. El perfil permanece únicamente en topbar, nunca dentro del sidebar.
- **Perfil de usuario (top-right, no en el sidebar):** el menú de perfil es un componente compartido del shell (`app-shell.tsx`) renderizado en la esquina superior derecha de la topbar de escritorio y de la barra superior móvil, junto a `NotificationCenter`. El disparador es un **botón circular minimalista** (`size-10 rounded-full bg-action-primary text-action-foreground shadow-action`) que muestra **solo la primera inicial del usuario** (1 letra en mayúscula; sin píldora expandida, sin nombre/rol visibles, sin chevron ni punto verde). Al hacer clic abre un menú flotante `rounded-[20px]` con la ficha completa (nombre, correo, rol), `Configuración` (solo admin) y `Cerrar sesión` (`hover:text-state-danger`).
- **Móvil:** barra superior fija de 64 px con marca, notificaciones, perfil y menú. Drawer de 224 px implementado con Radix Dialog, título accesible, foco contenido, cierre visible, Escape y overlay; devolver foco al disparador. Cerrar el drawer al pasar al ancho de escritorio para evitar foco retenido en un panel oculto.

### Topbar (`76px` de altura, fija en escritorio)

Archivo: `apps/frontend/src/components/layout/app-shell.tsx`.

- **Posición:** `fixed right-0 top-0 z-30 hidden h-[76px] items-center bg-page/90 px-6 backdrop-blur-md lg:flex xl:px-8`, con `left-[216px]` (o `left-[72px]` colapsado) y transición `200ms`.
- **Izquierda — buscador global pill:** `GlobalSearch` con contenedor `max-w-[420px]`, input `h-11 rounded-full bg-card px-4 shadow-soft`, icono `Search` en `text-primary`, placeholder `Buscar cliente, préstamo, cédula...`, atajo `⌘K`/`Ctrl+K` en `<kbd>` `rounded-md bg-surface-subtle text-text-muted`, panel de resultados `rounded-[20px] border border-border-soft bg-card shadow-modal` (menú flotante, `20px` explícito) con debounce `250ms` y roles como pills.
- **Derecha (en orden):**
  1. **Fecha en español:** `Intl.DateTimeFormat('es-DO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })` renderizada con `capitalize text-xs font-medium text-text-muted`, visible desde `xl`.
  2. **Botón menta `Cobrar ⌘J`:** enlace a `/prestamos/cobrar`, `h-10 rounded-xl bg-primary-soft px-3.5 text-sm font-semibold text-primary hover:bg-primary-border/60`, icono `HandCoins` y `<kbd>` `⌘J` (`bg-card/80 text-[10px] text-primary/80`). Atajo global `⌘J`/`Ctrl+J` registrado en `AppShell`.
  3. **Cambio de tema:** botón `h-10 w-10 rounded-xl text-text-secondary hover:bg-surface-muted-ui hover:text-text-primary` con iconos `Moon`/`Sun`; alterna `data-theme` en `<html>` y guarda preferencia en `localStorage`.
  4. **Notificaciones:** `NotificationCenter` con campana `h-10 w-10 rounded-xl`, **punto rosa** `h-2 w-2 rounded-full bg-rose-500 ring-2 ring-page` cuando hay no leídas, panel `rounded-[20px] border border-border-soft bg-card shadow-modal`.
  5. **Perfil de usuario (`ProfileMenu`):** al extremo derecho, después de `NotificationCenter`. **Botón circular** `size-10 rounded-full bg-action-primary text-action-foreground shadow-action` que muestra **solo la primera inicial** del usuario (sin nombre, rol, chevron ni punto verde); abre un menú flotante `rounded-[20px]` con la ficha completa (nombre, correo, rol), `Configuración` (admin) y `Cerrar sesión` (`hover:text-state-danger`). Nunca se ubica en el footer del sidebar.
- **Contenido principal:** `<main>` con `bg-page`, `lg:pt-[76px]`, `lg:ml-[216px]` (o `72px` colapsado) y `pt-[calc(4rem+env(safe-area-inset-top))]` en móvil. El padding horizontal lo aporta cada página (`px-4 sm:px-6 xl:px-8`).

---

## 6. Componentes, Gráficas Recharts y Estados Obligatorios

### Tarjetas

- `Card` (`components/ui/card.tsx`): `rounded-panel bg-card text-text-primary shadow-card transition-colors dark:ring-1 dark:ring-white/5`. Es el panel principal; no usar `rounded-panel` en tarjetas anidadas dentro de él.
- `CardHeader`: `border-b border-border-soft px-5 py-4`; icono opcional en `h-9 w-9 rounded-xl bg-surface-subtle text-text-primary`; título `text-[15px] font-semibold tracking-[-0.01em]`; subtítulo `text-xs leading-5 text-text-muted`.
- `CardContent`: `px-5 py-4`. `MetricCard`: `p-5` con valor `text-[22px] font-bold tabular-nums`.
- Las secciones de dashboard replican el patrón directamente: `section.rounded-panel.bg-card.p-5.shadow-card.dark:ring-1.dark:ring-white/5`. Las tarjetas insignia planas también usan `rounded-panel` (no `rounded-[28px]`). Las subtarjetas internas (filas, inputs de cobro, skeleton de filas) usan `rounded-2xl` (`20px`).

### Botones y controles

Variantes oficiales en `visual-system.ts`: todas incluyen `actionMotionClass`; las clases de la tabla indican su color y superficie.

| Variante | Clases | Uso |
|---|---|---|
| `primary` | `bg-action-primary text-action-foreground hover:bg-action-primary-hover` + `actionMotionClass` | Acción dominante con el verde aprobado |
| `secondary` | `bg-surface-muted text-text-primary hover:bg-primary-soft` | Acción alternativa |
| `outline` | `border border-border text-text-primary hover:bg-primary-soft` | Acción secundaria |
| `ghost` | `text-text-secondary hover:bg-primary-soft` | Iconos y acciones terciarias |
| `danger` | `bg-state-danger text-text-inverse hover:opacity-90` | Acciones destructivas |
| `soft` | `border border-primary-border bg-primary-soft text-primary hover:bg-primary-border` | Acción financiera secundaria (`Cobrar`) |

Tamaños: `compact h-9 px-4 text-xs`, `default h-11 px-6 text-sm`, `comfortable h-12 px-7 text-sm`. Controles de formulario: `compact h-[42px] rounded-control-compact`, `default h-11 rounded-control`, `comfortable h-[52px] rounded-control-comfortable`. Focus visible global: `outline: 2px solid var(--primary-accent); outline-offset: 2px`.

### Badges de estado (sin punto; clases de `loan-status-visuals.ts`)

Los badges de estado de préstamos y clientes son píldoras limpias de solo texto, **sin puntito decorativo interior**, y siguen la paleta oficial **Propuesta B**, unificada en `apps/frontend/src/lib/loan-status-visuals.ts` (`loanStatusVisuals`) y aplicada en todo el frontend, típicamente `inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold`:

| Estado | Caso | Badge |
|---|---|---|
| A tiempo / Al día | `CURRENT` | `bg-action-primary text-action-foreground` |
| Pendiente (separado de Saldado) | `PENDING` | `bg-blue-600 text-white dark:bg-blue-500 dark:text-white` |
| Atrasado | `LATE` | `bg-amber-300 text-amber-950 ring-1 ring-inset ring-amber-400/80 dark:bg-amber-400 dark:text-amber-950 dark:ring-amber-300/70` |
| Vencido (máxima prioridad visual) | `EXPIRED` | `bg-rose-700 text-white dark:bg-rose-600 dark:text-white` |
| Saldado / Pagado / Terminado | `PAID` | `bg-surface-muted-ui text-text-primary ring-1 ring-inset` |

Esta regla reemplaza las variantes translúcidas previas de cobranza (`bg-rose-500/12 …` / `bg-amber-400/20 …`). Para estados no listados (inactivo, retirado, castigado) se mantiene el tono neutro: `bg-state-neutral-bg text-state-neutral`, también sin puntito.

### Anillos de riesgo (`RiskRing`)

- SVG `36×36` (`viewBox="0 0 36 36"`), `circle` radio `14`, `strokeWidth 3`, `strokeLinecap="round"`, rotado `-90deg`, track `var(--border-soft)` y arco coloreado según grado; letra centrada `text-[11px] font-extrabold`.
- Grados: **A** (excelente/al día, verde `#10B981`, arco completo), **B** (leve, azul `#3B82F6`, 75%), **C** (alto, ámbar `#F59E0B`, 50%), **D** (urgente o `>45 días` de atraso, rosa `#F43F5E`, 25%). En la implementación actual los niveles `URGENT`/`>45d` → D, `HIGH`/`>15d` → C, resto → B; A queda reservado para cartera al día.
- `title={`Riesgo ${letter}`}` para accesibilidad y tamaño `h-9 w-9`.

### Gráficas Recharts

- **Donut redondeado (`Salud de la cartera`):** `PieChart` con `innerRadius="64%"`, `outerRadius="88%"`, `paddingAngle={4}` cuando hay más de una porción, `cornerRadius={8}`, `startAngle={90}`, `endAngle={-270}`, `stroke="none"`. Colores de porciones: Al día `#10B981`, Atrasado `#F5B938`, Vencido `#F43F5E`; fallback vacío `#E6E5F0` (`Sin cartera`). Centro superpuesto: etiqueta `ACTIVA` (`text-[9px] font-bold uppercase tracking-[0.12em]`) y monto entero `tabular-nums`. Leyenda con punto de color (`bg-emerald-500`, `bg-amber-400`, `bg-rose-500`), conteo y porcentaje.
- **Barras de caja y cobros (`EntradasSalidasChart`):** `BarChart` agrupado con extremos superiores redondeados, eje de importes y tooltip real. Serie principal `var(--action-primary)`, secundaria `var(--state-danger-dot)`. En semana: Entradas/Salidas de caja; en 12 meses: Cobrado/Esperado, sin presentar expectativas como egresos. Tabla equivalente accesible a lectores de pantalla.
- **Grid punteado:** `CartesianGrid stroke="var(--border-soft)" strokeDasharray="4 6" vertical={false}` (solo líneas horizontales). Ejes sin línea ni ticks (`axisLine={false}`, `tickLine={false}`), ticks `fill: 'var(--text-muted)', fontSize: 11`; eje Y con `tickFormatter` compacto (`12k`) y `domain={[0, max => Math.max(max, 10000)]}`.
- **Tooltip flotante:** `borderRadius: '14px'`, `border: '1px solid var(--border-soft)'`, `background: 'var(--card)'`, `color: 'var(--text-primary)'`, `fontSize: '12px'`, `boxShadow: 'var(--shadow-card)'`; montos con `formatDop(value, { space: true, decimals: 0 })`.
- **Barras de composición:** barras segmentadas `h-1.5 rounded-full bg-white/20` con segmentos blancos de opacidad decreciente (`bg-white`, `bg-white/55`, `bg-white/25`), disponibles para tarjetas insignia planas; el uso previo en `Margen neto` es histórico y ya no se renderiza en `/inicio`.
- **Leyendas:** punto `h-2.5 w-2.5 rounded-full` + etiqueta `text-xs font-medium text-text-secondary`.

### Estados Obligatorios (`Skeleton`, `Empty`, `Error`)

1. **Skeleton:** bloques `animate-pulse` con el radio y proporción exactos del widget (`rounded-panel bg-card` para tarjetas KPI/paneles principales, `rounded-full` para donut, `rounded-xl`/`rounded-2xl bg-surface-muted-ui` para filas internas, `bg-white/15` o `bg-white/20` dentro de tarjetas insignia planas). Nunca pantallas vacías ni spinners sueltos.
2. **Empty:** superficie suave (`rounded-2xl bg-surface-subtle px-5 py-8 text-center` o texto centrado `text-xs text-text-muted`) con título corto, una línea explicativa y acción sugerida cuando aplique (ej. `Cartera sin alertas urgentes` / `No hay cobros coincidentes.`).
3. **Error:** banner `rounded-panel border border-state-danger/25 bg-state-danger-bg px-5 py-4 text-state-danger` con icono `AlertTriangle`, mensaje claro y botón `Reintentar` (`h-9 rounded-xl bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft`) conectado al `retry` del cache. **Prohibido** silenciar el error mostrando `RD$ 0` o listas vacías sin explicación.

---

## 7. Arquitectura Oficial de Inicio (`/inicio`)

Implementada en `apps/frontend/src/components/dashboard/dashboard-home.tsx`, `widgets/polymet-analytics.tsx` y `widgets/polymet-right-rail.tsx`. La aprobación vigente de Inicio conserva todos los accesos, el verde oficial y los datos reales.

### Orden y distribución

- Shell full-bleed sin marco exterior; raíz `bg-page px-4 sm:px-6 xl:px-8`, separación principal de 24 px.
- Cabecera a todo el ancho: solo `Buen día, {firstName}` y los accesos existentes **Cobrar** y **Nuevo préstamo**, según permisos. CTA pill de 44 px; Nuevo préstamo usa `bg-action-primary`; ambos reutilizan `actionMotionClass`. No reintroducir Resumen ni subtítulo narrativo.
- DOM único en orden operativo para móvil: **cabecera → caja/cobro rápido → indicadores, salud, inversionistas, gráfica y prioridades → actividad reciente**. No duplicar widgets/búsquedas con dos versiones responsive.
- En escritorio (`xl`), grid con columna principal flexible y columna derecha de 340 px. Caja y cobro rápido quedan a la derecha del resumen; actividad aparece debajo. Las tres tarjetas de operación son independientes, con `rounded-panel`, sin el antiguo panel blanco gigante que las envolvía. No fijar dos tarjetas sticky de forma que se solapen.
- Se conserva una sola consulta `getDashboardHome(todayInOffice())` y el precalentamiento de cachés existente. Sin datos tras un error, mostrar el error y Reintentar, no widgets de ceros. Si falla una actualización con caché disponible, conservarla e indicarlo. No mostrar Caja ni acceso Cobrar a roles sin su permiso.

### Indicadores y análisis

1. **Tres KPIs de solo lectura:** Cartera activa, Cobrado hoy y Capital en mora. Tarjetas blancas redondeadas, cifras `ScaledMoney` más protagonistas y medallones pastel verde/ámbar/rosa. Sin enlaces, elevación, tercera fila ni métricas inventadas.
2. **Salud de la cartera:** conservar el indicador y la distribución reales de Al día/Atrasado/Vencido, sus importes y estados; un rediseño no modifica cálculos ni reclasifica datos.
3. **Inversionistas:** tarjeta blanca con cifra principal de intereses pendientes y bloques suaves ámbar/lavanda para capital captado, costo mensual y activos. Conservar **Ver todos**, **Pendientes / Próximos**, cobertura, alertas de retiros programados y enlaces a inversionistas. Mantener estados de carga, vacío, error/reintento y restricción por permisos. No revertir a la antigua tarjeta sólida violeta/verde por una spec histórica.
4. **Gráfica:** barras agrupadas y redondeadas en verde aprobado y rosa, eje monetario y tooltip con datos reales. Conservar controles **7 días / 12 meses** y selección automática de rango. Siete días muestra entradas/salidas de `cashWeek`; doce meses muestra cobrado/esperado de `monthlyCollections`, con título y leyenda correspondientes. No inventar salidas mensuales. Hay carga, vacío, error/reintento, restricción de caja y una tabla accesible equivalente.
5. **Prioridades de cobranza:** conservar orden, nombres/enlaces de cliente, préstamo, mora, importe y **Ver cola completa** hacia `/cobranza`. Con teléfono válido, mostrar **Llamar y WhatsApp** como acciones circulares pastel con tooltip, nombre accesible, hover y foco uniformes; mantener **Cobrar** y su préstamo preseleccionado. No elevar la fila entera ni ocultar accesos existentes.

### Tres tarjetas de operación independientes

- **Saldo en caja:** superficie `bg-action-primary`, enlace real a `/caja`, saldo con dos decimales, entradas/salidas reales y estados de carga/error. El verde viene del mismo token que Nuevo préstamo.
- **Cobro rápido:** tarjeta blanca, buscador pill por nombre o número, coincidencia insensible a acentos/múltiples palabras, búsqueda remota existente con debounce de 220 ms, deduplicación por préstamo y enlaces de cobro intactos. Conservar carga, vacío, error y reintento; una búsqueda tardía no debe reemplazar una más reciente.
- **Actividad reciente:** tarjeta blanca separada, hasta cinco movimientos reales con categoría/persona, signo, importe y hora. Mantener fallback a auditoría y **Ver caja** cuando exista permiso. No representar ausencia de permiso o fallo como cero movimientos.

`QuickOperationCards` mantiene caja/cobro rápido y un único estado de búsqueda. `RecentActivityCard` se ordena de forma independiente; `OperacionDiariaCard` queda como wrapper compatible. `MargenNetoCard` sigue fuera de Inicio.

---

## 8. Reglas de Implementación y Orquestación Multi-Agente

### Tokens y estilos

- **Un solo origen de verdad:** todos los colores, radios, sombras y fuentes se definen en `apps/frontend/src/app/globals.css` y se consumen con utilidades Tailwind semánticas (`bg-page`, `bg-card`, `text-text-primary`, `bg-primary-soft`, `border-border-soft`, `text-state-success`, `shadow-card`, `rounded-panel`, etc.). **Prohibido** hardcodear hex arbitrarios nuevos o radios numéricos de tarjeta en componentes; el radio de tarjeta principal se consume siempre desde `--iwm-radius-card` / `--radius-panel` (`rounded-panel`). Los colores de datos de gráficas (series, estados, grados de riesgo) deben centralizarse y coincidir con los tokens aprobados.
- **Dark mode:** usar `dark:` sobre tokens semánticos y `dark:ring-1 dark:ring-white/5` en tarjetas; nunca colores claros fijos que rompan el modo oscuro.
- **CSP y estilos inline:** preferir clases Tailwind y CSS variables. Librerías que generan estilos inline (Recharts, etc.) deben quedar contempladas en `middleware.ts`; los estilos inline solo se aceptan para valores dinámicos puntuales (anchos de barra, alturas decorativas, colores de celda ya tokenizados).
- **Componentes acotados:** separar lógica de datos de componentes presentacionales reutilizables; mantener archivos enfocados y sin duplicar patrones de tarjeta/KPI/badge.

### Flujo obligatorio para cualquier IA antes de modificar UI

1. **Leer antes de escribir:** este documento completo, los tokens reales de `apps/frontend/src/app/globals.css` y las primitivas compartidas de `apps/frontend/src/components/ui/` (`Card`, botones/`visual-system.ts`, badges, estados `Skeleton`/`Empty`/`Error`) y del shell. No inventar tokens, radios ni clases.
2. **Cambiar con semántica:** usar `rounded-panel` para paneles principales, `rounded-2xl` para subtarjetas anidadas, `rounded-[20px]` explícito para modales/menús, `rounded-xl` para controles y `rounded-full` para pills; obtener el radio de tarjeta solo del token CSS.
3. **Verificar el resultado renderizado:** comprobar la pantalla en el navegador (escritorio y móvil, claro y oscuro cuando aplique), incluyendo estados `Skeleton`/`Empty`/`Error`, sin marcos exteriores ni textos eliminados de Inicio/Clientes; luego ejecutar las comprobaciones del frontend antes de cerrar la tarea.

### Rendimiento de datos: `useClientCache` + `client-cache`

- **Obligatorio** usar `useClientCache(key, fetcher, ttl)` (en `apps/frontend/src/lib/use-client-cache.ts`) para lecturas de API en cliente, en lugar de `useEffect` + `fetch` manuales, para eliminar doble fetch (StrictMode/montajes repetidos), deduplicar solicitudes en vuelo (`fetchClientCache` en `client-cache.ts`) y mostrar datos cacheados de inmediato (`readClientCache`).
- **Claves y TTL:** claves estables y específicas (ej. `dashboard-overview`, `cash:${fecha}`, `dashboard-cash-week:${fecha}`, `dashboard-audit`, `sidebar-requests-count`). TTL de referencia: `60_000` en overview, semana de caja, inversionistas, auditoría y contador de solicitudes; `30_000` en caja del día (`defaultTTL`). Datos administrativos se condicionan por rol (claves `*-empty` para no administradores).
- **Invalidación:** tras mutaciones (cobros, movimientos, aprobaciones), invalidar con `invalidateCache(key)` o `invalidateCachePrefix(prefix)` (reexportados desde `use-client-cache.ts`) para evitar cargas lentas o datos obsoletos.
- **Estados y reintento:** cada hook expone `{ data, loading, error, retry }`; los widgets deben mapear `loading` a su `Skeleton`, `error` sin datos a `Error` con botón que llame `retry`, y datos vacíos reales a `Empty`. Evitar mostrar ceros mientras `loading` es true.

### Orquestación Multi-Agente (`AGENTS.md`)

- Según la regla vigente en `AGENTS.md`, toda solicitud de programación debe apoyarse en el subagente DeepSeek/OpenCode antes de finalizar: `opencode run --pure -m opencode/deepseek-v4.1-flash-free` (consulta breve en tareas triviales; delegación de análisis o implementación en tareas no triviales).
- **Reintentos:** si la ejecución del subagente falla, devuelve salida incompleta o no cumple las restricciones (por ejemplo, tocar archivos fuera de su propiedad o usar tokens obsoletos), se debe reintentar con instrucciones acotadas y contexto exacto de archivos; no se acepta un resultado parcial sin verificar.
- El agente principal (Codex/host) conserva la responsabilidad final: revisa el diff, valida que solo se modificaron los archivos permitidos, ejecuta pruebas (`visual-system.test.ts`, typecheck/lint del frontend) e integra el resultado.
- Antes de tocar UI, leer este documento y los archivos reales de referencia (`globals.css`, `card.tsx`, shell y widgets) para no inventar tokens ni clases.

---

## 9. Centro de cobranza

`/cobranza` conserva título de 24 px/700 y separación de 24 px entre bloques; el panel derecho mide 320 px. La semana usa siete columnas, separación de 8 px y celdas `rounded-2xl`, con importes secundarios visibles desde `sm`. Las filas de la cola son superficies compactas `rounded-2xl`, con relleno vertical de 14 px, separación de 16 px y avatar circular de 36 px. Los paneles principales de progreso y alertas usan `rounded-panel`. Los importes de fila son de 15 px/600 con prefijo RD$ a `0.62em`, peso 500 y opacidad 60 %. Los controles de fila usan `rounded-xl`; el indicador de puntualidad usa `appearance="polymet"`. Conservar la vista Agenda y tareas, los filtros reales, las promesas y las acciones operativas aunque no aparezcan todas en el prototipo.

## 10. Patrón de Pantallas de Detalle

Aplicable a `/inversionistas/[id]`, `/inversiones/[id]`, `/clientes/[id]`, `/prestamos/[id]` y cualquier expediente individual.

1. **Cabecera por contexto (el expediente de cliente usa la tarjeta con franja y avatar de la sección 18):** título, estado (badge de solo texto, sin punto), metadatos en una línea y acciones viven directamente sobre el canvas `bg-page`, sin añadir una tarjeta redundante cuando el diseño de esa pantalla sea de cabecera abierta. Separación vertical de `20px–24px` antes del contenido; botones de acción alineados a la derecha.
2. **Franja financiera para detalles sin receta específica (excepto Clientes, Inversionistas y Préstamos):** un solo contenedor horizontal protagonista (`rounded-panel border border-border-soft overflow-hidden`) en lugar de 3–4 tarjetas KPI apiladas:
   - **Bloque protagonista izquierdo (~34%):** fondo de marca `bg-action-primary text-action-foreground` (o `bg-primary-soft text-primary` en variantes suaves), monto principal hero en `tabular-nums`/`ScaledMoney` con centavos atenuados y punto de estado (`bg-state-success-dot` o variante semántica), más una línea de contexto.
   - **Métricas complementarias derecha (~66%):** superficie `bg-card` dividida por divisores verticales capilares (`divide-x divide-border-soft`), con cada cifra apareciendo **una sola vez** en toda la vista y alineada en la misma línea base (etiqueta `text-[11px] text-text-muted`, valor `tabular-nums`).
3. **Jerarquía de acciones:** un CTA dominante en verde oficial, acciones secundarias circulares/pill por función y menú para utilidades adicionales. Conservar los accesos visibles aprobados; no hay un límite genérico de dos secundarios que permita ocultar botones de la ficha. Acciones destructivas en `danger` con confirmación.
4. **Pestañas:** conservar el patrón aprobado de cada pantalla. La ficha del cliente usa pills segmentadas, no tabs underline impuestas por una regla genérica. Mantener navegación por teclado, estado activo y contadores reales.
5. **Tablas tipo estado de cuenta:** filas con `divide-y divide-border-soft`, cabecera `text-[11px] font-semibold uppercase tracking-wide text-text-muted`, importes alineados a la derecha con `tabular-nums`, fechas/estados con badges semánticos sin punto, hover `hover:bg-surface-subtle`; sin tarjetas grises anidadas dentro de tarjetas blancas. En móvil, permitir scroll horizontal (`overflow-x-auto`) o convertirlas en filas apiladas legibles; conservar siempre estados `Skeleton`, `Empty` y `Error`.
6. **Expediente de cliente (`/clientes/[clientId]`):**
   - **Cabecera aprobada:** tarjeta blanca a todo el ancho, franja decorativa, avatar circular solapado, nombre en dos pesos, datos de contacto inferiores y fila completa de acciones circulares. Ver la sección 18; no reintroducir avatar cuadrado, badge Activo, franja financiera única ni menú que esconda Estado de cuenta/Perfil crediticio/Eliminar.
   - **Métricas y tabla:** conservar los widgets y datos reales de la pantalla. La guía general no autoriza reemplazar métricas por ejemplos del prototipo ni alterar el cálculo financiero.
   - **Bloque operativo único (`rounded-panel` a todo lo ancho y alto adaptable):** tarjeta principal que contiene las pestañas (`Préstamos`, `Tarjetas`, `Documentos`, `Notas`, `Historial`, `Perfil`, activa en esmeralda vibrante `bg-action-primary text-action-foreground shadow-action`) sin riel lateral competidor, cronograma limpio, bóveda de documentos con captura QR y notas internas. Se extiende verticalmente hacia abajo (`flex-1`) ocupando la altura disponible del viewport para evitar espacios vacíos debajo cuando hay pocos préstamos, sin recortar el contenido si crece. En la pestaña `Préstamos`, sin el texto repetido `N préstamos activos` a la derecha de las pestañas; la tabla muestra **10 columnas en una sola fila horizontal compacta (`py-2`, botones `h-7`/`size-7`, badge `min-h-6`) por orden de prioridad**: `Préstamo` (`#código` + cartera truncada), `Fecha`, `Estado` (sin punto), `Saldo`, `Cuotas`, `Capital`, `Tasa` (solo el porcentaje mensual, sin texto adjunto), `Frecuencia` (`Mensual` / `Quincenal` / `Semanal` / `Diario` / `Trimestral`, en su propia columna separada de `Tasa`), `Tipo` (`Indefinido` / `Tasa fija` / `Sin intereses`) y `Acciones` (`Cobrar`, desplegar cuotas y `⋯`). Cada préstamo se muestra como una **fila completa de borde a borde** dentro de la tabla (`border-b`, sin márgenes laterales ni `rounded-2xl` flotante) cuyo color de fondo llena toda la fila según su cartera (`getLoanPortfolioVisual` / `getLoanPortfolioBarColors`, y gris neutro suave `bg-surface-subtle/70` para `General`), con tipografía legible (`14px`–`15px`, `tabular-nums`) y sin `border-l-4`. Los préstamos se ordenan cronológicamente con los más nuevos siempre al final (abajo). En la columna `Cuotas`, los préstamos indefinidos muestran pagadas/x (p. ej. `1/x`) con un badge compacto `-N` cuando tienen cuotas en atraso. Cuando un préstamo está saldado (`PAID`), su fila cambia a una barra gris neutra (`bg-surface-subtle/90`, sin tinte de cartera) y los préstamos saldados permanecen ocultos por defecto (sin eliminarse) detrás de un control desplegable anclado al pie (`Mostrar saldados (N)` / `Ocultar saldados (N)`) para no mezclar el historial pagado con los préstamos activos.
7. **Expediente de inversionista (`/inversionistas/[id]`, Polymet 1:1):**
   - **Hero insignia full-width (`.iwm-investor-hero-gradient rounded-panel`):** superficie plana violeta `#5B4EE6` con avatar `rounded-[22px]`, nombre, pill translúcido de meses pendientes/estado, metadatos reales (`teléfono`, `cédula`, `Inversionista desde ...`), `WhatsApp` translúcido, CTA blanco `Pagar intereses` y franja inferior de 4 KPIs (`Capital activo`, `Le pagamos al mes`, `Le debemos`, `Ha recibido en intereses`).
   - **Rejilla de 2 columnas (`xl:grid-cols-[minmax(0,1fr)_320px]`):**
      - **Columna izquierda:** encabezado abierto `Inversiones N` + `+ Nueva inversión`, tarjetas `rounded-panel` por inversión con 4 métricas en línea, tira visual de 12 meses (`Pagado` esmeralda, `Pendiente` rosa, `Próximo corte` ámbar punteado) y acciones `Sumar capital` / `Pagar N meses`; debajo, tarjeta `Historial y comprobantes` con filtros `Todo | Intereses | Capital` y descarga de recibo real.
      - **Nueva inversión en sitio:** `+ Nueva inversión` abre `QuickNewInvestmentModal` (`rounded-[20px]`) sin salir del expediente, con vista previa en vivo del retorno mensual, selección de plazo mediante `PolymetPillGroup` y `InvestmentReceiptModal` opcional al confirmar.
      - **Pago rápido de intereses (`InvestorPaymentDialog`):** modal Polymet `rounded-[20px]` con cabecera `.iwm-investor-hero-gradient` (título, pill translúcido `Mesa completa` en una línea y botón circular de cierre), tarjeta de saldo `.iwm-liquidity-gradient`, inputs suaves `bg-surface-subtle`, métodos de pago y acciones en píldoras `rounded-full` en Esmeralda Vivo (sin botones negros ni hex hardcodeados).
     - **Riel derecho fijo de `320px` (4 tarjetas `rounded-panel`):** `Próximo corte` (disco circular esmeralda + cuenta regresiva), `Datos de pago` (cuenta, método preferido, días de corte), `Rentabilidad para el inversionista` (tasa anualizada violeta + barras por inversión) y `Notas y documentos` (nota ámbar editable + lista de documentos + subida directa).
8. **Expediente de préstamo (`/prestamos/[id]`):**
   - **Hero insignia full-width (`.iwm-client-hero-gradient rounded-panel`):** superficie plana esmeralda `var(--action-primary)` con círculos translúcidos, identidad clicable del cliente, píldora de cartera, acciones translúcidas (`Ver perfil`, `WhatsApp`, `Llamar`, `Recibo desembolso`), CTA blanco `+ Registrar cobro` y 4 KPIs (`Balance pendiente`, `Próxima cuota`, `Capital original`, `Mora acumulada`).
   - **Tira visual de cuotas a color (`rounded-panel`):** gemela de la tira de 12 meses de Inversionistas (`bg-emerald-500` pagada, `bg-rose-500` vencida/atrasada, `border-amber-400` punteada próxima cuota) con accesos rápidos `Saldar / Cotizar` y `Editar / Cartera`.
   - **Workspace único (`rounded-panel` full-width con 5 pestañas en píldoras, activa en esmeralda `bg-action-primary text-action-foreground`):** `Cuotas`, `Recibos` (`LoanPaymentReceiptModal` + `EditPaymentReceiptModal` vía `PATCH /api/v1/payments/:id`), `Editar` (cartera, mora, notas y suma de capital en sitio), `Cobranza` y `Resumen`, con medallas circulares de color en los encabezados.

## 11. Patrón de Formularios de Creación y Edición

Compartido por `/clientes/nuevo`, `/clientes/[id]/editar`, `/prestamos/nuevo` e `/inversionistas/nuevo` (y sus variantes de edición y nueva inversión). Toda pantalla de alta o edición sigue la misma arquitectura editorial de dos columnas.

- **Lienzo full-bleed:** `min-h-screen w-full bg-page px-4 pb-12 pt-2 font-sans text-text-primary sm:px-6 xl:px-8`. Sin marco exterior ni ancho máximo global.
- **Cabecera abierta:** `PolymetFormHeader` (`apps/frontend/src/components/ui/polymet-form-primitives.tsx`) con enlace de regreso, título de 24 px/700 y acciones alineadas a la derecha como píldoras `rounded-full`. El título describe la tarea; no se añade subtítulo de marketing. Acciones: secundaria outline `border-border-soft bg-card shadow-soft`, acción suave `bg-primary-soft text-primary` y CTA principal `bg-action-primary text-action-foreground shadow-action`. Nunca usar botones negros `bg-text-primary`.
- **Rejilla:** `grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]`; columna izquierda `min-w-0 space-y-6` y riel derecho `space-y-6 xl:sticky xl:top-[84px]`.
- **Secciones:** `PolymetFormSection` con `rounded-panel bg-card p-6 shadow-card` y sin borde duro; encabezado con badge circular pastel (`rounded-full`, tono `teal`/`violet`/`emerald`/`amber`/`rose`), título 15 px/700 y `action` opcional (p. ej. foto de perfil). Divisores internos con `border-t border-border-soft pt-5`.
- **Campos:** `PolymetField` para etiqueta 13 px/600, marca `required` y helper. Inputs con `polymetInputClass` (relleno suave `bg-surface-subtle`, foco `ring-primary/15`) y textareas con `polymetTextareaClass`. Anexos como `RD$` o `%` viven dentro de un contenedor `rounded-xl bg-surface-subtle` con `focus-within` y cifras `tabular-nums font-bold`.
- **Selecciones táctiles:** `PolymetPillGroup` (`rounded-full`, activo `bg-action-primary text-action-foreground`, inactivo `bg-surface-subtle`) para enums cerrados como tipo de inversionista o plazo; sustituye a los `select` cuando las opciones son pocas.
- **Secciones opcionales:** `PolymetCollapsibleSection` para bloques no obligatorios, con badge `Completado`/`Opcional` y apertura automática si ya tienen datos.
- **Riel de vista previa:** tarjeta insignia plana (`.iwm-investor-hero-gradient` en Inversionistas) `rounded-panel`, círculos translúcidos decorativos y métrica hero en `ScaledMoney`; debajo, tarjeta `rounded-panel bg-card p-5 shadow-card` con resumen de dos filas, checkbox de recibo en `rounded-2xl bg-surface-subtle` y CTA esmeralda `rounded-full`. Los valores derivados muestran `—` (nunca ceros engañosos) hasta que haya datos suficientes.
- **Consistencia:** conservar toda la lógica, rutas, query params y acciones existentes; solo cambia la composición visual. Usar `ScaledMoney` para todo RD$ y `tabular-nums` en cifras y porcentajes.

## 12. Pantalla de Acceso (`/login`)

`/login` es una pantalla full-bleed sin shell ni marco exterior, con arquitectura dividida en dos paneles centrados sobre el canvas `bg-page`.

- **Panel de marca izquierdo:** ocupa la mitad izquierda en escritorio (apilado u oculto en anchos estrechos) con `.iwm-liquidity-gradient rounded-panel`, emblema `IW` en contenedor `rounded-full` translúcido y tres fichas de capacidades operativas permanentes (sin cifras ni métricas ficticias). Conserva la identidad Polymet Fintech sin trasladar estas superficies planas al fondo de la aplicación.
- **Tarjeta de acceso derecha:** centrada verticalmente, `rounded-panel bg-card shadow-card`, con título claro y campos sobre `bg-surface-subtle` con borde suave y foco `ring-primary`, iconos guía a la izquierda y acciones auxiliares (mostrar/ocultar contraseña, ayuda). El CTA es una píldora `rounded-full` esmeralda `bg-action-primary text-action-foreground`; se prohíben CTAs negros `bg-text-primary` y colores hex codificados.
- **Tema y soporte:** incluir selector de tema antes del inicio de sesión, mensajes de ayuda (`¿Olvidaste tu contraseña?`, `Contactar soporte`) y conservar `autoComplete="username"`, `autoComplete="current-password"`, el flujo de autenticación y el precalentamiento de caché (`fetchClientCache` + `getDashboardOverview`).

## 13. Inteligencia Financiera y Recomendaciones RD

El motor puro `apps/frontend/src/lib/financial-intelligence.ts` conecta el costo real de fondeo de inversionistas con las decisiones de colocación de préstamos y captación bajo referencias vivas del **Banco Central RD** (`GET /api/v1/settings/market-rates`, con caché de 12 h en backend, caché de 6 h en frontend y fallback automático local) combinadas con reglas prudenciales RD (techo sano privado `≤ 3%` mensual, spread neto mínimo `≥ 2.5%` mensual y tope de cuota `≤ 35%` del ingreso mensual del cliente).

- **Componentes Polymet (`apps/frontend/src/components/intelligence/financial-advisor-cards.tsx`):**
  - `LoanIntelligenceCard` (`/prestamos/nuevo`): tarjeta `rounded-panel` con semáforo de spread (`optimal` esmeralda, `watch` ámbar, `danger` rosa), costo real de fondeo, tasa de equilibrio, alerta de capacidad de pago y 3 presets accionables en 1 clic (`Conservador`, `Recomendado`, `Ágil`).
  - `InvestmentIntelligenceBanner` (`QuickNewInvestmentModal`): aviso `rounded-2xl` con evaluación de tasa frente al mercado RD, impacto anual en `RD$`, botón píldora `Usar X%` y alertas de congestión de días de corte con sugerencia de los 3 días más livianos del mes.
  - En `/inversionistas` el tablero principal se mantiene limpio sin barra extra de inteligencia; las recomendaciones viven en el punto de decisión (al crear préstamos o nuevas inversiones).
- **Reglas visuales:** cero hex hardcodeados, cero botones negros (`bg-text-primary`), toda acción sugerida en píldora `rounded-full` o tarjeta interactiva `rounded-2xl` con cifras `tabular-nums`.

## 14. Mesa de Registro de Cobros (`/prestamos/cobrar`)

Rediseño completo bajo la identidad luminosa **Polymet Fintech IWM** (`.iwm-collection-hero-gradient`):

- **Hero full-width (`.iwm-collection-hero-gradient rounded-panel`):** buscador de préstamo en modo selector; con préstamo activo muestra identidad del cliente, badges translúcidos (`Préstamo #N`, estado, cartera), accesos rápidos (`Ver cuotas`, `Ver recibos`, `Cambiar préstamo`) y 4 KPIs (`Deuda total pendiente`, `Próxima cuota`, `Mora actual`, `Cuotas`).
- **Mesa operativa de 2 columnas (`xl:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)]`):**
  - **Izquierda (Cobro interactivo):** 5 métodos exactos en píldoras (`Efectivo`, `Depósito bancario`, `Tarjeta de crédito`, `Cheque`, `Otro`), 3 modos de aplicación (`Automático`, `Cuota de capital e interés`, `Reducir monto de cuotas`), bloque de **Mora editable con icono de lápiz** (fijar monto, descuentos `-25%`, `-50%`, exonerar `RD$ 0` o restaurar), campos dinámicos de **Interés + Capital** cuando se elige reducir monto de cuotas, **Total a pagar** precargado con la deuda total pendiente y barra inferior con las 5 acciones (`Procesar pago`, `Acuerdo de pago`, `Saldar`, `Ver cuotas` en modal y `Ver recibos` en modal).
  - **Derecha (Ficha completa del préstamo):** medalla circular violeta + los 12 indicadores operativos (`Capital`, `Capital pagado`, `Capital pendiente`, `Otro pagado`, `Cuotas`, `Fecha de inicio`, `Tipo de préstamo`, `Frecuencia`, `Interés pagado`, `Último pago`, `Intereses pendientes`, `Capital actual a saldar`) y vista previa en vivo de distribución del cobro.
- **Integración total:** al procesar un cobro abre inmediatamente `LoanPaymentReceiptModal` (imprimir 76 mm, PDF, WhatsApp, editar vía `EditPaymentReceiptModal`), respaldado por `POST /api/v1/payments` (`applicationMode` y `lateFeeOverride`) con auditoría completa.

## 15. Carteras: directorio, detalle, creación, configuración y asignación

Todas las vistas de Carteras usan el lenguaje aprobado de la sección 0: canvas neutro, tarjetas blancas `rounded-panel bg-card shadow-card`, acciones circulares pastel, CTA verde `action-primary`, foco visible, tooltips y elevación uniforme. No volver al antiguo hero sólido verde que envolvía títulos y métricas.

### Contrato funcional invariable

- Mantener los datos de `getPortfolios` / `getPortfolio`, APIs de creación/actualización/eliminación, permisos, precarga y cachés existentes. No introducir datos ficticios, nuevas fórmulas financieras ni repintar automáticamente la identidad de carteras guardadas.
- `Portfolio.color` es un dato persistido, concreto (por ejemplo un hex aceptado por la API), distinto del verde de los CTA. Conservarlo en medallones, pistas de identidad y gráfica; no guardar `var(--action-primary)` en el payload.
- **Regalía, Sueldo 14 y Fecha Fija:** conservar `getPortfolioPolicy` / `isNoLateFeePortfolio` y todas sus denominaciones reconocidas. Estas carteras desactivan mora al crear/reasignar préstamos y mantienen la política de cierre de fecha fija del backend. El rediseño no cambia deuda, vencimientos, clasificación ni sincronización de mora.
- Conservar el método de cobro por defecto y `OFFICE_PAYMENT_METHODS`. Las plantillas y la inferencia automática siguen funcionando, respetando la elección explícita del usuario.
- Carga, vacío, error/reintento, estado guardando y confirmación destructiva reales. Conservar creación optimista (nueva cartera visible sin salir del listado) y reversión si falla la eliminación.

### Directorio `/carteras`

- Cabecera abierta con título y accesos visibles **Regalía / Sueldo 14** y **Nueva cartera**, según permisos. CTA pill de 44 px en verde oficial; acciones secundarias pastel con `actionMotionClass`.
- Cuatro KPIs blancos de solo lectura: Saldo en carteras, Capital colocado, Préstamos en cartera y Fecha fija / Sin mora. Medallones pastel y cifras `ScaledMoney`; no elevarlos como si fueran botones.
- Tarjetas de cartera con identidad de color persistido, nombre, descripción, préstamo/clientes, política/método de cobro, saldo y participación reales. Conservar Abrir, Eliminar y precarga al foco/hover; separación clara entre navegación y acción destructiva.
- Gráfica comparativa en panel blanco, con valores/eje/tooltip basados en el saldo real. Animación de inserción/reordenamiento y movimiento reducido sin alterar la lista.

### Creación y confirmación de eliminación

- Modal **Nueva cartera** blanco, esquinas de modal, icono pastel, título accesible, cierre y foco correctos; plantillas **Regalía Diciembre**, **Sueldo 14** y **Cartera regular** como opciones seleccionables.
- Conservar nombre, descripción, color, política Sin mora y método de cobro. Cabecera y pie fijos dentro del modal; solo los campos se desplazan, con foco inicial en Nombre. Cancelar y Crear siempre visibles, verde oficial en Crear, errores inline en el pie y controles bloqueados al guardar.
- Eliminar requiere un diálogo de confirmación de aspecto coherente y una acción explícita. No borrar al abrir, al cerrar o al pulsar Escape. Mantener permisos y restaurar la tarjeta si falla la API; no eliminar los préstamos asociados por un cambio visual.

### Detalle `/carteras/[id]`

- Volver a carteras, cabecera blanca con identidad persistida y todos los accesos existentes: **Configurar**, **Ir a cobrar** y **Nuevo préstamo**, según permisos. Configurar es acción circular pastel con tooltip; los CTA usan pills.
- Cuatro métricas blancas separadas: saldo, capital, por cobrar y alcance. Mantener el aviso violeta de **Fecha fija · Sin mora** y su fecha de cierre cuando aplique.
- Buscador pill por cliente/cédula/préstamo, filtros de estado con contadores reales y selector **Por préstamo / Por cliente**. Incluir todos los estados de cobro del backend: Al día, Próximo, Pendiente, Atrasado y Vencido, reutilizando `loan-status-visuals.ts`. Un estado desconocido se muestra neutro como Estado no disponible sin bloquear la pantalla ni inventar una clasificación. Los filtros sí son interactivos; las métricas de resumen no.
- Filas legibles con importes, estado, fechas, vínculos de préstamo/cliente, Ver préstamo y Cobrar. En móvil, datos y acciones se apilan sin superponer montos ni truncar nombres a cero ancho. Mantener llamada/WhatsApp en agrupación por cliente cuando hay teléfono.
- Preservar `from=cartera` y `portfolioId` en las rutas de préstamo/cobro y la cartera preseleccionada al crear un préstamo. No perder el retorno al expediente.
- **Configurar cartera:** modal blanco, foco inicial en Nombre, campos y método existentes, Cancelar/Guardar, política reconocida y actualización real vía `updatePortfolio`.

### Carteras dentro de préstamos

- `CarterasCard` conserva el selector y la creación rápida en Nuevo préstamo: tarjeta blanca, medallón violeta, pills de cartera, estado seleccionado verde y distintivo Sin mora legible. La creación inline organiza nombre, paleta y acciones en filas independientes; Enter actúa sobre esa creación sin enviar el formulario padre del préstamo.
- `LoanPortfolioTab` conserva Cartera actual, Abrir cartera y el cambio de asignación permitido al administrador, con pills accesibles, estado seleccionado, badges reales y Guardar cartera. Sin privilegios de edición no mostrar controles de reasignación.
- Mantener `updateLoan`, invalidaciones y aplicación de `lateFeeEnabled: false` al asignar a una cartera Sin mora. No reenviar una asignación sin cambios ni duplicar una petición en curso.

## 16. Panel de Préstamos (`/prestamos`)

El directorio de préstamos adopta el lenguaje editorial de los directorios Polymet (cabecera abierta, KPIs de resumen y panel de tabla unificado), sin bloque hero de superficie coloreada:

- **Cabecera abierta sobre `bg-page`:** `h1` `Préstamos` (`text-2xl font-bold tracking-tight`) y acciones en píldora `rounded-full`: `Nuevo préstamo` primario (`bg-action-primary text-action-foreground shadow-action`), `Cobrar` soft (`bg-primary-soft text-primary`) y `Simulador` outline (`border border-border bg-card`). Sin hero de superficie coloreada en el directorio.
- **Franja de 4 KPIs de resumen no clickeables:** `Capital colocado`, `Balance pendiente`, `Préstamos activos` y `En atraso / mora` en tarjetas `rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5`, con medallones circulares de color sólido (`rounded-full`) y cifras `ScaledMoney`/`tabular-nums`; solo lectura, sin `<Link>` ni affordance de clic.
- **Panel de tabla unificado:** `rounded-panel bg-card shadow-card`, con buscador pill (`rounded-full`), barra segmentada de filtros por estado con contadores inline (`rounded-full`, píldora activa `bg-card text-text-primary shadow-soft` con contador `bg-primary-soft text-primary`), selector de orden, filas con `#código` antes del avatar circular pastel, progreso de pago, montos `ScaledMoney`, `LoanStatusBadge` sin punto decorativo, acciones `Cobrar` y `Vista rápida` (`LoanQuickDrawer`), y `Exportar CSV` + paginación en el footer. Conservar estados `Skeleton`, `Empty` y `Error`, datos, rutas y permisos reales.

## 17. Panel de Solicitudes (`/solicitudes`)

- **Hero luminoso full-width (`.iwm-client-hero-gradient rounded-panel`):** selector de vista `Tablero` / `Lista` en cápsula translúcida, CTA blanco `+ Nueva solicitud` y 4 KPIs (`Pendientes`, `Aprobadas`, `Rechazadas`, `Total solicitado`).
- **Tablero y Lista:** 3 columnas `rounded-panel` con medallas circulares de color (`Ámbar`, `Esmeralda`, `Rosa`), buscador pill y filtros de estado en esmeralda vibrante (`bg-action-primary text-action-foreground`).
- **Detalle y creación como modales flotantes centrados (`rounded-[20px]`):** tanto `RequestDetailDrawer` como `NewRequestModal` se presentan como modales flotantes centrados (`items-center justify-center`, **nunca** anclados a la derecha) con cabecera `.iwm-client-hero-gradient`, cierre por clic fuera o `Escape`, fotos, impresión, WhatsApp, edición y aprobación/rechazo de solicitudes pendientes o en revisión.


## 18. Ficha de cliente: contacto y edición del perfil

La cabecera de `/clientes/[id]` sigue la composición de `client-header` de Polymet: avatar solapado, nombre en dos pesos, los controles circulares de 44 px (Llamar, WhatsApp, Estado de cuenta, Perfil crediticio, Editar perfil y Eliminar cliente) y CTA Nuevo préstamo. Se conservan los colores ya aplicados y el shell full-bleed del sistema.

- Llamar usa `tel:` y WhatsApp abre un chat sin texto de cobro precargado. Ambos comparten la normalización del teléfono: los números dominicanos locales reciben el prefijo 1 una sola vez. Si falta un número válido, los controles permanecen deshabilitados.
- Estado de cuenta, Perfil crediticio y Eliminar cliente permanecen visibles en la fila principal; no deben desplazarse al menú. Más acciones conserva Registrar gestión y Enviar recordatorio de cobro. Se mantienen los permisos y la confirmación de eliminación originales.
- Editar perfil selecciona Perfil, abre la edición inline y enfoca Nombres. El perfil muestra tres tarjetas independientes (Datos personales, Contacto, Trabajo e ingresos), apiladas en móvil. Cancelar y Guardar cambios aparecen encima; los campos adicionales de nómina, riesgo, garantes y referencias siguen disponibles debajo. El guardado utiliza la API y las invalidaciones de caché existentes.


## 19. Nómina: filas operativas compactas

- Mantener todos los estados, importes, vínculos, tarjetas/PIN, recibos, comprobantes, menús, permisos y validaciones financieras. El ajuste de densidad no cambia los cobros ni la distribución de pagos.
- Filas blancas `rounded-panel`, franja semántica fina de 2 px, relleno vertical de 10 px, avatar de 36 px, nombre de 13 px e importe de 15 px. La altura es natural: una fila pendiente simple ronda 69 px en escritorio; no fijarla ni recortar múltiples préstamos, errores o datos de tarjeta.
- Campo de retiro de 36 px con botón **Exacto** adyacente en la misma línea. Conservar nombre accesible y tooltip con el importe exacto. Este botón solo rellena el campo; el cobro sigue requiriendo su acción existente.
- Mostrar debajo únicamente el feedback que corresponda: error, exacto, sobrante o déficit con Aplicar parcial. No reservar una segunda línea vacía en cada fila. Mantener bloqueo de Cobrar cuando el monto no alcanza y los estados de guardado.
- Cuatro columnas alineadas a partir de `xl`: cliente/tarjeta, a cobrar/préstamos, retiro/resumen y acciones. Usar dos columnas desde `sm` y una en móvil, sin comprimir los controles ni ocultar acciones. Cabecera de columnas solo en `xl`.
