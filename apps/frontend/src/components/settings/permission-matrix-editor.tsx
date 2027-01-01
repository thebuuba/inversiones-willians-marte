'use client';

import { useMemo, useState, type ComponentType } from 'react';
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
import {
  BarChart3,
  Briefcase,
  CalendarCheck,
  Check,
  Compass,
  CreditCard,
  FileText,
  History,
  Inbox,
  Landmark,
  LayoutDashboard,
  ReceiptText,
  RotateCcw,
  Search,
  Settings,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { actionMotionClass } from '@/components/ui/visual-system';
import { cn } from '@/lib/utils';

const crudActionLabels: Record<'view' | 'create' | 'edit' | 'delete', string> = {
  view: 'Ver',
  create: 'Crear',
  edit: 'Modificar',
  delete: 'Eliminar',
};

type ModuleQuickMode = 'all' | 'view' | 'none';
type PermissionFilterMode = 'all' | 'active' | 'inactive';

interface ModuleVisual {
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  tone: string;
}

const defaultModuleVisual: ModuleVisual = {
  icon: Settings,
  tone: 'bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-300',
};

const moduleVisuals: Record<string, ModuleVisual> = {
  scope: {
    icon: Compass,
    tone: 'bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300',
  },
  dashboard: {
    icon: LayoutDashboard,
    tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  clients: {
    icon: Users,
    tone: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  },
  loans: {
    icon: Landmark,
    tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  payments: {
    icon: CreditCard,
    tone: 'bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300',
  },
  collections: {
    icon: CalendarCheck,
    tone: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  },
  requests: {
    icon: Inbox,
    tone: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  },
  payroll: {
    icon: ReceiptText,
    tone: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  },
  cash: {
    icon: Wallet,
    tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  portfolios: {
    icon: Briefcase,
    tone: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  },
  investors: {
    icon: TrendingUp,
    tone: 'bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300',
  },
  documents: {
    icon: FileText,
    tone: 'bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-300',
  },
  reports: {
    icon: BarChart3,
    tone: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  },
  audit: {
    icon: History,
    tone: 'bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-300',
  },
  administration: {
    icon: Settings,
    tone: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  },
};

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
  const [filterMode, setFilterMode] = useState<PermissionFilterMode>('all');
  const { active, total } = countActivePermissions(value);
  const isCustomized = baseline
    ? PERMISSION_KEYS.some((key) => Boolean(value[key]) !== Boolean(baseline[key]))
    : false;

  const filteredModules = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    return PERMISSION_MODULES.map((module) => {
      const moduleMatches =
        !normalizedQuery ||
        normalizeSearch(`${module.label} ${module.description}`).includes(normalizedQuery);
      const searchFiltered = moduleMatches
        ? module.permissions
        : module.permissions.filter((permission) =>
            normalizeSearch(`${permission.label} ${permission.description}`).includes(
              normalizedQuery,
            ),
          );
      const permissions = searchFiltered.filter((permission) => {
        if (filterMode === 'active') return Boolean(value[permission.key]);
        if (filterMode === 'inactive') return !Boolean(value[permission.key]);
        return true;
      });
      return { module, permissions };
    }).filter((entry) => entry.permissions.length > 0);
  }, [query, filterMode, value]);

  function togglePermission(key: PermissionKey, nextValue: boolean) {
    if (disabled) return;
    onChange(applyPermissionDependencies(value, key, nextValue));
  }

  function applyQuickMode(module: PermissionModule, mode: ModuleQuickMode) {
    if (disabled) return;
    onChange(applyModuleQuickMode(value, module, mode));
  }

  const filterOptions: ReadonlyArray<{ value: PermissionFilterMode; label: string }> = [
    { value: 'all', label: 'Todos' },
    { value: 'active', label: 'Activos' },
    { value: 'inactive', label: 'Inactivos' },
  ];

  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-bold text-primary tabular-nums">
            <Check className="size-3.5" aria-hidden="true" />
            {active} / {total} activos
          </span>
          <div
            role="group"
            aria-label="Filtrar permisos"
            className="inline-flex items-center gap-1 rounded-full border border-border-soft bg-surface-subtle p-1"
          >
            {filterOptions.map((option) => {
              const selected = filterMode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFilterMode(option.value)}
                  className={cn(
                    'h-7 rounded-full px-3 text-xs font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                    selected
                      ? 'bg-card text-text-primary shadow-soft'
                      : 'text-text-secondary hover:text-text-primary',
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          {isCustomized ? (
            <span className="inline-flex h-7 items-center rounded-full bg-state-warning-bg px-2.5 text-[11px] font-semibold text-state-warning">
              Personalizado
            </span>
          ) : null}
          {disabled ? (
            <span className="inline-flex h-7 items-center rounded-full bg-surface-subtle px-2.5 text-[11px] font-semibold text-text-secondary">
              Solo lectura
            </span>
          ) : null}
        </div>
        {onResetToBaseline ? (
          <button
            type="button"
            disabled={disabled}
            onClick={onResetToBaseline}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 text-xs font-semibold text-text-secondary hover:bg-surface-subtle hover:text-text-primary',
              actionMotionClass,
            )}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            {resetLabel}
          </button>
        ) : null}
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-text-muted"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar permisos o módulos…"
          aria-label="Buscar permisos"
          className="h-11 w-full rounded-full border border-border-soft bg-card pl-11 pr-11 text-sm font-medium text-text-primary shadow-soft outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:ring-2 focus:ring-primary/15"
        />
        {query ? (
          <button
            type="button"
            aria-label="Limpiar búsqueda"
            onClick={() => setQuery('')}
            className="absolute right-2.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-text-muted transition hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {filteredModules.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-soft bg-surface-subtle/50 px-4 py-8 text-center">
          <p className="text-sm font-semibold text-text-primary">Sin resultados</p>
          <p className="mt-1 text-xs text-text-muted">
            {query.trim()
              ? `No hay permisos que coincidan con «${query.trim()}»`
              : 'No hay permisos para el filtro seleccionado.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFilterMode('all');
            }}
            className={cn(
              'mt-3 inline-flex h-9 items-center rounded-full border border-border-soft bg-card px-4 text-xs font-semibold text-text-primary hover:bg-surface-subtle',
              actionMotionClass,
            )}
          >
            Limpiar filtros
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredModules.map(({ module, permissions }) => {
            const visual = moduleVisuals[module.id] ?? defaultModuleVisual;
            const ModuleIcon = visual.icon;
            const moduleActive = module.permissions.filter((permission) =>
              Boolean(value[permission.key]),
            ).length;
            const crudPermissions = permissions.filter(
              (
                permission,
              ): permission is PermissionDefinition & {
                actionKind: 'view' | 'create' | 'edit' | 'delete';
              } => permission.actionKind !== 'special',
            );
            const specialPermissions = permissions.filter(
              (permission) => permission.actionKind === 'special',
            );
            const hasViewPermission = module.permissions.some(
              (permission) => permission.actionKind === 'view',
            );
            const isAllActive = moduleActive === module.permissions.length;
            const isNoneActive = moduleActive === 0;
            const isViewOnlyActive =
              hasViewPermission &&
              module.permissions.every((permission) =>
                permission.actionKind === 'view'
                  ? Boolean(value[permission.key])
                  : !Boolean(value[permission.key]),
              );

            return (
              <section
                key={module.id}
                aria-label={module.label}
                className="rounded-2xl border border-border-soft/70 bg-card p-4 shadow-soft dark:ring-1 dark:ring-white/5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={cn(
                        'flex size-9 shrink-0 items-center justify-center rounded-full',
                        visual.tone,
                      )}
                    >
                      <ModuleIcon className="size-4" aria-hidden={true} />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-bold text-text-primary">{module.label}</h3>
                      <p className="mt-0.5 text-xs text-text-muted">{module.description}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums',
                        moduleActive > 0
                          ? 'bg-primary-soft text-primary'
                          : 'bg-surface-subtle text-text-muted',
                      )}
                    >
                      {moduleActive} / {module.permissions.length}
                    </span>
                    {!disabled && module.permissions.length > 1 ? (
                      <div
                        className="inline-flex items-center gap-0.5 rounded-full border border-border-soft bg-surface-subtle p-0.5"
                        role="group"
                        aria-label={`Acciones rápidas de ${module.label}`}
                      >
                        <button
                          type="button"
                          onClick={() => applyQuickMode(module, 'all')}
                          disabled={disabled}
                          aria-pressed={isAllActive}
                          className={cn(
                            'rounded-full px-2.5 py-1 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                            isAllActive
                              ? 'bg-action-primary text-action-foreground shadow-sm'
                              : 'text-text-secondary hover:bg-card hover:text-primary',
                          )}
                        >
                          Todo
                        </button>
                        <button
                          type="button"
                          onClick={() => applyQuickMode(module, 'view')}
                          disabled={disabled || !hasViewPermission}
                          aria-pressed={isViewOnlyActive}
                          className={cn(
                            'rounded-full px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                            isViewOnlyActive
                              ? 'bg-primary-soft text-primary'
                              : 'text-text-secondary hover:bg-card hover:text-primary',
                          )}
                        >
                          Solo ver
                        </button>
                        <button
                          type="button"
                          onClick={() => applyQuickMode(module, 'none')}
                          disabled={disabled}
                          aria-pressed={isNoneActive}
                          className={cn(
                            'rounded-full px-2.5 py-1 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                            isNoneActive
                              ? 'bg-state-danger-bg text-state-danger'
                              : 'text-text-secondary hover:bg-state-danger-bg hover:text-state-danger',
                          )}
                        >
                          Ninguno
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>

                {crudPermissions.length > 0 ? (
                  <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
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
                            'flex min-w-0 flex-col rounded-2xl border p-3 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed',
                            checked
                              ? 'border-primary/35 bg-primary-soft/65 shadow-sm'
                              : 'border-border-soft bg-surface-subtle/40 hover:border-primary/30 hover:bg-card',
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
                            'flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 transition-colors',
                            checked
                              ? 'border-primary/35 bg-primary-soft/45'
                              : 'border-border-soft bg-surface-subtle/40',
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

export function PermissionSwitchTrack({
  checked,
  disabled,
}: {
  checked: boolean;
  disabled?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150',
        checked
          ? 'border-transparent bg-action-primary shadow-sm'
          : 'border-border-strong-ui bg-surface-subtle',
        disabled && 'opacity-80',
      )}
    >
      <span
        className={cn(
          'inline-block size-4 rounded-full bg-white shadow-sm transition-transform duration-150',
          checked ? 'translate-x-6' : 'translate-x-1',
        )}
      />
    </span>
  );
}
