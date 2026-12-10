'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AxiosError } from 'axios';
import { Eye, EyeOff, Info, Landmark, X } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { fetchClientCache } from '@/lib/client-cache';
import { getDashboardOverview } from '@/lib/api/dashboard';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [helpTopic, setHelpTopic] = useState<'forgot' | 'support' | null>(null);
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const router = useRouter();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    setLoading(true);
    try {
      await login(username, password);
      void fetchClientCache('dashboard-overview', getDashboardOverview, 60_000).catch(
        () => undefined,
      );
      router.push('/inicio');
    } catch (err) {
      const error = err as AxiosError<{ error?: string; message?: string | string[] }>;
      const message = error.response?.data?.message;
      setError(
        Array.isArray(message)
          ? message.join(' ')
          : (message ?? error.response?.data?.error ?? 'Error al iniciar sesión'),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-page px-5 py-8 font-sans text-text-primary">
      <div className="w-full max-w-[420px]">
        <div className="mb-7 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-text-primary text-text-inverse shadow-soft">
            <Landmark className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-[26px] font-extrabold leading-tight tracking-[-0.025em] text-text-primary">
            Willians Marte
          </h1>
          <p className="mt-1.5 text-sm font-medium text-text-secondary">
            Sistema de Préstamos · Ingresa tus credenciales
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-[20px] border border-border-soft bg-card p-6 shadow-card sm:p-7"
        >
          {error && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-danger/30 bg-danger-bg px-4 py-3 text-xs font-semibold text-danger"
            >
              {error}
            </div>
          )}

          {helpTopic && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-primary-border bg-primary-soft px-3.5 py-3 text-xs text-primary"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="flex-1 leading-relaxed">
                {helpTopic === 'forgot'
                  ? 'Para restablecer tu contraseña, solicita al administrador de Inversiones Willians Marte actualizar tu clave desde Configuración → Usuarios.'
                  : 'Comunícate con el administrador del sistema o el encargado de operaciones de Inversiones Willians Marte para activar o desbloquear tu cuenta.'}
              </div>
              <button
                type="button"
                aria-label="Cerrar mensaje de ayuda"
                onClick={() => setHelpTopic(null)}
                className="text-primary hover:opacity-75"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label
                htmlFor="username"
                className="mb-1.5 block text-xs font-semibold text-text-primary"
              >
                Nombre de usuario
              </label>
              <div className="flex h-11 items-center rounded-xl border border-border-strong-ui bg-surface-subtle px-3.5 transition-colors focus-within:border-primary focus-within:bg-card focus-within:ring-2 focus-within:ring-primary-soft">
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="usuario"
                  required
                  className="h-full flex-1 bg-transparent text-sm font-medium text-text-primary outline-none placeholder:text-text-muted"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-4">
                <label htmlFor="password" className="block text-xs font-semibold text-text-primary">
                  Contraseña
                </label>
                <button
                  type="button"
                  onClick={() => setHelpTopic('forgot')}
                  className="text-xs font-semibold text-primary transition-colors hover:underline"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
              <div className="flex h-11 items-center gap-3 rounded-xl border border-border-strong-ui bg-surface-subtle px-3.5 transition-colors focus-within:border-primary focus-within:bg-card focus-within:ring-2 focus-within:ring-primary-soft">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="h-full flex-1 bg-transparent text-sm font-medium text-text-primary outline-none placeholder:text-text-muted"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="text-text-muted transition-colors hover:text-text-primary"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 h-11 w-full rounded-xl bg-text-primary text-sm font-semibold text-text-inverse transition hover:opacity-90 active:translate-y-px disabled:pointer-events-none disabled:opacity-60"
            >
              {loading ? 'Iniciando sesión...' : 'Iniciar sesión'}
            </button>
          </div>
        </form>

        <p className="mt-6 text-center text-xs font-medium text-text-secondary">
          ¿Problemas para acceder?{' '}
          <button
            type="button"
            onClick={() => setHelpTopic('support')}
            className="font-semibold text-primary transition-colors hover:underline"
          >
            Contactar soporte
          </button>
        </p>
      </div>
    </main>
  );
}
