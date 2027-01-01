'use client';

import { useEffect, useState, type ComponentType } from 'react';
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
import {
  Briefcase,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  UserCheck,
  UsersRound,
} from 'lucide-react';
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
import { actionMotionClass } from '@/components/ui/visual-system';
import { PermissionMatrixEditor } from './permission-matrix-editor';

const ROLE_TEMPLATES_CACHE_KEY = 'settings:role-templates';

const roleOrder: readonly (EditableUserRole | 'ADMIN')[] = [...EDITABLE_USER_ROLES, 'ADMIN'];

const roleVisuals: Record<
  UserRole,
  {
    icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
    tone: string;
  }
> = {
  ADMIN: {
    icon: ShieldCheck,
    tone: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  },
  SECRETARIA: {
    icon: Briefcase,
    tone: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  },
  SECRETARIO: {
    icon: UserCheck,
    tone: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  },
  COLLECTOR: {
    icon: UsersRound,
    tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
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
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {roleOrder.map((role) => (
            <SkeletonBone key={role} className="h-14 w-full rounded-full" />
          ))}
        </div>
        <Card className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 sm:p-6">
          <SkeletonBone className="h-6 w-56 rounded-full" />
          <SkeletonBone className="mt-3 h-4 w-2/3 rounded-full" />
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
            className={cn(
              'inline-flex h-11 items-center gap-2 rounded-full bg-action-primary px-6 text-sm font-bold text-action-foreground shadow-action hover:bg-action-primary-hover',
              actionMotionClass,
            )}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Reintentar
          </button>
        </div>
      </Card>
    );
  }

  const isAdminReference = activeRole === 'ADMIN';
  const activeMeta = USER_ROLE_META[activeRole];
  const activeVisual = roleVisuals[activeRole];
  const ActiveRoleIcon = activeVisual.icon;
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
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
      >
        {roleOrder.map((role) => {
          const meta = USER_ROLE_META[role];
          const visual = roleVisuals[role];
          const RoleIcon = visual.icon;
          const active = activeRole === role;
          const roleCount = countActivePermissions(
            role === 'ADMIN' ? (defaults.ADMIN ?? DEFAULT_ROLE_PERMISSIONS.ADMIN) : drafts[role],
          );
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
                'flex items-center gap-3 rounded-full border p-2 pr-4 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-60',
                active
                  ? 'border-primary bg-primary-soft/65 shadow-card ring-2 ring-primary/20'
                  : 'border-border-soft/70 bg-card shadow-soft hover:border-primary/30 hover:bg-surface-subtle/60',
              )}
            >
              <span
                className={cn(
                  'flex size-10 shrink-0 items-center justify-center rounded-full',
                  visual.tone,
                )}
              >
                <RoleIcon className="size-4" aria-hidden={true} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      'truncate text-xs font-bold',
                      active ? 'text-primary' : 'text-text-primary',
                    )}
                  >
                    {meta.label}
                  </span>
                  {role === 'ADMIN' ? (
                    <Lock className="size-3 shrink-0 text-text-muted" aria-hidden="true" />
                  ) : null}
                </span>
                <span className="block text-[11px] font-medium text-text-muted tabular-nums">
                  {roleCount.active} / {roleCount.total} permisos
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <Card className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-soft pb-4">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={cn(
                'flex size-11 shrink-0 items-center justify-center rounded-full',
                activeVisual.tone,
              )}
            >
              <ActiveRoleIcon className="size-5" aria-hidden={true} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-text-primary">
                  Plantilla {activeMeta.label}
                </h2>
                {isAdminReference ? (
                  <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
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
          <span className="inline-flex h-8 items-center rounded-full bg-primary-soft px-3.5 text-xs font-bold text-primary tabular-nums">
            {activeDraftCount.active} / {activeDraftCount.total} permisos activos
          </span>
        </div>

        {isAdminReference ? (
          <p className="mt-4 rounded-2xl border border-border-soft bg-surface-subtle/60 px-4 py-3 text-xs text-text-secondary">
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
          <div className="mt-5 space-y-4 rounded-2xl border border-border-soft bg-surface-subtle/50 p-4 sm:p-5">
            <fieldset disabled={saving}>
              <legend className="text-sm font-bold text-text-primary">Modo de aplicación</legend>
              <p className="mt-0.5 text-xs text-text-muted">
                Decide qué usuarios reciben la plantilla al guardarla.
              </p>
              <div className="mt-3 grid gap-2.5 md:grid-cols-2">
                {(
                  [
                    {
                      value: 'future_and_unmodified' as const,
                      label: 'Solo nuevos y sin personalizar',
                      description:
                        'Mantiene los ajustes individuales de quienes ya personalizaron sus permisos.',
                    },
                    {
                      value: 'reset_all_role_users' as const,
                      label: 'Aplicar a todos los usuarios de este rol',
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
                        'flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition-all duration-150',
                        checked
                          ? 'border-primary/50 bg-primary-soft/65 ring-2 ring-primary/15'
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
                        <span
                          className={cn(
                            'block text-xs font-bold',
                            checked ? 'text-primary' : 'text-text-primary',
                          )}
                        >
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
                className="rounded-2xl border border-state-danger/30 bg-state-danger-bg px-4 py-2.5 text-xs font-semibold text-state-danger"
              >
                {actionError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-4">
              <button
                type="button"
                disabled={saving}
                onClick={restoreFactoryDefaults}
                className={cn(
                  'inline-flex h-11 items-center gap-2 rounded-full border border-border-soft bg-card px-5 text-sm font-semibold text-text-secondary hover:bg-surface-subtle hover:text-text-primary',
                  actionMotionClass,
                )}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Restaurar de fábrica
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className={cn(
                  'inline-flex h-11 items-center gap-2 rounded-full bg-action-primary px-6 text-sm font-bold text-action-foreground shadow-action hover:bg-action-primary-hover',
                  actionMotionClass,
                )}
              >
                {saving ? (
                  <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="size-4" aria-hidden="true" />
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
