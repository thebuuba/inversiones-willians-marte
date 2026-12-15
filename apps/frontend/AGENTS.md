# Diseño obligatorio del frontend IWM

Antes de modificar UI, leer [el sistema de diseño oficial](../../docs/design-system/IWM-DESIGN-SYSTEM.md), [los tokens CSS](src/app/globals.css) y los componentes compartidos de `src/components/ui`. Las instrucciones del usuario y sus decisiones aprobadas prevalecen sobre capturas o código del prototipo.

## Contrato visual

- Aplicación de borde a borde: sidebar de 256 px (72 px colapsado), topbar de 76 px, contenido adaptable. Nunca añadir marco exterior, fondo morado decorativo, esquinas exteriores de aplicación ni un ancho máximo global.
- Canvas `bg-page`, tarjetas `bg-card`, tinta `text-text-primary`, acento `primary`, superficies menta `primary-soft`. Usar los tokens de tema claro y oscuro; no colores arbitrarios.
- Tarjetas y paneles principales: `rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5`. `rounded-panel` utiliza `--iwm-radius-card: 1.925rem` (30,8 px). También se aplica a tarjetas con gradiente y tablas exteriores. `rounded-3xl` es un alias de compatibilidad, no un valor fijo de 24 px.
- No escribir `rounded-[24px]`, `rounded-[28px]`, `rounded-[30.8px]` ni otro radio numérico para una tarjeta principal. No cambiar todos los `rounded-*` de forma indiscriminada: controles, subtarjetas, modales, menús, avatares y pills tienen roles distintos.
- Tipografía Plus Jakarta Sans; títulos de página 24 px/700; títulos de tarjeta 15 px/700; etiquetas 13 px/600; metadatos 11–12 px. Todo monto, porcentaje y contador usa `tabular-nums`. Reutilizar `ScaledMoney` para RD$ y respetar la escala específica documentada de cada widget.
- Espaciado base de 4 px: separación principal 24 px y relleno habitual de tarjeta 20 px. Reutilizar `Card`, `CardHeader`, `CardContent`, `TableShell`, `ModalShell` y las variantes de `visual-system.ts` cuando corresponda.
- Gradientes coral/violeta (`Margen neto`) y teal profundo (`Inversionistas`) solo en las tarjetas insignia de Inicio (y `.iwm-investor-hero-gradient` en el módulo de Inversionistas). No trasladarlos al fondo de la aplicación.
- Inicio: solo `Buen día, {firstName}`; no `Resumen` ni subtítulo narrativo sobre vencidos, cobros o seguimiento. Clientes: solo título y acciones; no `LADO ACTIVO` ni subtítulo de deudores/puntualidad.
- El perfil de usuario (píldora con avatar, nombre y rol, y dropdown `Cerrar sesión`) vive en la esquina superior derecha de la topbar, en escritorio y móvil, no en el footer del sidebar; ese footer conserva solo el botón `Colapsar menú`.
- Conservar datos reales, rutas, permisos y acciones. Representar carga, vacío y error sin ceros engañosos. Mantener nombres accesibles, foco visible y contraste semántico.

## Cómo mantener la fidelidad

1. Consultar el token y el componente existente antes de crear una variante.
2. Comparar el resultado renderizado con Polymet, respetando las excepciones aprobadas. Un nombre de clase idéntico no garantiza una medida idéntica entre proyectos.
3. Resolver ajustes comunes en tokens o primitivas compartidas; reservar cambios locales para diferencias propias del componente.
4. Revisar escritorio, tamaños estrechos y tema oscuro cuando el cambio los afecte. Ejecutar TypeScript, ESLint y las comprobaciones pertinentes.
5. Si el usuario cambia una regla visual, actualizar este contrato y el documento oficial en la misma tarea. Los planes y specs históricos describen trabajo anterior y no sustituyen estas reglas vigentes.
