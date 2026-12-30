---
trigger: always_on
---

# Diseño oficial IWM para Antigravity

Aplicar `AGENTS.md`, `apps/frontend/AGENTS.md` y la sección 0 de `docs/design-system/IWM-DESIGN-SYSTEM.md` antes de crear o rediseñar interfaz. Esta última es la guía visual canónica para todos los agentes.

- Relleno dominante: `bg-action-primary` (`oklch(69.6% 0.17 162.48)`), hover `hover:bg-action-primary-hover` (`oklch(59.6% 0.145 163.225)`). El antiguo `--primary` es tinta legible/compatibilidad, no un reemplazo del verde aprobado.
- Acciones de icono de 44 px y CTA pill de 44 px; usar `actionMotionClass`, `roundActionClass` y `roundActionTones` de `visual-system.ts`. Hover de −2 px con sombra, 150 ms, foco visible y reducción de movimiento. Los controles deshabilitados y los KPIs de lectura no se elevan.
- Conservar todos los accesos aprobados en la fila de cliente: Llamar, WhatsApp, Estado de cuenta, Perfil crediticio, Editar perfil, Eliminar cliente y Nuevo préstamo. No esconderlos en un menú ni omitir el hover en botones restaurados. Mantener colores pastel, tooltips, nombres accesibles, permisos y confirmaciones.
- Shell de borde a borde, tarjetas `rounded-panel bg-card shadow-card`, Plus Jakarta Sans y cifras `ScaledMoney`/`tabular-nums`; sin marco morado, mocks de producción o cambios financieros por copiar el prototipo.
- Las decisiones del usuario prevalecen sobre Polymet y las specs históricas. La guía incluye fuentes, medidas, color, contraste y validación. No reescribirla desde la memoria ni deducir colores de capturas.
