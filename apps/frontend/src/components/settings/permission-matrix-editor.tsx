'use client';

import { useMemo, useState } from 'react';
import {
  applyPermissionDependencies,
  countActivePermissions,
  PERMISSION_KEYS,
  PERMISSION_MODULES,
  type GranularPermissions,
  type PermissionDefinition,
  type PermissionKey,
  type PermissionModule,
} from '@inversiones/shared';
import { Check, RotateCcw, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const crudActionLabels: Record<'view' | 'create' | 'edit' | 'delete', string> = {
  view: 'Ver',
  create: 'Crear',
  edit: 'Modificar',
  delete: 'Eliminar',
};

type ModuleQuickMode = 'all' | 'view' | 'none';

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function applyModuleQuickMode(
  current: GranularPermissions,
  module: PermissionModule,
  mode: ModuleQuickMode,
): GranularPermissions {
  let next = current;
  if (mode === 'none') {
    for (const permission of module.permissions) {
      next = applyPermissionDependencies(next, permission.key, false);
    }
    return next;
  }
  if (mode === 'view') {
    for (const permission of module.permissions) {
      next = applyPermissionDependencies(next, permission.key, false);
    }
    for (const permission of module.permissions) {
      if (permission.actionKind === 'view') {
        next = applyPermissionDependencies(next, permission.key, true);
      }
    }
    return next;
  }
  for (const permission of module.permissions) {
    next = applyPermissionDependencies(next, permission.key, true);
  }
  return next;
}

export interface PermissionMatrixEditorProps {
  value: GranularPermissions;
  baseline?: GranularPermissions;
  disabled?: boolean;
  onChange: (next: GranularPermissions) => void;
  onResetToBaseline?: () => void;
  resetLabel?: string;
  className?: string;
}

export function PermissionMatrixEditor({
  value,
  baseline,
  disabled = false,
  onChange,
  onResetToBaseline,
  resetLabel = 'Restaurar plantilla',
  className,
}: PermissionMatrixEditorProps) {
  const [query, setQuery] = useState('');
  const { active, total } = countActivePermissions(value);
  const isCustomized = baseline
    ? PERMISSION_KEYS.some((key) => Boolean(value[key]) !== Boolean(baseline[key]))
    : false;

  const filteredModules = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    return PERMISSION_MODULES.map((module) => {
      if (!normalizedQuery) {
        return { module, permissions: module.permissions };
      }
      const moduleMatches = normalizeSearch(`${module.label} ${module.description}`).includes(
        normalizedQuery,
      );
      const permissions = moduleMatches
        ? module.permissions
        : module.permissions.filter((permission) =>
            normalizeSearch(`${permission.label} ${permission.description}`).includes(
              normalizedQuery,
            ),
          );
      return { module, permissions };
    }).filter((entry) => entry.permissions.length > 0);
  }, [query]);

  function togglePermission(key: PermissionKey, nextValue: boolean) {
    if (disabled) return;
    onChange(applyPermissionDependencies(value, key, nextValue));
  }

  function applyQuickMode(module: PermissionModule, mode: ModuleQuickMode) {
    if (disabled) return;
    onChange(applyModuleQuickMode(value, module, mode));
  }

  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary tabular-nums">
            <Check className="size-3.5" aria-hidden="true" />
            {active} / {total} permisos activos
          </span>
          {isCustomized ? (
            <span className="rounded-full bg-state-warning-bg px-2.5 py-1 text-[11px] font-semibold text-state-warning">
              Personalizado
            </span>
          ) : null}
          {disabled ? (
            <span className="rounded-full bg-surface-muted-ui px-2.5 py-1 text-[11px] font-semibold text-text-secondary">
              Solo lectura
            </span>
          ) : null}
        </div>
        {onResetToBaseline ? (
          <button
            type="button"
            disabled={disabled}
            onClick={onResetToBaseline}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border-soft bg-card px-3 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            {resetLabel}
          </button>
        ) : null}
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-muted"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar permisos o módulos…"
          aria-label="Buscar permisos"
          className="h-10 w-full rounded-full border border-transparent bg-surface-subtle pl-10 pr-10 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15"
        />
        {query ? (
          <button
            type="button"
            aria-label="Limpiar búsqueda"
            onClick={() => setQuery('')}
            className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-text-muted transition hover:bg-border-soft/60 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {filteredModules.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-soft bg-surface-subtle/40 px-4 py-8 text-center">
          <p className="text-sm font-semibold text-text-primary">Sin resultados</p>
          <p className="mt-1 text-xs text-text-muted">
            No hay permisos que coincidan con «{query.trim()}».
          </p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="mt-3 inline-flex h-9 items-center rounded-xl border border-border-soft bg-card px-3 text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
          >
            Limpiar búsqueda
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredModules.map(({ module, permissions }) => {
            const visiblePermissions = permissions;
            const moduleActive = module.permissions.filter((permission) =>
              Boolean(value[permission.key]),
            ).length;
            const crudPermissions = visiblePermissions.filter(
              (
                permission,
              ): permission is PermissionDefinition & {
                actionKind: 'view' | 'create' | 'edit' | 'delete';
              } => permission.actionKind !== 'special',
            );
            const specialPermissions = visiblePermissions.filter(
              (permission) => permission.actionKind === 'special',
            );
            const hasViewPermission = module.permissions.some(
              (permission) => permission.actionKind === 'view',
            );

            return (
              <section
                key={module.id}
                aria-label={module.label}
                className="rounded-2xl border border-border-soft bg-surface-subtle/60 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-[13px] font-bold text-text-primary">{module.label}</h3>
                    <p className="mt-0.5 text-xs text-text-muted">{module.description}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-card px-2.5 py-1 text-[11px] font-semibold text-text-secondary shadow-soft tabular-nums">
                      {moduleActive} / {module.permissions.length}
                    </span>
                    {!disabled && module.permissions.length > 1 ? (
                      <div
                        className="inline-flex items-center gap-0.5 rounded-full bg-card p-0.5 shadow-soft"
                        role="group"
                        aria-label={`Acciones rápidas de ${module.label}`}
                      >
                        <button
                          type="button"
                          onClick={() => applyQuickMode(module, 'all')}
                          disabled={disabled}
                          className="rounded-full px-2 py-1 text-[11px] font-semibold text-text-secondary transition hover:bg-primary-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        >
                          Todo
                        </button>
                        <button
                          type="button"
                          onClick={() => applyQuickMode(module, 'view')}
                          disabled={disabled || !hasViewPermission}
                          className="rounded-full px-2 py-1 text-[11px] font-semibold text-text-secondary transition hover:bg-primary-soft hover:text-primary disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        >
                          Solo ver
                        </button>
                        <button
                          type="button"
                          onClick={() => applyQuickMode(module, 'none')}
                          disabled={disabled}
                          className="rounded-full px-2 py-1 text-[11px] font-semibold text-text-secondary transition hover:bg-state-danger-bg hover:text-state-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        >
                          Ninguno
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>

                {crudPermissions.length > 0 ? (
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {crudPermissions.map((permission) => {
                      const checked = Boolean(value[permission.key]);
                      const actionLabel =
                        crudActionLabels[permission.actionKind as keyof typeof crudActionLabels];
                      return (
                        <button
                          key={permission.key}
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          aria-label={permission.label}
                          disabled={disabled}
                          onClick={() => togglePermission(permission.key, !checked)}
                          className={cn(
                            'flex min-w-0 flex-col rounded-xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed',
                            checked
                              ? 'border-primary/40 bg-primary-soft/80'
                              : 'border-border-soft bg-card hover:border-primary/30 hover:bg-card',
                            disabled && 'opacity-75',
                          )}
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span
                              className={cn(
                                'text-xs font-bold',
                                checked ? 'text-primary' : 'text-text-primary',
                              )}
                            >
                              {actionLabel}
                            </span>
                            <PermissionSwitchTrack checked={checked} disabled={disabled} />
                          </span>
                          <span className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-text-muted">
                            {permission.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {specialPermissions.length > 0 ? (
                  <ul className="mt-3 space-y-2">
                    {specialPermissions.map((permission) => {
                      const checked = Boolean(value[permission.key]);
                      return (
                        <li
                          key={permission.key}
                          className={cn(
                            'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5',
                            checked
                              ? 'border-primary/35 bg-card'
                              : 'border-border-soft bg-card/70',
                          )}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-text-primary">
                              {permission.label}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-text-muted">
                              {permission.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={checked}
                            aria-label={permission.label}
                            disabled={disabled}
                            onClick={() => togglePermission(permission.key, !checked)}
                            className={cn(
                              'flex shrink-0 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed',
                              disabled && 'opacity-70',
                            )}
                          >
                            <PermissionSwitchTrack checked={checked} disabled={disabled} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function PermissionSwitchTrack({ checked, disabled }: { checked: boolean; disabled?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors',
        checked ? 'border-primary bg-action-primary' : 'border-border-strong-ui bg-surface-muted-ui',
        disabled && 'opacity-80',
      )}
    >
      <span
        className={cn(
          'inline-block size-4 rounded-full bg-card shadow-soft transition-transform',
          checked ? 'translate-x-6' : 'translate-x-1',
        )}
      />
    </span>
  );
}
