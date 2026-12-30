# Instrucciones del proyecto IWM

Aplicar [AGENTS.md](../AGENTS.md). Antes de cualquier cambio de interfaz, leer [apps/frontend/AGENTS.md](../apps/frontend/AGENTS.md) y [el sistema de diseño oficial](../docs/design-system/IWM-DESIGN-SYSTEM.md).

Los tokens de `apps/frontend/src/app/globals.css` y los componentes de `apps/frontend/src/components/ui` son la fuente de verdad. Las tarjetas principales usan `rounded-panel` (30,8 px) y `shadow-card`; no inventar radios por pantalla ni aplicar radios de tarjeta a controles. La aplicación ocupa todo el viewport sin marco ni fondo morado exterior. Conservar las excepciones de texto aprobadas en Inicio y Clientes, los datos reales y los estados de carga, vacío y error.


La aprobación vigente está en la **sección 0** del sistema de diseño: relleno `bg-action-primary`, hover `hover:bg-action-primary-hover`, acciones circulares de 44 px, CTA pill y `actionMotionClass` para elevación uniforme de 2 px con sombra. Conservar los seis accesos visibles de la ficha de cliente y sus tonos pastel. El antiguo `primary` es tinta/compatibilidad, no el relleno aprobado. No sustituir el verde por aproximaciones ni ocultar botones para reducir la fila al prototipo. Verificar foco, deshabilitado, teclado y movimiento reducido.
