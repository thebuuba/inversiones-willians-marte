export type SkeletonTone = 'client' | 'investor' | 'collection';

export type SkeletonVariant =
  | 'dashboard'
  | 'directory'
  | 'kpi-directory'
  | 'hero-kpi-table'
  | 'cash'
  | 'reports'
  | 'cobranza'
  | 'card-grid'
  | 'detail'
  | 'form';

export interface RouteSkeletonConfig {
  variant: SkeletonVariant;
  tone: SkeletonTone;
  label: string;
}

function normalizePathname(pathname: string | null | undefined): string {
  if (!pathname) return '/';
  const cleaned = pathname.split(/[?#]/, 1)[0]?.trim() || '/';
  if (cleaned === '/') return '/';
  return cleaned.replace(/\/+$/, '') || '/';
}

export function resolveRouteSkeleton(pathname: string | null | undefined): RouteSkeletonConfig {
  const path = normalizePathname(pathname);

  if (path === '/' || path === '/inicio') {
    return { variant: 'dashboard', tone: 'client', label: 'Cargando inicio' };
  }

  if (path === '/prestamos/cobrar') {
    return { variant: 'form', tone: 'collection', label: 'Cargando pantalla de cobros' };
  }
  if (path === '/prestamos/nuevo') {
    return { variant: 'form', tone: 'client', label: 'Cargando préstamo' };
  }
  if (/^\/prestamos\/[^/]+\/editar$/.test(path)) {
    return { variant: 'form', tone: 'client', label: 'Cargando edición del préstamo' };
  }
  if (path.startsWith('/prestamos/')) {
    return { variant: 'detail', tone: 'client', label: 'Cargando préstamo' };
  }
  if (path === '/prestamos') {
    return { variant: 'kpi-directory', tone: 'client', label: 'Cargando préstamos' };
  }

  if (path === '/clientes/nuevo') {
    return { variant: 'form', tone: 'client', label: 'Cargando cliente' };
  }
  if (/^\/clientes\/[^/]+\/editar$/.test(path)) {
    return { variant: 'form', tone: 'client', label: 'Cargando edición del cliente' };
  }
  if (path.startsWith('/clientes/')) {
    return { variant: 'detail', tone: 'client', label: 'Cargando cliente' };
  }
  if (path === '/clientes') {
    return { variant: 'kpi-directory', tone: 'client', label: 'Cargando clientes' };
  }

  if (path === '/inversionistas/nuevo') {
    return { variant: 'form', tone: 'investor', label: 'Cargando inversionista' };
  }
  if (/^\/inversionistas\/[^/]+\/pagar$/.test(path)) {
    return { variant: 'form', tone: 'investor', label: 'Cargando pago de intereses' };
  }
  if (path.startsWith('/inversionistas/')) {
    return { variant: 'detail', tone: 'investor', label: 'Cargando inversionista' };
  }
  if (path === '/inversionistas') {
    return { variant: 'kpi-directory', tone: 'investor', label: 'Cargando inversionistas' };
  }
  if (path.startsWith('/inversiones/')) {
    return { variant: 'detail', tone: 'investor', label: 'Cargando inversión' };
  }

  if (path === '/caja' || path.startsWith('/caja/')) {
    return { variant: 'cash', tone: 'collection', label: 'Cargando caja' };
  }

  if (path.startsWith('/carteras/')) {
    return { variant: 'detail', tone: 'client', label: 'Cargando cartera' };
  }
  if (path === '/carteras') {
    return { variant: 'card-grid', tone: 'client', label: 'Cargando carteras' };
  }

  if (path === '/cobranza' || path.startsWith('/cobranza/')) {
    return { variant: 'cobranza', tone: 'collection', label: 'Cargando cobranza' };
  }
  if (path === '/agenda' || path.startsWith('/agenda/')) {
    return { variant: 'cobranza', tone: 'collection', label: 'Cargando agenda' };
  }
  if (path === '/nomina' || path.startsWith('/nomina/')) {
    return { variant: 'hero-kpi-table', tone: 'collection', label: 'Cargando nómina' };
  }
  if (path === '/reportes' || path.startsWith('/reportes/')) {
    return { variant: 'reports', tone: 'client', label: 'Cargando reportes' };
  }
  if (path === '/documentos' || path.startsWith('/documentos/')) {
    return { variant: 'card-grid', tone: 'client', label: 'Cargando documentos' };
  }
  if (path === '/solicitudes' || path.startsWith('/solicitudes/')) {
    return { variant: 'directory', tone: 'client', label: 'Cargando solicitudes' };
  }
  if (path === '/actividad' || path.startsWith('/actividad/')) {
    return { variant: 'directory', tone: 'client', label: 'Cargando actividad' };
  }
  if (path === '/configuracion' || path.startsWith('/configuracion/')) {
    return { variant: 'form', tone: 'client', label: 'Cargando configuración' };
  }
  if (path === '/recibos' || path.startsWith('/recibos/')) {
    return { variant: 'form', tone: 'client', label: 'Cargando recibos' };
  }
  if (path === '/simulador' || path.startsWith('/simulador/')) {
    return { variant: 'form', tone: 'client', label: 'Cargando simulador' };
  }

  return { variant: 'directory', tone: 'client', label: 'Cargando contenido' };
}
