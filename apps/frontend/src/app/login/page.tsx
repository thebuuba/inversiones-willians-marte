'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AxiosError } from 'axios';
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  HandCoins,
  Info,
  Loader2,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  TrendingUp,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';
import { hasAnyPermission, resolveUserPermissions } from '@inversiones/shared';
import { useAuth } from '@/lib/auth-context';
import { getStoredAuth } from '@/lib/auth-session';
import { fetchClientCache } from '@/lib/client-cache';
import { getDashboardOverview } from '@/lib/api/dashboard';
import { prefetchRouteData } from '@/lib/route-prefetch';
import { getFirstAllowedRoute } from '@/lib/use-permissions';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [helpTopic, setHelpTopic] = useState<'forgot' | 'support' | null>(null);
  const [loading, setLoading] = useState(false);
  const [slowLogin, setSlowLogin] = useState(false);
  const { login } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading || process.env.NEXT_PUBLIC_DESKTOP !== 'true') return;
    const timer = window.setTimeout(() => setSlowLogin(true), 2_000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('theme', next);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    setLoading(true);
    try {
      await login(username, password);
      const storedUser = getStoredAuth().user;
      const role = storedUser?.role;
      const permissions = resolveUserPermissions(role, storedUser?.permissions);
      const isAdmin = String(role ?? '').trim().toUpperCase() === 'ADMIN';
      const targetRoute = getFirstAllowedRoute(permissions, role);
      if (hasAnyPermission(permissions, ['dashboard.view', 'reports.viewOperational'], role)) {
        void fetchClientCache('dashboard-overview', getDashboardOverview, 60_000).catch(
          () => undefined,
        );
      }
      prefetchRouteData(targetRoute, { isAdmin, permissions, role });
      router.push(targetRoute);
    } catch (err) {
      const error = err as AxiosError<{ error?: string; message?: string | string[] }>;
      const message = error.response?.data?.message;
      setError(
        Array.isArray(message)
          ? message.join(' ')
          : (message ?? error.response?.data?.error ?? 'Error al iniciar sesión'),
      );
    } finally {
      setSlowLogin(false);
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-dvh w-full grid-cols-1 bg-page font-sans text-text-primary lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
      <aside className="hidden p-5 lg:flex xl:p-6" aria-label="Inversiones Willians Marte">
        <div className="iwm-liquidity-gradient relative flex w-full flex-col justify-between overflow-hidden rounded-panel p-8 text-white shadow-xl shadow-teal-900/20 xl:p-10">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div className="absolute -right-24 -top-24 size-80 rounded-full bg-white/5" />
            <div className="absolute -right-10 -top-10 size-52 rounded-full bg-white/5" />
            <div className="absolute -bottom-6 right-8 flex items-end gap-4">
              <div className="h-24 w-9 rounded-t-full bg-white/5" />
              <div className="h-40 w-9 rounded-t-full bg-white/5" />
              <div className="h-56 w-9 rounded-t-full bg-white/5" />
              <div className="h-72 w-9 rounded-t-full bg-white/5" />
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-white/18 text-white ring-2 ring-white/25">
              <svg
                aria-hidden="true"
                className="size-6"
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M12 24.5 L20.5 46 L29.5 26.5 L38.5 46 L49 20.5"
                  stroke="currentColor"
                  strokeWidth="6.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M41.5 19.2 L51.5 15 L54.6 25.2"
                  stroke="currentColor"
                  strokeWidth="5.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              <p className="text-base font-extrabold tracking-tight text-white">Willians Marte</p>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/75">
                INVERSIONES
              </p>
            </div>
          </div>

          <div className="relative z-10 my-auto py-8">
            <p className="max-w-md text-3xl font-extrabold leading-[1.12] tracking-tight text-white xl:text-[36px]">
              Control financiero claro, en un solo lugar.
            </p>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-white/80">
              Gestiona préstamos, cobranza, caja e inversionistas con visibilidad en tiempo real.
            </p>

            <ul className="mt-8 max-w-md space-y-3">
              {[
                {
                  icon: HandCoins,
                  title: 'Cobranza y cartera',
                  description: 'Seguimiento de cuotas, mora y promesas',
                },
                {
                  icon: Wallet,
                  title: 'Caja diaria',
                  description: 'Entradas, salidas y cuadre al instante',
                },
                {
                  icon: TrendingUp,
                  title: 'Inversionistas',
                  description: 'Capital, cortes de interés y recibos',
                },
              ].map(({ icon: Icon, title, description }) => (
                <li
                  key={title}
                  className="flex items-center gap-3.5 rounded-2xl bg-white/10 px-4 py-3 backdrop-blur-[2px]"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-white/75">{description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative z-10 flex items-center justify-between gap-4 border-t border-white/15 pt-5 text-xs text-white/70">
            <p>Inversiones Willians Marte · República Dominicana</p>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-[11px] font-semibold text-white/90">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              Acceso seguro
            </span>
          </div>
        </div>
      </aside>

      <div className="relative flex min-h-dvh flex-col items-center justify-center px-5 py-10 sm:px-8 lg:min-h-0 lg:px-12">
        <button
          type="button"
          onClick={toggleTheme}
          className="absolute right-5 top-5 flex size-10 items-center justify-center rounded-full bg-card text-text-secondary shadow-soft hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-page sm:right-8 sm:top-6 dark:ring-1 dark:ring-white/5"
        >
          <Moon className="size-4 dark:hidden" aria-hidden="true" />
          <Sun className="hidden size-4 dark:block" aria-hidden="true" />
          <span className="sr-only dark:hidden">Activar tema oscuro</span>
          <span className="sr-only hidden dark:block">Activar tema claro</span>
        </button>

        <div className="mb-7 flex items-center gap-3 lg:hidden">
          <div className="flex size-11 items-center justify-center rounded-full bg-action-primary text-sm font-extrabold tracking-tighter text-action-foreground shadow-action">
            IW
          </div>
          <div>
            <p className="text-lg font-extrabold tracking-tight text-text-primary">Willians Marte</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-text-muted">
              INVERSIONES
            </p>
          </div>
        </div>

        <div className="w-full max-w-[420px] rounded-panel bg-card p-7 shadow-card sm:p-8 dark:ring-1 dark:ring-white/5">
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">Iniciar sesión</h1>
          <p className="mt-1 text-sm text-text-muted">Ingresa tus credenciales para continuar.</p>

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-center gap-2 rounded-2xl border border-state-danger/25 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
            >
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{error}</span>
            </div>
          )}

          {helpTopic && (
            <div
              role="status"
              className="mt-5 flex items-start gap-2.5 rounded-2xl border border-primary-border bg-primary-soft px-4 py-3 text-xs text-primary"
            >
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1 leading-relaxed">
                {helpTopic === 'forgot'
                  ? 'Para restablecer tu contraseña, solicita al administrador de Inversiones Willians Marte actualizar tu clave desde Configuración → Usuarios.'
                  : 'Comunícate con el administrador del sistema o el encargado de operaciones de Inversiones Willians Marte para activar o desbloquear tu cuenta.'}
              </div>
              <button
                type="button"
                aria-label="Cerrar mensaje de ayuda"
                onClick={() => setHelpTopic(null)}
                className="flex size-6 shrink-0 items-center justify-center rounded-full text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" aria-busy={loading}>
            <div>
              <label
                htmlFor="username"
                className="mb-1.5 block text-xs font-semibold text-text-secondary"
              >
                Usuario
              </label>
              <div className="flex h-12 items-center gap-2.5 rounded-xl border border-transparent bg-surface-subtle px-3.5 transition-[border-color,box-shadow] focus-within:border-primary/40 focus-within:bg-card focus-within:ring-2 focus-within:ring-primary/15">
                <UserRound className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ingresa tu usuario"
                  required
                  className="h-full min-w-0 flex-1 bg-transparent text-sm font-medium text-text-primary outline-none placeholder:text-text-muted"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                <label htmlFor="password" className="block text-xs font-semibold text-text-secondary">
                  Contraseña
                </label>
                <button
                  type="button"
                  onClick={() => setHelpTopic('forgot')}
                  className="text-xs font-semibold text-primary transition hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
              <div className="flex h-12 items-center gap-2.5 rounded-xl border border-transparent bg-surface-subtle px-3.5 transition-[border-color,box-shadow] focus-within:border-primary/40 focus-within:bg-card focus-within:ring-2 focus-within:ring-primary/15">
                <Lock className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="h-full min-w-0 flex-1 bg-transparent text-sm font-medium text-text-primary outline-none placeholder:text-text-muted"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="flex size-8 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-action-primary px-6 text-sm font-bold text-action-foreground shadow-action transition-transform hover:bg-action-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card active:scale-[0.99] disabled:pointer-events-none disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    {loading && slowLogin ? 'Sincronizando tu oficina...' : 'Iniciando sesión...'}
                  </>
                ) : (
                  <>
                    Iniciar sesión
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        <p className="mt-6 text-center text-xs font-medium text-text-muted">
          ¿Problemas para acceder?{' '}
          <button
            type="button"
            onClick={() => setHelpTopic('support')}
            className="font-semibold text-primary transition hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Contactar soporte
          </button>
        </p>
      </div>
    </main>
  );
}
