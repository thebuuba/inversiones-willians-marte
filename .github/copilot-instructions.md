# Instrucciones del proyecto IWM

Aplicar [AGENTS.md](../AGENTS.md). Antes de cualquier cambio de interfaz, leer [apps/frontend/AGENTS.md](../apps/frontend/AGENTS.md) y [el sistema de diseño oficial](../docs/design-system/IWM-DESIGN-SYSTEM.md).

Los tokens de `apps/frontend/src/app/globals.css` y los componentes de `apps/frontend/src/components/ui` son la fuente de verdad. Las tarjetas principales usan `rounded-panel` (30,8 px) y `shadow-card`; no inventar radios por pantalla ni aplicar radios de tarjeta a controles. La aplicación ocupa todo el viewport sin marco ni fondo morado exterior. Conservar las excepciones de texto aprobadas en Inicio y Clientes, los datos reales y los estados de carga, vacío y error.
