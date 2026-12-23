export type ContextualShortcutAction =
  | 'print'
  | 'download-pdf'
  | 'new'
  | 'submit'
  | 'cash-in'
  | 'cash-out'
  | 'cash-today'
  | 'cash-prev-day'
  | 'cash-next-day'
  | 'search'
  | 'open-global-search'
  | 'open-shortcuts-help'
  | 'toggle-sidebar';

export interface GoToShortcut {
  key: string;
  label: string;
  href: string;
  adminOnly?: boolean;
}

export interface FunctionShortcut {
  key: string;
  label: string;
  description: string;
  href?: string;
  action?: ContextualShortcutAction;
  adminOnly?: boolean;
}

export interface ShortcutDocItem {
  keys: string[];
  altKeys?: string[];
  label: string;
  description?: string;
  adminOnly?: boolean;
}

export interface ShortcutDocGroup {
  id: string;
  title: string;
  items: ShortcutDocItem[];
}

export const GO_TO_SHORTCUTS: GoToShortcut[] = [
  { key: 'i', label: 'Inicio', href: '/inicio' },
  { key: 'p', label: 'Préstamos', href: '/prestamos' },
  { key: 'c', label: 'Clientes', href: '/clientes' },
  { key: 'o', label: 'Cobranza', href: '/cobranza' },
  { key: 'n', label: 'Nómina', href: '/nomina' },
  { key: 's', label: 'Solicitudes', href: '/solicitudes' },
  { key: 'v', label: 'Inversionistas', href: '/inversionistas' },
  { key: 'j', label: 'Caja', href: '/caja' },
  { key: 't', label: 'Carteras', href: '/carteras' },
  { key: 'r', label: 'Recibos', href: '/recibos' },
  { key: 'b', label: 'Reportes', href: '/reportes' },
  { key: 'a', label: 'Agenda', href: '/agenda' },
  { key: 'd', label: 'Documentos', href: '/documentos' },
  { key: 'k', label: 'Configuración', href: '/configuracion', adminOnly: true },
];

export const FUNCTION_SHORTCUTS: FunctionShortcut[] = [
  { key: 'F1', label: 'Atajos de teclado', description: 'Mostrar guía de atajos', action: 'open-shortcuts-help' },
  { key: 'F2', label: 'Buscar en pantalla', description: 'Enfocar el filtro o buscador activo', action: 'search' },
  { key: 'F3', label: 'Búsqueda global', description: 'Buscar cliente, préstamo o acción', action: 'open-global-search' },
  { key: 'F4', label: 'Cobrar préstamo', description: 'Ir a registrar un cobro', href: '/prestamos/cobrar' },
  { key: 'F6', label: 'Nuevo préstamo', description: 'Crear un nuevo préstamo', href: '/prestamos/nuevo' },
  { key: 'F7', label: 'Caja del día', description: 'Ir a Caja o registrar entrada', href: '/caja' },
  { key: 'F8', label: 'Nuevo cliente', description: 'Registrar un cliente nuevo', href: '/clientes/nuevo' },
  { key: 'F9', label: 'Pago a inversionista', description: 'Registrar pago de intereses', href: '/inversionistas/pago' },
];

export const SHORTCUT_GROUPS: ShortcutDocGroup[] = [
  {
    id: 'quick-ops',
    title: 'Operación rápida (Caja y POS)',
    items: [
      { keys: ['Mod', 'K'], altKeys: ['F3'], label: 'Buscador global y acciones rápidas' },
      { keys: ['F4'], label: 'Cobrar préstamo' },
      { keys: ['F6'], label: 'Nuevo préstamo' },
      { keys: ['F7'], label: 'Ir a Caja del día' },
      { keys: ['F8'], label: 'Nuevo cliente' },
      { keys: ['F9'], label: 'Pago a inversionista' },
      { keys: ['F2'], altKeys: ['/'], label: 'Enfocar buscador de la pantalla' },
      { keys: ['Mod', 'B'], label: 'Colapsar o expandir menú lateral' },
      { keys: ['?'], altKeys: ['F1'], label: 'Abrir esta guía de atajos' },
    ],
  },
  {
    id: 'contextual',
    title: 'En la pantalla actual',
    items: [
      { keys: ['N'], label: 'Acción principal (Nuevo cliente, préstamo, cobro, movimiento…)' },
      { keys: ['Mod', 'Enter'], label: 'Guardar o registrar formulario activo' },
      { keys: ['Mod', 'P'], label: 'Imprimir recibo, cuadre de caja o reporte' },
      { keys: ['P'], label: 'Imprimir recibo (con modal de recibo abierto)' },
      { keys: ['D'], label: 'Descargar PDF (con modal de recibo abierto)' },
      { keys: ['Esc'], label: 'Cerrar ventana, menú o búsqueda' },
    ],
  },
  {
    id: 'cash',
    title: 'Dentro de Caja',
    items: [
      { keys: ['I'], label: 'Registrar entrada de efectivo' },
      { keys: ['E'], label: 'Registrar salida de efectivo' },
      { keys: ['H'], label: 'Volver al día de hoy' },
      { keys: ['['], label: 'Día anterior' },
      { keys: [']'], label: 'Día siguiente' },
      { keys: ['Mod', 'P'], label: 'Imprimir cuadre del día' },
    ],
  },
  {
    id: 'navigation',
    title: 'Navegación rápida (pulsa G y luego la tecla)',
    items: GO_TO_SHORTCUTS.map((item) => ({
      keys: ['G', item.key.toUpperCase()],
      label: item.label,
      adminOnly: item.adminOnly,
    })),
  },
];

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    navigator.userAgent ||
    '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

export function formatKeyToken(token: string, mac = isMacPlatform()): string {
  switch (token) {
    case 'Mod':
      return mac ? '⌘' : 'Ctrl';
    case 'Alt':
      return mac ? '⌥' : 'Alt';
    case 'Shift':
      return mac ? '⇧' : 'Shift';
    case 'Enter':
      return mac ? '↵' : 'Enter';
    case 'Esc':
      return 'Esc';
    default:
      return token;
  }
}

export function formatShortcutLabel(keys: string[], mac = isMacPlatform()): string {
  const formatted = keys.map((key) => formatKeyToken(key, mac));
  if (mac && keys.length >= 2 && (keys[0] === 'Mod' || keys[0] === 'Alt' || keys[0] === 'Shift')) {
    return formatted.join('');
  }
  return formatted.join('+');
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  if (el.isContentEditable) return true;
  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  const role = el.getAttribute?.('role');
  if (role === 'textbox' || role === 'combobox' || role === 'searchbox') return true;
  if (typeof el.closest === 'function') {
    if (el.closest('[contenteditable="true"], [contenteditable=""]')) return true;
  }
  return false;
}

export function hasOpenModal(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.querySelector('dialog[open]')) return true;
  if (document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')) return true;
  return false;
}

export function focusPageSearchInput(): boolean {
  if (typeof document === 'undefined') return false;
  const selectors = [
    '[data-shortcut-search="true"]',
    'main input[type="search"]',
    'main input[aria-label*="Buscar" i]',
    'main input[placeholder*="Buscar" i]',
    'main input[aria-label*="Filtrar" i]',
  ];
  for (const selector of selectors) {
    const candidates = Array.from(document.querySelectorAll<HTMLInputElement>(selector));
    for (const input of candidates) {
      if (input.disabled || input.offsetParent === null) continue;
      input.focus();
      if (typeof input.select === 'function') input.select();
      return true;
    }
  }
  return false;
}

interface RegisteredEntry {
  id: number;
  priority: number;
  handler: () => void;
}

let nextEntryId = 1;
const registry = new Map<ContextualShortcutAction, RegisteredEntry[]>();

export function registerShortcutHandler(
  action: ContextualShortcutAction,
  handler: () => void,
  options?: { priority?: number },
): () => void {
  const entry: RegisteredEntry = {
    id: nextEntryId++,
    priority: options?.priority ?? 0,
    handler,
  };
  const list = registry.get(action) ?? [];
  list.push(entry);
  registry.set(action, list);
  return () => {
    const current = registry.get(action);
    if (!current) return;
    const filtered = current.filter((item) => item.id !== entry.id);
    if (filtered.length === 0) {
      registry.delete(action);
    } else {
      registry.set(action, filtered);
    }
  };
}

export function hasShortcutHandler(action: ContextualShortcutAction): boolean {
  const list = registry.get(action);
  return Boolean(list && list.length > 0);
}

export function triggerShortcutHandler(action: ContextualShortcutAction): boolean {
  const list = registry.get(action);
  if (!list || list.length === 0) return false;
  // Highest priority wins; ties break in favor of the most recently registered handler (topmost modal).
  let winner = list[0];
  for (let i = 1; i < list.length; i += 1) {
    const candidate = list[i];
    if (candidate.priority >= winner.priority) {
      winner = candidate;
    }
  }
  winner.handler();
  return true;
}

export function resetShortcutHandlersForTest(): void {
  registry.clear();
}
