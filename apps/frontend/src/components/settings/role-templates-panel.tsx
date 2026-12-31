'use client';

import { useEffect, useState } from 'react';
import {
  DEFAULT_ROLE_PERMISSIONS,
  EDITABLE_USER_ROLES,
  PERMISSION_KEYS,
  USER_ROLE_META,
  countActivePermissions,
  sanitizeRolePermissionTemplates,
  type EditableUserRole,
  type GranularPermissions,
  type UserRole,
} from '@inversiones/shared';
import { Lock, RefreshCw, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import {
  getRoleTemplates,
  updateRoleTemplate,
  type ApplyRoleTemplateMode,
  type RolePermissionTemplateMap,
  type RoleTemplatesResponse,
} from '@/lib/api/users';
import { readClientCache, revalidateClientCacheKey, writeClientCache } from '@/lib/client-cache';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { PermissionMatrixEditor } from './permission-matrix-editor';

const ROLE_TEMPLATES_CACHE_KEY = 'settings:role-templates';

const roleOrder: readonly (EditableUserRole | 'ADMIN')[] = [...EDITABLE_USER_ROLES, 'ADMIN'];

const roleToneClass: Record<string, string> = {
  emerald: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  blue: 'bg-blue-500/12 text-blue-700 dark:text-blue-300',
  violet: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
  amber: 'bg-amber-400/15 text-amber-700 dark:text-amber-300',
};

function buildDefaultMap(): Record<UserRole, GranularPermissions> {
  return {
    ADMIN: { ...DEFAULT_ROLE_PERMISSIONS.ADMIN },
    SECRETARIA: { ...DEFAULT_ROLE_PERMISSIONS.SECRETARIA },
    SECRETARIO: { ...DEFAULT_ROLE_PERMISSIONS.SECRETARIO },
    COLLECTOR: { ...DEFAULT_ROLE_PERMISSIONS.COLLECTOR },
  };
}

function normalizeTemplates(raw: unknown): RolePermissionTemplateMap {
  return sanitizeRolePermissionTemplates(raw);
}

function cloneTemplates(templates: RolePermissionTemplateMap): RolePermissionTemplateMap {
  return {
    SECRETARIA: { ...templates.SECRETARIA },
    SECRETARIO: { ...templates.SECRETARIO },
    COLLECTOR: { ...templates.COLLECTOR },
  };
}

function initialSnapshot() {
  const cached = readClientCache<RoleTemplatesResponse>(ROLE_TEMPLATES_CACHE_KEY)?.data;
  const templates = normalizeTemplates(cached?.templates);
  return {
    cached,
    templates,
    defaults: cached?.defaults ? { ...buildDefaultMap(), ...cached.defaults } : buildDefaultMap(),
  };
}

export function RoleTemplatesPanel() {
  const [snapshot] = useState(initialSnapshot);
  const [activeRole, setActiveRole] = useState<EditableUserRole | 'ADMIN'>('SECRETARIA');
  const [savedTemplates, setSavedTemplates] = useState<RolePermissionTemplateMap>(
    () => cloneTemplates(snapshot.templates),
  );
  const [drafts, setDrafts] = useState<RolePermissionTemplateMap>(() =>
    cloneTemplates(snapshot.templates),
  );
  const [defaults, setDefaults] = useState<Record<UserRole, GranularPermissions>>(
    () => snapshot.defaults,
  );
  const [loading, setLoading] = useState(!snapshot.cached);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [applyMode, setApplyMode] = useState<ApplyRoleTemplateMode>('future_and_unmodified');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const cached = readClientCache<RoleTemplatesResponse>(ROLE_TEMPLATES_CACHE_KEY);
    if (reloadKey === 0 && cached && !cached.stale) return;
    let active = true;
    getRoleTemplates()
      .then((response) => {
        if (!active) return;
        const templates = normalizeTemplates(response?.templates);
        const nextDefaults = response?.defaults
          ? { ...buildDefaultMap(), ...response.defaults }
          : buildDefaultMap();
        const cacheValue: RoleTemplatesResponse = { templates, defaults: nextDefaults };
        writeClientCache(ROLE_TEMPLATES_CACHE_KEY, cacheValue, 60_000);
        setSavedTemplates(cloneTemplates(templates));
        setDrafts(cloneTemplates(templates));
        setDefaults(nextDefaults);
        setError('');
      })
      .catch(() => {
        if (active) setError('No pudimos cargar las plantillas de permisos.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  function retry() {
    setError('');
    setLoading(true);
    setReloadKey((key) => key + 1);
  }

  function updateActiveDraft(next: GranularPermissions) {
    if (activeRole === 'ADMIN') return;
    setDrafts((previous) => ({ ...previous, [activeRole]: next }));
    setActionError('');
  }

  function discardChanges() {
    if (activeRole === 'ADMIN') return;
    setDrafts((previous) => ({
      ...previous,
      [activeRole]: { ...savedTemplates[activeRole] },
    }));
    setActionError('');
  }

  function restoreFactoryDefaults() {
    if (activeRole === 'ADMIN') return;
    setDrafts((previous) => ({
      ...previous,
      [activeRole]: { ...DEFAULT_ROLE_PERMISSIONS[activeRole] },
    }));
    setActionError('');
  }

  async function handleSave() {
    if (activeRole === 'ADMIN' || saving) return;
    const role = activeRole;
    const permissions = { ...drafts[role] };
    setSaving(true);
    setActionError('');
    try {
      const result = await updateRoleTemplate(role, { permissions, applyMode });
      const rawTemplates =
        result?.templates ?? { ...savedTemplates, [role]: result?.permissions ?? permissions };
      const nextTemplates = normalizeTemplates(rawTemplates);
      const nextDefaults = result?.defaults
        ? { ...buildDefaultMap(), ...result.defaults }
        : defaults;
      writeClientCache(
        ROLE_TEMPLATES_CACHE_KEY,
        { templates: nextTemplates, defaults: nextDefaults } satisfies RoleTemplatesResponse,
        60_000,
      );
      setSavedTemplates(cloneTemplates(nextTemplates));
      setDrafts((previous) => ({
        ...previous,
        [role]: { ...nextTemplates[role] },
      }));
      setDefaults(nextDefaults);
      revalidateClientCacheKey('settings:users');
      toast.success(`Plantilla de ${USER_ROLE_META[role].label} guardada.`, {
        description:
          applyMode === 'reset_all_role_users'
            ? 'Se restablecieron los permisos de todos los usuarios de este rol.'
            : 'Se aplicará a nuevos usuarios y a usuarios sin personalizar.',
      });
      setApplyMode('future_and_unmodified');
    } catch {
      setActionError('No pudimos guardar la plantilla de permisos. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-label="Cargando plantillas de permisos">
        <div className="flex flex-wrap gap-2">
          {roleOrder.map((role) => (
            <SkeletonBone key={role} className="h-9 w-28" />
          ))}
        </div>
        <Card className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 sm:p-6">
          <SkeletonBone className="h-6 w-56" />
          <SkeletonBone className="mt-3 h-4 w-2/3" />
          <div className="mt-5 space-y-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <SkeletonBone key={index} className="h-28 w-full rounded-2xl" />
            ))}
          </div>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <Card className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 sm:p-6">
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-2xl border border-state-danger/30 bg-state-danger-bg p-4 text-sm text-state-danger"
        >
          <p className="font-semibold">{error}</p>
          <button
            type="button"
            onClick={retry}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-action-primary px-4 text-xs font-semibold text-action-foreground shadow-action transition hover:bg-action-primary-hover"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Reintentar
          </button>
        </div>
      </Card>
    );
  }

  const isAdminReference = activeRole === 'ADMIN';
  const activeMeta = USER_ROLE_META[activeRole];
  const activeDraft = isAdminReference
    ? { ...(defaults.ADMIN ?? DEFAULT_ROLE_PERMISSIONS.ADMIN) }
    : drafts[activeRole];
  const savedBaseline = isAdminReference ? undefined : savedTemplates[activeRole];
  const activeDraftCount = countActivePermissions(activeDraft);
  const hasUnsavedChanges =
    !isAdminReference &&
    PERMISSION_KEYS.some(
      (key) =>
        Boolean(drafts[activeRole][key]) !== Boolean(savedTemplates[activeRole][key]),
    );

  return (
    <div className="space-y-4">
      <div
        role="radiogroup"
        aria-label="Rol de la plantilla"
        className="flex flex-wrap items-center gap-2"
      >
        {roleOrder.map((role) => {
          const meta = USER_ROLE_META[role];
          const active = activeRole === role;
          return (
            <button
              key={role}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                if (saving) return;
                setActiveRole(role);
                setActionError('');
              }}
              disabled={saving}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-60',
                active
                  ? 'border-primary bg-action-primary text-action-foreground shadow-action'
                  : 'border-border-soft bg-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'size-1.5 rounded-full',
                  active ? 'bg-text-inverse' : roleToneClass[meta.badgeTone]?.split(' ')[0],
                )}
              />
              {meta.label}
              {role === 'ADMIN' ? (
                <Lock className="size-3" aria-hidden="true" />
              ) : null}
            </button>
          );
        })}
      </div>

      <Card className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-full',
                roleToneClass[activeMeta.badgeTone],
              )}
            >
              {isAdminReference ? (
                <ShieldCheck className="size-5" aria-hidden="true" />
              ) : (
                <Lock className="size-5" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[15px] font-bold text-text-primary">
                  Plantilla {activeMeta.label}
                </h2>
                {isAdminReference ? (
                  <span className="rounded-full bg-surface-muted-ui px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
                    Solo lectura
                  </span>
                ) : hasUnsavedChanges ? (
                  <span className="rounded-full bg-state-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-state-warning">
                    Cambios sin guardar
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 max-w-2xl text-xs text-text-muted">{activeMeta.description}</p>
            </div>
          </div>
          <span className="inline-flex items-center rounded-full border border-border-soft bg-surface-subtle px-3 py-1 text-xs font-semibold text-text-secondary tabular-nums">
            {activeDraftCount.active} / {activeDraftCount.total} permisos activos
          </span>
        </div>

        {isAdminReference ? (
          <p className="mt-4 rounded-xl border border-border-soft bg-surface-subtle/60 px-3.5 py-2.5 text-xs text-text-secondary">
            El rol Administrador siempre tiene acceso completo a las 51 acciones del sistema y no se
            puede editar. Su plantilla se muestra como referencia para los demás roles.
          </p>
        ) : null}

        <div className="mt-5">
          <PermissionMatrixEditor
            value={activeDraft}
            baseline={savedBaseline}
            disabled={isAdminReference || saving}
            onChange={updateActiveDraft}
            onResetToBaseline={isAdminReference ? undefined : discardChanges}
            resetLabel="Descartar cambios"
          />
        </div>

        {!isAdminReference ? (
          <div className="mt-5 space-y-4 rounded-2xl border border-border-soft bg-surface-subtle/50 p-4">
            <fieldset disabled={saving}>
              <legend className="text-xs font-bold text-text-primary">Modo de aplicación</legend>
              <p className="mt-0.5 text-[11px] text-text-muted">
                Decide qué usuarios reciben la plantilla al guardarla.
              </p>
              <div className="mt-3 grid gap-2 md:grid-cols-2">
                {(
                  [
                    {
                      value: 'future_and_unmodified' as const,
                      label: 'Aplicar a nuevos usuarios y usuarios sin personalizar',
                      description:
                        'Mantiene los ajustes individuales de quienes ya personalizaron sus permisos.',
                    },
                    {
                      value: 'reset_all_role_users' as const,
                      label: 'Restablecer también a todos los usuarios de este rol',
                      description:
                        'Borra las personalizaciones individuales y aplica la plantilla a todo el rol.',
                    },
                  ]
                ).map((option) => {
                  const checked = applyMode === option.value;
                  return (
                    <label
                      key={option.value}
                      className={cn(
                        'flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition',
                        checked
                          ? 'border-primary/50 bg-primary-soft/70'
                          : 'border-border-soft bg-card hover:border-primary/30',
                        saving && 'cursor-not-allowed opacity-60',
                      )}
                    >
                      <input
                        type="radio"
                        name="role-template-apply-mode"
                        value={option.value}
                        checked={checked}
                        onChange={() => setApplyMode(option.value)}
                        className="mt-0.5 size-4 shrink-0 accent-action-primary"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-text-primary">
                          {option.label}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-text-muted">
                          {option.description}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {actionError ? (
              <p
                role="alert"
                className="rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger"
              >
                {actionError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-4">
              <button
                type="button"
                disabled={saving}
                onClick={restoreFactoryDefaults}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-soft bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Restaurar de fábrica
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-action-primary px-5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {saving ? (
                  <RefreshCw className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="size-3.5" aria-hidden="true" />
                )}
                {saving ? 'Guardando...' : 'Guardar plantilla'}
              </button>
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
