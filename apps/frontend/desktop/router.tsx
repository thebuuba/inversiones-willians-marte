import { lazy, Suspense, useEffect, type ComponentProps } from 'react';
import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';
import { DashboardHome } from '@/components/dashboard/dashboard-home';
import { ClientsPanel } from '@/components/clients/clients-panel';
import { AddClientPage } from '@/components/clients/add-client-page';
import { ClientDetailPage } from '@/components/clients/client-detail-page';
import { LoansPage } from '@/components/loans/loans-page';
import { NewLoanPage } from '@/components/loans/new-loan-page';
import { RegisterLoanPaymentPage } from '@/components/loans/register-loan-payment-page';
import { LoanDetailPage } from '@/components/loans/loan-detail-page';
import { PayrollWorkbenchPage } from '@/components/payroll/payroll-workbench-page';
import { CobranzaCenter } from '@/components/cobranza/cobranza-center';
import { CashPanel } from '@/components/cash/cash-panel';
import { PortfoliosPage } from '@/components/portfolios/portfolios-page';
import { InvestorsPanel } from '@/components/investors/investors-panel';
import { InvestorDetailPage } from '@/components/investors/investor-detail-page';
import { InvestmentDetailPage } from '@/components/investors/investment-detail-page';
import { RequestsPanel } from '@/components/requests/requests-panel';
import { ManualReceiptsPage } from '@/components/receipts/manual-receipts-page';
import DocumentosPage from '@/app/documentos/page';
import ReportesPage from '@/app/reportes/page';
import { SettingsPage } from '@/components/settings/settings-page';
import {
  navigate,
  registerRoutePreloader,
  usePathname,
  useSearchParams,
} from './shims/next-navigation.ts';

type SkeletonTone = 'client' | 'investor' | 'collection';
type SkeletonVariant = NonNullable<ComponentProps<typeof PagePanelSkeleton>['variant']>;

type SkeletonConfig = {
  variant: SkeletonVariant;
  tone?: SkeletonTone;
  label: string;
};

export type DesktopRouteId =
  | 'root'
  | 'login'
  | 'setup'
  | 'offline'
  | 'inicio'
  | 'clientes'
  | 'clientes-nuevo'
  | 'cliente-detalle'
  | 'cliente-editar'
  | 'prestamos'
  | 'prestamo-nuevo'
  | 'prestamo-cobrar'
  | 'prestamo-detalle'
  | 'prestamo-editar'
  | 'nomina'
  | 'cobranza'
  | 'agenda'
  | 'caja'
  | 'carteras'
  | 'cartera-detalle'
  | 'inversionistas'
  | 'inversionista-nuevo'
  | 'inversionista-pago'
  | 'inversionista-detalle'
  | 'inversion-detalle'
  | 'solicitudes'
  | 'documentos'
  | 'recibos'
  | 'reportes'
  | 'simulador'
  | 'actividad'
  | 'configuracion'
  | 'captura-documento'
  | 'captura-foto-cliente'
  | 'not-found';

export type DesktopRouteMatch = {
  id: DesktopRouteId;
  params: Record<string, string>;
  skeleton: SkeletonConfig;
  redirectTo?: string;
};

type RoutePattern = {
  id: DesktopRouteId;
  segments: string[];
  skeleton: SkeletonConfig;
};

const ROOT_SKELETON: SkeletonConfig = {
  variant: 'dashboard',
  label: 'Cargando panel',
};

const NOT_FOUND_SKELETON: SkeletonConfig = {
  variant: 'detail',
  tone: 'client',
  label: 'Cargando',
};

const ROUTE_PATTERNS: RoutePattern[] = [
  {
    id: 'login',
    segments: ['login'],
    skeleton: { variant: 'form', tone: 'client', label: 'Cargando inicio de sesión' },
  },
  {
    id: 'setup',
    segments: ['setup'],
    skeleton: { variant: 'form', tone: 'client', label: 'Cargando configuración inicial' },
  },
  {
    id: 'offline',
    segments: ['offline'],
    skeleton: { variant: 'form', tone: 'client', label: 'Cargando conexión' },
  },
  {
    id: 'inicio',
    segments: ['inicio'],
    skeleton: ROOT_SKELETON,
  },
  {
    id: 'clientes',
    segments: ['clientes'],
    skeleton: { variant: 'kpi-directory', tone: 'client', label: 'Cargando clientes' },
  },
  {
    id: 'clientes-nuevo',
    segments: ['clientes', 'nuevo'],
    skeleton: { variant: 'form', tone: 'client', label: 'Cargando cliente' },
  },
  {
    id: 'cliente-editar',
    segments: ['clientes', ':clientId', 'editar'],
    skeleton: { variant: 'form', tone: 'client', label: 'Cargando edición del cliente' },
  },
  {
    id: 'cliente-detalle',
    segments: ['clientes', ':clientId'],
    skeleton: { variant: 'detail', tone: 'client', label: 'Cargando cliente' },
  },
  {
    id: 'prestamos',
    segments: ['prestamos'],
    skeleton: { variant: 'hero-kpi-table', tone: 'client', label: 'Cargando préstamos' },
  },
  {
    id: 'prestamo-nuevo',
    segments: ['prestamos', 'nuevo'],
    skeleton: { variant: 'form', tone: 'client', label: 'Cargando préstamo' },
  },
  {
    id: 'prestamo-cobrar',
    segments: ['prestamos', 'cobrar'],
    skeleton: { variant: 'form', tone: 'collection', label: 'Cargando pantalla de cobros' },
  },
  {
    id: 'prestamo-editar',
    segments: ['prestamos', ':id', 'editar'],
    skeleton: { variant: 'form', tone: 'client', label: 'Cargando edición del préstamo' },
  },
  {
    id: 'prestamo-detalle',
    segments: ['prestamos', ':id'],
    skeleton: { variant: 'detail', tone: 'client', label: 'Cargando préstamo' },
  },
  {
    id: 'nomina',
    segments: ['nomina'],
    skeleton: { variant: 'hero-kpi-table', tone: 'collection', label: 'Cargando nómina' },
  },
  {
    id: 'cobranza',
    segments: ['cobranza'],
    skeleton: { variant: 'cobranza', tone: 'collection', label: 'Cargando cobranza' },
  },
  {
    id: 'agenda',
    segments: ['agenda'],
    skeleton: { variant: 'cobranza', tone: 'collection', label: 'Cargando agenda' },
  },
  {
    id: 'caja',
    segments: ['caja'],
    skeleton: { variant: 'cash', tone: 'collection', label: 'Cargando caja' },
  },
  {
    id: 'carteras',
    segments: ['carteras'],
    skeleton: { variant: 'card-grid', tone: 'client', label: 'Cargando carteras' },
  },
  {
    id: 'cartera-detalle',
    segments: ['carteras', ':id'],
    skeleton: { variant: 'detail', tone: 'client', label: 'Cargando cartera' },
  },
  {
    id: 'inversionistas',
    segments: ['inversionistas'],
    skeleton: { variant: 'kpi-directory', tone: 'investor', label: 'Cargando inversionistas' },
  },
  {
    id: 'inversionista-nuevo',
    segments: ['inversionistas', 'nuevo'],
    skeleton: { variant: 'form', tone: 'investor', label: 'Cargando inversionista' },
  },
  {
    id: 'inversionista-pago',
    segments: ['inversionistas', 'pago'],
    skeleton: { variant: 'form', tone: 'investor', label: 'Cargando pago a inversionista' },
  },
  {
    id: 'inversionista-detalle',
    segments: ['inversionistas', ':id'],
    skeleton: { variant: 'detail', tone: 'investor', label: 'Cargando inversionista' },
  },
  {
    id: 'inversion-detalle',
    segments: ['inversiones', ':investmentId'],
    skeleton: { variant: 'detail', tone: 'investor', label: 'Cargando inversión' },
  },
  {
    id: 'solicitudes',
    segments: ['solicitudes'],
    skeleton: { variant: 'directory', tone: 'client', label: 'Cargando solicitudes' },
  },
  {
    id: 'documentos',
    segments: ['documentos'],
    skeleton: { variant: 'card-grid', tone: 'client', label: 'Cargando documentos' },
  },
  {
    id: 'recibos',
    segments: ['recibos'],
    skeleton: { variant: 'form', tone: 'client', label: 'Cargando recibos' },
  },
  {
    id: 'reportes',
    segments: ['reportes'],
    skeleton: { variant: 'reports', tone: 'client', label: 'Cargando reportes' },
  },
  {
    id: 'simulador',
    segments: ['simulador'],
    skeleton: { variant: 'form', tone: 'client', label: 'Cargando simulador' },
  },
  {
    id: 'actividad',
    segments: ['actividad'],
    skeleton: { variant: 'directory', tone: 'client', label: 'Cargando actividad' },
  },
  {
    id: 'configuracion',
    segments: ['configuracion'],
    skeleton: { variant: 'form', tone: 'client', label: 'Cargando configuración' },
  },
  {
    id: 'captura-documento',
    segments: ['captura-documento', ':token'],
    skeleton: { variant: 'form', tone: 'client', label: 'Cargando captura de documento' },
  },
  {
    id: 'captura-foto-cliente',
    segments: ['captura-foto-cliente', ':token'],
    skeleton: { variant: 'form', tone: 'client', label: 'Cargando captura de foto' },
  },
];

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function normalizePathname(pathname: string): string[] {
  const withoutQuery = pathname.split(/[?#]/, 1)[0] ?? '/';
  const trimmed = withoutQuery.replace(/^\/+|\/+$/g, '');
  if (!trimmed) return [];
  return trimmed
    .split('/')
    .filter((segment) => segment.length > 0)
    .map(decodeSegment);
}

export function matchDesktopRoute(pathname: string): DesktopRouteMatch {
  const segments = normalizePathname(pathname);
  if (segments.length === 0) {
    return {
      id: 'root',
      params: {},
      redirectTo: '/inicio',
      skeleton: ROOT_SKELETON,
    };
  }

  for (const route of ROUTE_PATTERNS) {
    if (route.segments.length !== segments.length) continue;
    const params: Record<string, string> = {};
    let matched = true;
    for (let index = 0; index < route.segments.length; index += 1) {
      const patternSegment = route.segments[index];
      const actualSegment = segments[index];
      if (patternSegment.startsWith(':')) {
        params[patternSegment.slice(1)] = actualSegment;
      } else if (patternSegment !== actualSegment) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return { id: route.id, params, skeleton: route.skeleton };
    }
  }

  return { id: 'not-found', params: {}, skeleton: NOT_FOUND_SKELETON };
}

const loadLoginPage = () => import('@/app/login/page');
const loadSetupPage = () => import('@/app/setup/page');
const loadOfflinePage = () => import('@/app/offline/page');
const loadNotFound = () => import('@/app/not-found');
const loadAddInvestorPage = () => import('@/app/inversionistas/nuevo/page');
const loadSimuladorPage = () => import('@/app/simulador/page');
const loadActividadPage = () => import('@/app/actividad/page');
const loadEditLoanPage = () =>
  import('@/components/loans/edit-loan-page').then((module) => ({
    default: module.EditLoanPage,
  }));
const loadPortfolioDetailPage = () =>
  import('@/components/portfolios/portfolio-detail-page').then((module) => ({
    default: module.PortfolioDetailPage,
  }));
const loadRegisterInvestorPaymentPage = () =>
  import('@/components/investors/register-investor-payment-page').then((module) => ({
    default: module.RegisterInvestorPaymentPage,
  }));
const loadDocumentCapturePage = () =>
  import('@/components/documents/document-capture-page').then((module) => ({
    default: module.DocumentCapturePage,
  }));
const loadClientPhotoCapturePage = () =>
  import('@/components/clients/client-photo-capture-page').then((module) => ({
    default: module.ClientPhotoCapturePage,
  }));

const LoginPage = lazy(loadLoginPage);
const SetupPage = lazy(loadSetupPage);
const OfflinePage = lazy(loadOfflinePage);
const NotFound = lazy(loadNotFound);
const AddInvestorPage = lazy(loadAddInvestorPage);
const SimuladorPage = lazy(loadSimuladorPage);
const ActividadPage = lazy(loadActividadPage);
const EditLoanPage = lazy(loadEditLoanPage);
const PortfolioDetailPage = lazy(loadPortfolioDetailPage);
const RegisterInvestorPaymentPage = lazy(loadRegisterInvestorPaymentPage);
const DocumentCapturePage = lazy(loadDocumentCapturePage);
const ClientPhotoCapturePage = lazy(loadClientPhotoCapturePage);

const LAZY_ROUTE_LOADERS: Partial<Record<DesktopRouteId, () => Promise<unknown>>> = {
  login: loadLoginPage,
  setup: loadSetupPage,
  offline: loadOfflinePage,
  'not-found': loadNotFound,
  'inversionista-nuevo': loadAddInvestorPage,
  simulador: loadSimuladorPage,
  actividad: loadActividadPage,
  'prestamo-editar': loadEditLoanPage,
  'cartera-detalle': loadPortfolioDetailPage,
  'inversionista-pago': loadRegisterInvestorPaymentPage,
  'captura-documento': loadDocumentCapturePage,
  'captura-foto-cliente': loadClientPhotoCapturePage,
};

const preloadedRoutes = new Set<DesktopRouteId>();

export function preloadDesktopRoute(href: string): void {
  const route = matchDesktopRoute(href);
  const loader = LAZY_ROUTE_LOADERS[route.id];
  if (!loader || preloadedRoutes.has(route.id)) return;
  preloadedRoutes.add(route.id);
  void loader().catch(() => {
    preloadedRoutes.delete(route.id);
  });
}

registerRoutePreloader(preloadDesktopRoute);

function decodeRouteToken(token: string): string {
  try {
    return decodeURIComponent(token);
  } catch {
    return token;
  }
}

function RedirectToInicio() {
  useEffect(() => {
    navigate('/inicio', { replace: true });
  }, []);

  return <PagePanelSkeleton variant="dashboard" label="Cargando panel" />;
}

function renderRoute(route: DesktopRouteMatch, clientRefreshKey: string) {
  switch (route.id) {
    case 'login':
      return <LoginPage />;
    case 'setup':
      return <SetupPage />;
    case 'offline':
      return <OfflinePage />;
    case 'inicio':
      return <DashboardHome />;
    case 'clientes':
      return <ClientsPanel />;
    case 'clientes-nuevo':
      return <AddClientPage />;
    case 'cliente-detalle':
      return (
        <ClientDetailPage
          key={clientRefreshKey}
          clientId={Number(route.params.clientId)}
        />
      );
    case 'cliente-editar':
      return <AddClientPage clientId={Number(route.params.clientId)} />;
    case 'prestamos':
      return <LoansPage />;
    case 'prestamo-nuevo':
      return <NewLoanPage />;
    case 'prestamo-cobrar':
      return <RegisterLoanPaymentPage />;
    case 'prestamo-detalle':
      return <LoanDetailPage loanId={route.params.id} />;
    case 'prestamo-editar':
      return <EditLoanPage loanId={route.params.id} />;
    case 'nomina':
      return <PayrollWorkbenchPage />;
    case 'cobranza':
      return <CobranzaCenter initialView="cola" />;
    case 'agenda':
      return <CobranzaCenter initialView="agenda" />;
    case 'caja':
      return <CashPanel />;
    case 'carteras':
      return <PortfoliosPage />;
    case 'cartera-detalle':
      return <PortfolioDetailPage portfolioId={route.params.id} />;
    case 'inversionistas':
      return <InvestorsPanel />;
    case 'inversionista-nuevo':
      return <AddInvestorPage />;
    case 'inversionista-pago':
      return <RegisterInvestorPaymentPage />;
    case 'inversionista-detalle':
      return <InvestorDetailPage investorId={route.params.id} />;
    case 'inversion-detalle':
      return <InvestmentDetailPage investmentId={route.params.investmentId} />;
    case 'solicitudes':
      return <RequestsPanel />;
    case 'documentos':
      return <DocumentosPage />;
    case 'recibos':
      return <ManualReceiptsPage />;
    case 'reportes':
      return <ReportesPage />;
    case 'simulador':
      return <SimuladorPage />;
    case 'actividad':
      return <ActividadPage />;
    case 'configuracion':
      return <SettingsPage />;
    case 'captura-documento':
      return <DocumentCapturePage token={decodeRouteToken(route.params.token)} />;
    case 'captura-foto-cliente':
      return <ClientPhotoCapturePage token={decodeRouteToken(route.params.token)} />;
    case 'not-found':
      return <NotFound />;
    default:
      return <NotFound />;
  }
}

export function DesktopRouter() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const route = matchDesktopRoute(pathname);
  const clientRefreshKey =
    route.id === 'cliente-detalle' ? (searchParams.get('_') ?? 'default') : 'default';

  if (route.id === 'root') {
    return <RedirectToInicio />;
  }

  return (
    <Suspense fallback={<PagePanelSkeleton {...route.skeleton} />}>
      {renderRoute(route, clientRefreshKey)}
    </Suspense>
  );
}
