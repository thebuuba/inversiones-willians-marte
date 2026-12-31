'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { KeyRound, Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { actionMotionClass } from '@/components/ui/visual-system';
import {
  getSettings,
  updateCardPinVault,
  updateGeminiApiKey,
  type SystemSettings,
} from '@/lib/api/settings';
import { invalidateAfterSettingsMutation } from '@/lib/cache-invalidation';
import { readClientCache, writeClientCache } from '@/lib/client-cache';
import { toast } from '@/lib/toast';
import { BackupRestoreCard } from './backup-restore-card';
import { DesktopPrinterCard } from './desktop-printer-card';

export interface SecurityIntegrationsPanelProps {
  canManageSettings: boolean;
  canManageBackup: boolean;
}

const cardClass = 'rounded-panel border border-border-soft/70 bg-card p-5 sm:p-6 shadow-card dark:ring-1 dark:ring-white/5';
const inputClass = 'h-11 w-full rounded-xl border border-border-soft bg-surface-subtle/60 px-4 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';
const primaryClass = `inline-flex min-h-11 items-center justify-center rounded-full bg-action-primary px-5 py-2 text-sm font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover disabled:opacity-50 ${actionMotionClass}`;
const secondaryClass = `inline-flex min-h-11 items-center justify-center rounded-full bg-surface-subtle px-5 py-2 text-sm font-semibold text-text-primary disabled:opacity-50 ${actionMotionClass}`;
const configuredClass = 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300';
const unconfiguredClass = 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300';

export function SecurityIntegrationsPanel({
  canManageSettings,
  canManageBackup,
}: SecurityIntegrationsPanelProps) {
  const [settings, setSettings] = useState<SystemSettings | null>(() => readClientCache<SystemSettings>('settings')?.data ?? null);
  const [loading, setLoading] = useState(() => {
    const cached = readClientCache<SystemSettings>('settings');
    return !cached || cached.stale;
  });
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [currentAccessPin, setCurrentAccessPin] = useState('');
  const [newAccessPin, setNewAccessPin] = useState('');
  const [confirmAccessPin, setConfirmAccessPin] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [pinError, setPinError] = useState('');
  const [geminiError, setGeminiError] = useState('');
  const [saving, setSaving] = useState<'pin' | 'gemini' | null>(null);
  const mutationPending = useRef(false);

  useEffect(() => {
    if (!canManageSettings) return;
    const cached = readClientCache<SystemSettings>('settings');
    if (loadAttempt === 0 && cached && !cached.stale) return;
    let active = true;
    getSettings()
      .then((result) => {
        if (!active) return;
        writeClientCache('settings', result, 60_000);
        setSettings(result);
        setLoadError('');
      })
      .catch(() => {
        if (active) setLoadError('No pudimos cargar la configuración de seguridad. Inténtalo de nuevo.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canManageSettings, loadAttempt]);

  function cacheSecuritySettings(update: Partial<SystemSettings>) {
    const latest = readClientCache<SystemSettings>('settings')?.data ?? settings;
    if (!latest) return;
    const updated = { ...latest, ...update };
    invalidateAfterSettingsMutation();
    writeClientCache('settings', updated, 60_000);
    setSettings(updated);
  }

  async function savePin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManageSettings || !settings || loading || loadError || mutationPending.current) return;
    setPinError('');
    if (!/^\d{4,8}$/.test(newAccessPin) || (settings.hasCardPinVaultCode && !/^\d{4,8}$/.test(currentAccessPin))) {
      setPinError('El PIN de acceso debe contener entre 4 y 8 dígitos.');
      return;
    }
    if (newAccessPin !== confirmAccessPin) {
      setPinError('La confirmación del PIN no coincide.');
      return;
    }
    mutationPending.current = true;
    setSaving('pin');
    try {
      const result = await updateCardPinVault({
        currentAccessPin: settings.hasCardPinVaultCode ? currentAccessPin : undefined,
        newAccessPin,
      });
      cacheSecuritySettings(result);
      setCurrentAccessPin('');
      setNewAccessPin('');
      setConfirmAccessPin('');
      toast.success('PIN de acceso para tarjetas guardado correctamente.');
    } catch {
      setPinError('No pudimos guardar el PIN de acceso. Verifica el PIN actual e inténtalo de nuevo.');
    } finally {
      mutationPending.current = false;
      setSaving(null);
    }
  }

  async function saveGeminiKey(remove: boolean) {
    if (!canManageSettings || !settings || loading || loadError || mutationPending.current) return;
    if (remove && !confirmRemoval) return;
    setGeminiError('');
    if (!remove && !apiKey.trim()) {
      setGeminiError('Introduce la clave API de Google AI Studio.');
      return;
    }
    mutationPending.current = true;
    setSaving('gemini');
    try {
      const result = await updateGeminiApiKey(remove ? '' : apiKey.trim());
      cacheSecuritySettings(result);
      setApiKey('');
      setConfirmRemoval(false);
      toast.success(remove ? 'Clave API de Gemini eliminada correctamente.' : 'Clave API de Gemini guardada correctamente.');
    } catch {
      setGeminiError(remove ? 'No pudimos quitar la clave API. Inténtalo de nuevo.' : 'No pudimos guardar la clave API. Inténtalo de nuevo.');
    } finally {
      mutationPending.current = false;
      setSaving(null);
    }
  }

  const disabled = loading || Boolean(loadError) || Boolean(saving) || !settings;

  return (
    <div className="space-y-6">
      {canManageSettings && (
        <>
          {loadError && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">
              <p>{loadError}</p>
              <button type="button" disabled={loading} className={secondaryClass} onClick={() => {
                setLoading(true);
                setLoadError('');
                setLoadAttempt((attempt) => attempt + 1);
              }}>Reintentar</button>
            </div>
          )}
          {loading ? (
            <div role="status" aria-label="Cargando configuración de seguridad" className="space-y-6">
              {[0, 1].map((index) => (
                <Card key={index} className={cardClass}>
                  <SkeletonBone className="h-6 w-2/3" />
                  <SkeletonBone className="mt-3 h-4 w-full" />
                  <SkeletonBone className="mt-6 h-11 w-full rounded-xl" />
                </Card>
              ))}
            </div>
          ) : settings ? (
            <>
              <Card className={cardClass}>
                <header className="flex items-start gap-3.5">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"><KeyRound className="size-5" aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-[15px] font-bold text-text-primary">PIN de acceso para tarjetas</h2>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${settings.hasCardPinVaultCode ? configuredClass : unconfiguredClass}`}>{settings.hasCardPinVaultCode ? 'Configurado' : 'Sin configurar'}</span>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-text-secondary">Desbloquea los PIN cifrados de las tarjetas de clientes. Cada consulta queda registrada en la auditoría.</p>
                  </div>
                </header>
                <form onSubmit={(event) => void savePin(event)} className="mt-6 space-y-4" aria-busy={saving === 'pin'}>
                  <fieldset disabled={disabled} className="grid min-w-0 gap-4 rounded-2xl bg-surface-subtle/60 p-4 sm:grid-cols-2">
                    {settings.hasCardPinVaultCode && (
                      <label className="space-y-2 text-sm font-semibold text-text-secondary sm:col-span-2">PIN de acceso actual
                        <input type="password" inputMode="numeric" maxLength={8} minLength={4} pattern="[0-9]{4,8}" autoComplete="current-password" required value={currentAccessPin} onChange={(event) => setCurrentAccessPin(event.target.value)} className={`${inputClass} mt-2 tabular-nums`} />
                      </label>
                    )}
                    <label className="space-y-2 text-sm font-semibold text-text-secondary">Nuevo PIN de acceso (4 a 8 dígitos)
                      <input type="password" inputMode="numeric" maxLength={8} minLength={4} pattern="[0-9]{4,8}" autoComplete="new-password" required value={newAccessPin} onChange={(event) => setNewAccessPin(event.target.value)} className={`${inputClass} mt-2 tabular-nums`} />
                    </label>
                    <label className="space-y-2 text-sm font-semibold text-text-secondary">Confirmar PIN
                      <input type="password" inputMode="numeric" maxLength={8} minLength={4} pattern="[0-9]{4,8}" autoComplete="new-password" required value={confirmAccessPin} onChange={(event) => setConfirmAccessPin(event.target.value)} className={`${inputClass} mt-2 tabular-nums`} />
                    </label>
                  </fieldset>
                  {pinError && <p role="alert" className="rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">{pinError}</p>}
                  <button type="submit" disabled={disabled} className={primaryClass}>{saving === 'pin' ? 'Guardando…' : 'Guardar PIN de acceso'}</button>
                </form>
              </Card>
              <Card className={cardClass}>
                <header className="flex items-start gap-3.5">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"><Sparkles className="size-5" aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-[15px] font-bold text-text-primary">Escáner IA de vouchers (Gemini)</h2>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${settings.hasGeminiApiKey ? configuredClass : unconfiguredClass}`}>{settings.hasGeminiApiKey ? 'Configurada' : 'Sin configurar'}</span>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-text-secondary">La clave gratuita de Google AI Studio permite leer automáticamente los vouchers en <strong>Nómina</strong>.</p>
                  </div>
                </header>
                <form onSubmit={(event) => { event.preventDefault(); void saveGeminiKey(false); }} className="mt-6 space-y-4" aria-busy={saving === 'gemini'}>
                  <label className="block rounded-2xl bg-surface-subtle/60 p-4 text-sm font-semibold text-text-secondary">Clave API de Gemini
                    <input type="password" autoComplete="new-password" placeholder="AIza..." required disabled={disabled} value={apiKey} onChange={(event) => setApiKey(event.target.value)} className={`${inputClass} mt-2`} />
                  </label>
                  {geminiError && <p role="alert" className="rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">{geminiError}</p>}
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="submit" disabled={disabled} className={primaryClass}>{saving === 'gemini' ? 'Guardando…' : 'Guardar clave API'}</button>
                    {settings.hasGeminiApiKey && !confirmRemoval && (
                      <button type="button" disabled={disabled} onClick={() => setConfirmRemoval(true)} className={`inline-flex min-h-11 items-center justify-center rounded-full bg-rose-100 px-5 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50 dark:bg-rose-500/15 dark:text-rose-300 ${actionMotionClass}`}>Quitar clave</button>
                    )}
                  </div>
                  {settings.hasGeminiApiKey && confirmRemoval && (
                    <div role="group" aria-label="¿Quitar clave?" className="flex flex-wrap items-center gap-3 rounded-2xl bg-rose-50 p-4 text-sm text-rose-800 dark:bg-rose-500/10 dark:text-rose-300">
                      <p className="font-semibold">¿Quitar clave?</p>
                      <button type="button" disabled={disabled} onClick={() => void saveGeminiKey(true)} className={secondaryClass}>Sí</button>
                      <button type="button" disabled={disabled} onClick={() => setConfirmRemoval(false)} className={secondaryClass}>No</button>
                    </div>
                  )}
                </form>
              </Card>
            </>
          ) : null}
        </>
      )}
      {canManageBackup ? <BackupRestoreCard /> : null}
      <DesktopPrinterCard />
    </div>
  );
}
