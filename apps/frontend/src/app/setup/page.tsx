'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { getStoredAuth, saveStoredAuth } from '@/lib/auth-session';
import { DEFAULT_CLOUD_API_URL, linkCloudAccount, type LinkCloudResult } from '@/lib/api/sync';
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
const actionClass = 'rounded-full bg-action-primary text-action-foreground px-5 py-3 text-sm font-semibold hover:bg-action-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:opacity-50';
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
  const [cloudForm, setCloudForm] = useState({ cloudApiUrl: DEFAULT_CLOUD_API_URL, username: '', password: '' });
  const [cloudResult, setCloudResult] = useState<LinkCloudResult | null>(null);
  const [showCloudPassword, setShowCloudPassword] = useState(false);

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

  async function handleCloudLink(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const result = await linkCloudAccount({ ...cloudForm, cloudApiUrl: cloudForm.cloudApiUrl.trim(), username: cloudForm.username.trim() });
      if (!result.linked) throw new Error('Cloud link unsuccessful');
      setCloudForm((previous) => ({ ...previous, password: '' }));
      setCloudResult(result);
    } catch {
      setError('No pudimos conectar con la nube. Revisa la URL, el usuario, la contraseña y la conexión e inténtalo de nuevo.');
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
                    <button key={id} type="button" aria-pressed={mode === id} disabled={busy || Boolean(restored) || Boolean(cloudResult)}
                      onClick={() => { setMode(id); setError(''); }}
                      className={`rounded-full px-4 py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 ${mode === id ? 'bg-action-primary text-action-foreground' : 'bg-surface-subtle text-text-secondary'}`}>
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
                      <input type="file" accept=".iwmbackup,.gz" required disabled={busy} className="mt-4 block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-action-primary file:px-4 file:py-2 file:text-action-foreground" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
                    </label>
                    {!file && <p className="text-sm text-text-muted">Aún no has seleccionado un respaldo.</p>}
                    <button type="submit" disabled={!file || busy} className={actionClass}>{busy ? 'Importando respaldo…' : 'Importar respaldo'}</button>
                  </form>
                ))}
                {mode === 'cloud' && (cloudResult ? (
                  <div role="status" className="space-y-4">
                    <h3 className="font-bold">Oficina vinculada con la nube</h3>
                    <p className="text-sm text-state-success">Tus datos están listos. Inicia sesión con tu cuenta de la nube.</p>
                    <dl className="space-y-2 text-sm">{Object.entries(cloudResult.restoredCounts ?? {}).map(([table, count]) => <div key={table} className="flex justify-between gap-4"><dt className="break-all">{table}</dt><dd className="tabular-nums">{count}</dd></div>)}{cloudResult.restoredFiles !== undefined && <div className="flex justify-between"><dt>Archivos restaurados</dt><dd className="tabular-nums">{cloudResult.restoredFiles}</dd></div>}</dl>
                    <button type="button" className={actionClass} onClick={() => router.replace('/login')}>Ir a iniciar sesión</button>
                  </div>
                ) : (
                  <form onSubmit={handleCloudLink} className="space-y-4" aria-busy={busy}>
                    <h3 className="text-lg font-bold">Trae los datos de tu oficina en la nube</h3>
                    <p className="text-sm text-text-secondary">Conecta tu cuenta para descargar los datos y activar la sincronización Online ↔ Offline.</p>
                    <fieldset disabled={busy} className="space-y-4">
                      <label className="block text-sm font-semibold">URL del servidor en la nube
                        <input required type="url" className={inputClass} value={cloudForm.cloudApiUrl} onChange={(event) => setCloudForm({ ...cloudForm, cloudApiUrl: event.target.value })} />
                      </label>
                      <label className="block text-sm font-semibold">Usuario de la nube
                        <input required autoComplete="username" className={inputClass} value={cloudForm.username} onChange={(event) => setCloudForm({ ...cloudForm, username: event.target.value })} />
                      </label>
                      <label className="block text-sm font-semibold">Contraseña
                        <input required type={showCloudPassword ? 'text' : 'password'} autoComplete="current-password" className={inputClass} value={cloudForm.password} onChange={(event) => setCloudForm({ ...cloudForm, password: event.target.value })} />
                      </label>
                      <button type="button" aria-pressed={showCloudPassword} className="rounded-full bg-surface-subtle px-4 py-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-primary" onClick={() => setShowCloudPassword((value) => !value)}>{showCloudPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}</button>
                    </fieldset>
                    {busy && <p role="status" className="text-sm text-text-secondary">Descargando datos desde la nube...</p>}
                    <button type="submit" disabled={busy} className={actionClass}>{busy ? 'Conectando...' : 'Vincular con la nube'}</button>
                  </form>
                ))}
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}
