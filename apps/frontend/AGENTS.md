# Diseño obligatorio del frontend IWM

Antes de modificar UI, leer [el sistema de diseño oficial](../../docs/design-system/IWM-DESIGN-SYSTEM.md), [los tokens CSS](src/app/globals.css) y los componentes compartidos de `src/components/ui`. Las instrucciones del usuario y sus decisiones aprobadas prevalecen sobre capturas o código del prototipo.

## Contrato visual

- Aplicación de borde a borde: sidebar de 216 px (72 px colapsado), topbar de 76 px, contenido adaptable. Nunca añadir marco exterior, fondo morado decorativo, esquinas exteriores de aplicación ni un ancho máximo global.
- Canvas `bg-page`, tarjetas `bg-card`, tinta `text-text-primary`, acento `primary`, superficies menta `primary-soft`. Usar los tokens de tema claro y oscuro; no colores arbitrarios.
- Tarjetas y paneles principales: `rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5`. `rounded-panel` utiliza `--iwm-radius-card: 1.925rem` (30,8 px). También se aplica a tarjetas con gradiente y tablas exteriores. `rounded-3xl` es un alias de compatibilidad, no un valor fijo de 24 px.
- No escribir `rounded-[24px]`, `rounded-[28px]`, `rounded-[30.8px]` ni otro radio numérico para una tarjeta principal. No cambiar todos los `rounded-*` de forma indiscriminada: controles, subtarjetas, modales, menús, avatares y pills tienen roles distintos.
- Tipografía Plus Jakarta Sans; títulos de página 24 px/700; títulos de tarjeta 15 px/700; etiquetas 13 px/600; metadatos 11–12 px. Todo monto, porcentaje y contador usa `tabular-nums`. Reutilizar `ScaledMoney` para RD$ y respetar la escala específica documentada de cada widget.
- Espaciado base de 4 px: separación principal 24 px y relleno habitual de tarjeta 20 px. Reutilizar `Card`, `CardHeader`, `CardContent`, `TableShell`, `ModalShell` y las variantes de `visual-system.ts` cuando corresponda.
- La única tarjeta insignia con gradiente en Inicio es `Inversionistas` (`.iwm-liquidity-gradient`). El gradiente coral/violeta (`Margen neto`, `.iwm-net-margin-gradient`) queda como token histórico disponible pero ya no se renderiza en `/inicio`. No trasladar estos gradientes al fondo de la aplicación. El rail derecho sticky de `/inicio` muestra directamente `Operación diaria`.
- Inicio: solo `Buen día, {firstName}`; no `Resumen` ni subtítulo narrativo sobre vencidos, cobros o seguimiento. La tira de 3 KPIs (`PolymetKpiStrip`) es de resumen **no clickeable**: sin `<Link>`, hover lift ni affordance de clic; solo etiqueta y cifra con `ScaledMoney`, sin tercera fila. Clientes y Préstamos: solo título y acciones; no `LADO ACTIVO`, subtítulos de deudores/puntualidad ni hero con gradiente en el directorio.
- Panel de Préstamos (`/prestamos`): cabecera abierta sobre `bg-page` (`h1` + píldoras `Nuevo préstamo` primario, `Cobrar` soft, `Simulador` outline), 4 KPIs de resumen no clickeables (`Capital colocado`, `Balance pendiente`, `Préstamos activos`, `En atraso / mora`) con medallones circulares de color sólido y panel de tabla unificado `rounded-panel bg-card shadow-card` con buscador pill, filtros segmentados por estado con contadores inline, selector de orden, `#código`, avatar circular pastel, progreso de pago, `ScaledMoney`, `LoanStatusBadge`, `Cobrar`, `Vista rápida` (`LoanQuickDrawer`) y `Exportar CSV` + paginación.
- El perfil de usuario vive en la esquina superior derecha de la topbar (escritorio y móvil), no en el footer del sidebar. Es un botón circular minimalista (`size-10 rounded-full bg-primary text-text-inverse shadow-action`) con una sola inicial del usuario; al hacer clic abre un menú flotante `rounded-[20px]` con ficha completa (nombre, correo, rol), `Configuración` (admin) y `Cerrar sesión`. El footer del sidebar conserva solo `Colapsar menú`.
- Conservar datos reales, rutas, permisos y acciones. Representar carga, vacío y error sin ceros engañosos. Mantener nombres accesibles, foco visible y contraste semántico.

## Cómo mantener la fidelidad

1. Consultar el token y el componente existente antes de crear una variante.
2. Comparar el resultado renderizado con Polymet, respetando las excepciones aprobadas. Un nombre de clase idéntico no garantiza una medida idéntica entre proyectos.
3. Resolver ajustes comunes en tokens o primitivas compartidas; reservar cambios locales para diferencias propias del componente.
4. Revisar escritorio, tamaños estrechos y tema oscuro cuando el cambio los afecte. Ejecutar TypeScript, ESLint y las comprobaciones pertinentes.
5. Si el usuario cambia una regla visual, actualizar este contrato y el documento oficial en la misma tarea. Los planes y specs históricos describen trabajo anterior y no sustituyen estas reglas vigentes.
