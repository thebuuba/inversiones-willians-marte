'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { getStoredAuth, saveStoredAuth } from '@/lib/auth-session';
import {
  getSetupStatus,
  initializeSetup,
  restoreInitialBackup,
  type BackupRestoreResult,
} from '@/lib/api/setup';

type SetupMode = 'new' | 'import' | 'cloud';
const modes = [
  { id: 'new', label: 'Oficina local nueva' },
  { id: 'import', label: 'Importar respaldo (.iwmbackup)' },
  { id: 'cloud', label: 'Conectar con la nube' },
] as const;
const actionClass = 'rounded-full bg-primary text-text-inverse px-5 py-3 text-sm font-semibold hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:opacity-50';
const inputClass = 'mt-1 w-full rounded-xl border border-border-soft bg-surface-subtle px-3 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

export default function SetupPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<SetupMode>('new');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [restored, setRestored] = useState<BackupRestoreResult | null>(null);
  const [form, setForm] = useState({
    adminName: '', adminUsername: 'admin', adminPassword: '', passwordConfirmation: '',
    companyName: 'Inversiones Willians Marte', companyPhone: '', seedDefaultProducts: true,
  });

  useEffect(() => {
    let active = true;
    void getSetupStatus().then((status) => {
      if (!active) return;
      if (!status.needsSetup) {
        router.replace(getStoredAuth().token ? '/inicio' : '/login');
        return;
      }
      setReady(true);
      setChecking(false);
    }).catch(() => {
      if (!active) return;
      setError('No pudimos comprobar la configuración. Revisa la conexión e inténtalo de nuevo.');
      setChecking(false);
    });
    return () => { active = false; };
  }, [router, attempt]);

  async function handleInitialize(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (form.adminPassword.length < 10) {
      setError('La contraseña debe tener al menos 10 caracteres.');
      return;
    }
    if (form.adminPassword !== form.passwordConfirmation) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setBusy(true);
    try {
      const { accessToken, user } = await initializeSetup({
        adminName: form.adminName.trim(), adminUsername: form.adminUsername.trim(),
        adminPassword: form.adminPassword, companyName: form.companyName.trim(),
        companyPhone: form.companyPhone.trim() || undefined,
        seedDefaultProducts: form.seedDefaultProducts,
      });
      saveStoredAuth({ user, token: accessToken });
      window.dispatchEvent(new Event('auth-changed'));
      router.replace('/inicio');
    } catch {
      setError('No pudimos crear la oficina. Revisa los datos e inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  async function handleImport(event: FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setError('');
    setBusy(true);
    try {
      setRestored(await restoreInitialBackup(file));
    } catch {
      setError('No pudimos importar el respaldo. Verifica que sea un archivo .iwmbackup válido.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh w-full grid-cols-1 gap-6 bg-page p-4 font-sans text-text-primary sm:p-6 lg:grid-cols-2">
      <aside className="iwm-client-hero-gradient flex flex-col justify-between rounded-panel p-6 text-white shadow-card sm:p-10">
        <p className="text-sm font-bold">Inversiones Willians Marte</p>
        <div className="py-10">
          <h1 className="text-3xl font-bold tracking-tight">Tu oficina, lista para empezar.</h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed">Configura tu administrador y tu empresa o recupera tus datos desde un respaldo seguro.</p>
        </div>
        <p className="text-xs">Préstamos, cobranza y caja en un solo lugar.</p>
      </aside>
      <section aria-label="Configuración inicial" className="rounded-panel bg-card p-6 shadow-card border border-border-soft/70 sm:p-8 dark:ring-1 dark:ring-white/5">
        {checking ? (
          <div role="status" aria-label="Comprobando configuración" className="space-y-6 motion-safe:animate-pulse">
            <span className="sr-only">Comprobando configuración…</span>
            <div className="h-8 w-2/3 rounded-full bg-surface-subtle" />
            <div className="h-12 rounded-full bg-surface-subtle" />
            <div className="h-64 rounded-2xl bg-surface-subtle" />
          </div>
        ) : (
          <>
            <h2 className="text-2xl font-bold">Bienvenido a tu oficina</h2>
            {error && <p role="alert" className="my-4 rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">{error}</p>}
            {!ready ? (
              <button type="button" className={actionClass} onClick={() => { setError(''); setChecking(true); setAttempt((value) => value + 1); }}>Reintentar</button>
            ) : (
              <>
                <div role="group" aria-label="Modo de configuración" className="my-6 flex flex-wrap gap-2">
                  {modes.map(({ id, label }) => (
                    <button key={id} type="button" aria-pressed={mode === id} disabled={busy || Boolean(restored)}
                      onClick={() => { setMode(id); setError(''); }}
                      className={`rounded-full px-4 py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 ${mode === id ? 'bg-primary text-text-inverse' : 'bg-surface-subtle text-text-secondary'}`}>
                      {label}
                    </button>
                  ))}
                </div>
                {mode === 'new' && (
                  <form onSubmit={handleInitialize} className="space-y-4" aria-busy={busy}>
                    <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
                      <label className="text-sm font-semibold sm:col-span-2">Nombre del administrador
                        <input required autoComplete="name" className={inputClass} value={form.adminName} onChange={(event) => setForm({ ...form, adminName: event.target.value })} />
                      </label>
                      <label className="text-sm font-semibold sm:col-span-2">Usuario
                        <input required autoComplete="username" className={inputClass} value={form.adminUsername} onChange={(event) => setForm({ ...form, adminUsername: event.target.value })} />
                      </label>
                      <label className="text-sm font-semibold sm:col-span-2">Contraseña (mínimo <span className="tabular-nums">10</span> caracteres)
                        <input required minLength={10} type={showPassword ? 'text' : 'password'} autoComplete="new-password" className={inputClass} value={form.adminPassword} onChange={(event) => setForm({ ...form, adminPassword: event.target.value })} />
                      </label>
                      <button type="button" aria-pressed={showPassword} className="justify-self-start rounded-full bg-surface-subtle px-4 py-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-primary" onClick={() => setShowPassword((value) => !value)}>{showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}</button>
                      <label className="text-sm font-semibold sm:col-span-2">Confirmar contraseña
                        <input required minLength={10} type={showPassword ? 'text' : 'password'} autoComplete="new-password" className={inputClass} value={form.passwordConfirmation} onChange={(event) => setForm({ ...form, passwordConfirmation: event.target.value })} />
                      </label>
                      <label className="text-sm font-semibold sm:col-span-2">Nombre de la empresa
                        <input required autoComplete="organization" className={inputClass} value={form.companyName} onChange={(event) => setForm({ ...form, companyName: event.target.value })} />
                      </label>
                      <label className="text-sm font-semibold sm:col-span-2">Teléfono (opcional)
                        <input type="tel" autoComplete="tel" className={inputClass} value={form.companyPhone} onChange={(event) => setForm({ ...form, companyPhone: event.target.value })} />
                      </label>
                      <label className="flex items-center gap-2 text-sm sm:col-span-2">
                        <input type="checkbox" checked={form.seedDefaultProducts} onChange={(event) => setForm({ ...form, seedDefaultProducts: event.target.checked })} />Crear productos de préstamo base
                      </label>
                    </fieldset>
                    <button type="submit" disabled={busy} className={actionClass}>{busy ? 'Creando oficina…' : 'Crear oficina y entrar'}</button>
                  </form>
                )}
                {mode === 'import' && (restored ? (
                  <div role="status" className="space-y-4">
                    <h3 className="font-bold">Respaldo importado</h3>
                    <dl className="space-y-2 text-sm">{Object.entries(restored.restoredCounts).map(([table, count]) => <div key={table} className="flex justify-between gap-4"><dt className="break-all">{table}</dt><dd className="tabular-nums">{count}</dd></div>)}<div className="flex justify-between"><dt>Archivos restaurados</dt><dd className="tabular-nums">{restored.restoredFiles}</dd></div></dl>
                    <button type="button" className={actionClass} onClick={() => router.replace('/login')}>Ir a iniciar sesión</button>
                  </div>
                ) : (
                  <form onSubmit={handleImport} className="space-y-4" aria-busy={busy}>
                    <label className="block rounded-2xl border border-dashed border-border-soft bg-surface-subtle p-6 text-sm font-semibold">Selecciona tu respaldo .iwmbackup
                      <input type="file" accept=".iwmbackup,.gz" required disabled={busy} className="mt-4 block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-primary file:px-4 file:py-2 file:text-text-inverse" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
                    </label>
                    {!file && <p className="text-sm text-text-muted">Aún no has seleccionado un respaldo.</p>}
                    <button type="submit" disabled={!file || busy} className={actionClass}>{busy ? 'Importando respaldo…' : 'Importar respaldo'}</button>
                  </form>
                ))}
                {mode === 'cloud' && (
                  <div className="space-y-4 text-sm leading-relaxed">
                    <h3 className="text-lg font-bold">Trae los datos de tu oficina en la nube</h3>
                    <ol className="list-decimal space-y-3 pl-5"><li>Abre Configuración en la versión web con tu cuenta de administrador.</li><li>Descarga el respaldo .iwmbackup desde Respaldo y restauración.</li><li>Impórtalo en la pestaña anterior para continuar con tus datos locales.</li></ol>
                    <p className="rounded-2xl bg-surface-subtle p-4">La sincronización automática Online ↔ Offline se activará desde Configuración una vez vinculada tu cuenta y disponible la integración. Por ahora, usa el respaldo para migrar tus datos.</p>
                    <button type="button" className={actionClass} onClick={() => setMode('import')}>Importar mi respaldo</button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}
