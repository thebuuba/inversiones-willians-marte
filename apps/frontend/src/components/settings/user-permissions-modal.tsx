'use client';

import { useEffect, useRef, useState, type ComponentType, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertTriangle,
  Briefcase,
  Check,
  FolderKanban,
  Info,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserCog,
  UsersRound,
  X,
} from 'lucide-react';
import {
  applyPermissionDependencies,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_KEYS,
  resolveUserPermissions,
  sanitizeRolePermissionTemplates,
  USER_ROLE_META,
  USER_ROLES,
  type GranularPermissions,
  type UserRole,
} from '@inversiones/shared';
import {
  getUserPortfolioAssignments,
  getRoleTemplates,
  updateUser,
  updateUserPortfolioAssignments,
  type RolePermissionTemplateMap,
  type RoleTemplatesResponse,
  type UpdateUserInput,
  type UserItem,
} from '@/lib/api/users';
import { getPortfolios, type PortfolioItem } from '@/lib/api/portfolios';
import { readClientCache, writeClientCache } from '@/lib/client-cache';
import { usePermissions } from '@/lib/use-permissions';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { actionMotionClass } from '@/components/ui/visual-system';
import {
  PermissionMatrixEditor,
  PermissionSwitchTrack,
} from './permission-matrix-editor';

const ROLE_TEMPLATES_CACHE_KEY = 'settings:role-templates';
const PORTFOLIOS_CACHE_KEY = 'portfolios:lite';

const fieldClass =
  'h-11 w-full rounded-2xl border border-transparent bg-surface-subtle px-4 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60';

const roleVisuals: Record<
  UserRole,
  {
    icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
    tone: string;
    badge: string;
  }
> = {
  ADMIN: {
    icon: ShieldCheck,
    tone: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  },
  SECRETARIA: {
    icon: Briefcase,
    tone: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
    badge: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  },
  SECRETARIO: {
    icon: UserCheck,
    tone: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
    badge: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  },
  COLLECTOR: {
    icon: UsersRound,
    tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
    badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
};

function normalizeRole(role?: string | null): UserRole {
  const normalized = typeof role === 'string' ? role.trim().toUpperCase() : '';
  return USER_ROLES.find((candidate) => candidate === normalized) ?? 'COLLECTOR';
}

function toGranular(permissions: Record<string, boolean | undefined>): GranularPermissions {
  return Object.fromEntries(
    PERMISSION_KEYS.map((key) => [key, Boolean(permissions[key])]),
  ) as GranularPermissions;
}

function initialTemplates(): RolePermissionTemplateMap {
  const cached = readClientCache<RoleTemplatesResponse>(ROLE_TEMPLATES_CACHE_KEY)?.data;
  return sanitizeRolePermissionTemplates(cached?.templates);
}

interface UserPermissionsModalProps {
  user: UserItem | null;
  onClose: () => void;
  onSaved: () => void;
}

export function UserPermissionsModal({ user, onClose, onSaved }: UserPermissionsModalProps) {
  return (
    <Dialog.Root
      open={Boolean(user)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        {user ? (
          <>
            <Dialog.Overlay className="fixed inset-0 z-[60] bg-slate-950/45 backdrop-blur-xs" />
            <UserPermissionsDialogContent
              key={user.id}
              user={user}
              onClose={onClose}
              onSaved={onSaved}
            />
          </>
        ) : null}
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function UserPermissionsDialogContent({
  user,
  onSaved,
}: {
  user: UserItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { isAdmin: actorIsAdmin } = usePermissions();
  const originalRole = normalizeRole(user.role);
  const roleLocked = !actorIsAdmin && originalRole === 'ADMIN';

  const [name, setName] = useState(() => user.name ?? '');
  const [role, setRole] = useState<UserRole>(originalRole);
  const [commissionRate, setCommissionRate] = useState(() => {
    const numeric = Number(user.commissionRate ?? 0);
    return Number.isFinite(numeric) ? String(numeric) : '0';
  });
  const [password, setPassword] = useState('');
  const [initialPermissions] = useState<GranularPermissions>(() =>
    toGranular(resolveUserPermissions(user.role, user.permissions)),
  );
  const [permissions, setPermissions] = useState<GranularPermissions>(() => ({
    ...initialPermissions,
  }));
  const [permissionsTouched, setPermissionsTouched] = useState(false);
  const [templateNotice, setTemplateNotice] = useState('');

  const [templates, setTemplates] = useState<RolePermissionTemplateMap>(initialTemplates);
  const [templatesLoading, setTemplatesLoading] = useState(
    () => !readClientCache<RoleTemplatesResponse>(ROLE_TEMPLATES_CACHE_KEY),
  );
  const [templatesError, setTemplatesError] = useState('');
  const [templatesReloadKey, setTemplatesReloadKey] = useState(0);

  const [portfolios, setPortfolios] = useState<PortfolioItem[]>(
    () => readClientCache<PortfolioItem[]>(PORTFOLIOS_CACHE_KEY)?.data ?? [],
  );
  const [portfoliosLoading, setPortfoliosLoading] = useState(
    () => !readClientCache<PortfolioItem[]>(PORTFOLIOS_CACHE_KEY),
  );
  const [portfoliosError, setPortfoliosError] = useState('');
  const [portfoliosReloadKey, setPortfoliosReloadKey] = useState(0);

  const [selectedPortfolioIds, setSelectedPortfolioIds] = useState<string[]>([]);
  const [initialPortfolioIds, setInitialPortfolioIds] = useState<string[]>([]);
  const [assignmentsLoading, setAssignmentsLoading] = useState(originalRole !== 'ADMIN');
  const [assignmentsError, setAssignmentsError] = useState('');
  const [assignmentsReloadKey, setAssignmentsReloadKey] = useState(0);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const roleRef = useRef<UserRole>(role);
  const permissionsTouchedRef = useRef(permissionsTouched);
  useEffect(() => {
    roleRef.current = role;
    permissionsTouchedRef.current = permissionsTouched;
  }, [role, permissionsTouched]);

  const isAdminTarget = role === 'ADMIN';
  const roleChanged = role !== originalRole;
  const scopeAll = Boolean(permissions['scope.allPortfolios']);
  const templatesBlocked = !isAdminTarget && (templatesLoading || Boolean(templatesError));
  const portfolioDataBlocked =
    !isAdminTarget &&
    !scopeAll &&
    (portfoliosLoading ||
      assignmentsLoading ||
      Boolean(portfoliosError) ||
      Boolean(assignmentsError));
  const saveDisabled = saving || roleLocked || templatesBlocked || portfolioDataBlocked;
  const matrixDisabled = saving || roleLocked || isAdminTarget || templatesLoading || Boolean(templatesError);

  useEffect(() => {
    const cached = readClientCache<RoleTemplatesResponse>(ROLE_TEMPLATES_CACHE_KEY);
    if (templatesReloadKey === 0 && cached && !cached.stale) return;
    let active = true;
    getRoleTemplates()
      .then((response) => {
        if (!active) return;
        writeClientCache(ROLE_TEMPLATES_CACHE_KEY, response, 60_000);
        const sanitized = sanitizeRolePermissionTemplates(response?.templates);
        setTemplates(sanitized);
        if (
          roleRef.current !== originalRole &&
          roleRef.current !== 'ADMIN' &&
          !permissionsTouchedRef.current
        ) {
          setPermissions({ ...(sanitized[roleRef.current] ?? DEFAULT_ROLE_PERMISSIONS[roleRef.current]) });
        }
        setTemplatesError('');
      })
      .catch(() => {
        if (active) setTemplatesError('No pudimos cargar las plantillas de permisos por rol.');
      })
      .finally(() => {
        if (active) setTemplatesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [templatesReloadKey, originalRole]);

  useEffect(() => {
    const cached = readClientCache<PortfolioItem[]>(PORTFOLIOS_CACHE_KEY);
    if (portfoliosReloadKey === 0 && cached && !cached.stale) return;
    let active = true;
    getPortfolios({ lite: true })
      .then((list) => {
        if (!active) return;
        writeClientCache(PORTFOLIOS_CACHE_KEY, list, 60_000);
        setPortfolios(list);
        setPortfoliosError('');
      })
      .catch(() => {
        if (active) setPortfoliosError('No pudimos cargar las carteras disponibles.');
      })
      .finally(() => {
        if (active) setPortfoliosLoading(false);
      });
    return () => {
      active = false;
    };
  }, [portfoliosReloadKey]);

  useEffect(() => {
    if (originalRole === 'ADMIN') return;
    let active = true;
    getUserPortfolioAssignments(user.id)
      .then((ids) => {
        if (!active) return;
        setSelectedPortfolioIds(ids);
        setInitialPortfolioIds(ids);
        setAssignmentsError('');
      })
      .catch(() => {
        if (active) setAssignmentsError('No pudimos cargar las carteras asignadas al usuario.');
      })
      .finally(() => {
        if (active) setAssignmentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.id, originalRole, assignmentsReloadKey]);

  function retryTemplates() {
    setTemplatesError('');
    setTemplatesLoading(true);
    setTemplatesReloadKey((key) => key + 1);
  }

  function retryPortfolios() {
    if (portfoliosError) {
      setPortfoliosError('');
      setPortfoliosLoading(true);
      setPortfoliosReloadKey((key) => key + 1);
    }
    if (assignmentsError) {
      setAssignmentsError('');
      setAssignmentsLoading(true);
      setAssignmentsReloadKey((key) => key + 1);
    }
  }

  function handleRoleChange(nextRole: UserRole) {
    if (saving || roleLocked) return;
    if (nextRole === 'ADMIN' && !actorIsAdmin) return;
    setRole(nextRole);
    setError('');
    setTemplateNotice('');
    if (nextRole === originalRole) {
      setPermissions({ ...initialPermissions });
      setPermissionsTouched(false);
      return;
    }
    if (nextRole === 'ADMIN') {
      setPermissions({ ...DEFAULT_ROLE_PERMISSIONS.ADMIN });
      setPermissionsTouched(false);
      return;
    }
    const template = templates[nextRole] ?? DEFAULT_ROLE_PERMISSIONS[nextRole];
    setPermissions({ ...template });
    setPermissionsTouched(false);
    setTemplateNotice(
      `Se cargó la plantilla del rol ${USER_ROLE_META[nextRole].label}. Ajusta los permisos solo si este usuario necesita excepciones.`,
    );
  }

  function handlePermissionsChange(next: GranularPermissions) {
    setPermissions(next);
    setPermissionsTouched(true);
    setError('');
  }

  function resetPermissionsToTemplate() {
    if (isAdminTarget || matrixDisabled) return;
    const baseline = templates[role] ?? DEFAULT_ROLE_PERMISSIONS[role];
    setPermissions({ ...baseline });
    setPermissionsTouched(true);
    setError('');
  }

  function handleAllPortfoliosToggle(nextValue: boolean) {
    if (saving || roleLocked) return;
    setPermissions((previous) =>
      applyPermissionDependencies(previous, 'scope.allPortfolios', nextValue),
    );
    setPermissionsTouched(true);
    setError('');
  }

  function togglePortfolio(portfolioId: string) {
    if (saving || roleLocked) return;
    setSelectedPortfolioIds((previous) =>
      previous.includes(portfolioId)
        ? previous.filter((id) => id !== portfolioId)
        : [...previous, portfolioId],
    );
    setError('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || roleLocked) return;
    setError('');

    if (!isAdminTarget && templatesBlocked) {
      setError(
        templatesError
          ? 'Recarga las plantillas de permisos antes de guardar.'
          : 'Espera a que terminen de cargar las plantillas de permisos.',
      );
      return;
    }

    if (!isAdminTarget && portfolioDataBlocked) {
      setError(
        portfoliosError || assignmentsError
          ? 'Recarga las carteras disponibles antes de guardar.'
          : 'Espera a que terminen de cargar las carteras.',
      );
      return;
    }

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError('El nombre del usuario es obligatorio y debe tener al menos 2 caracteres.');
      return;
    }

    const rawRate = String(commissionRate).replace(',', '.').trim();
    const numericRate = Number(rawRate);
    if (rawRate === '' || !Number.isFinite(numericRate) || numericRate < 0 || numericRate > 100) {
      setError('La comisión de cobro debe ser un porcentaje entre 0 y 100.');
      return;
    }

    const trimmedPassword = password.trim();
    if (trimmedPassword.length > 0 && trimmedPassword.length < 10) {
      setError('La nueva contraseña debe tener al menos 10 caracteres.');
      return;
    }

    const payload: UpdateUserInput = {
      name: trimmedName,
      role,
      commissionRate: Math.round(numericRate * 100) / 100,
    };
    if (trimmedPassword.length > 0) {
      payload.password = password;
    }
    if (!isAdminTarget) {
      if (roleChanged) {
        if (permissionsTouched) payload.permissions = { ...permissions };
        else payload.resetPermissionsToRole = true;
      } else if (permissionsTouched) {
        payload.permissions = { ...permissions };
      }
    }

    const portfolioSelectionChanged =
      !isAdminTarget &&
      (selectedPortfolioIds.length !== initialPortfolioIds.length ||
        selectedPortfolioIds.some((id) => !initialPortfolioIds.includes(id)));

    setSaving(true);
    let userUpdated = false;
    try {
      await updateUser(user.id, payload);
      userUpdated = true;
      if (!isAdminTarget && portfolioSelectionChanged) {
        const savedIds = await updateUserPortfolioAssignments(user.id, selectedPortfolioIds);
        setInitialPortfolioIds(savedIds);
        setSelectedPortfolioIds(savedIds);
      }
      toast.success('Usuario actualizado correctamente.');
      onSaved();
    } catch {
      setError(
        userUpdated
          ? 'Los datos del usuario se guardaron, pero no pudimos actualizar sus carteras asignadas. Inténtalo de nuevo.'
          : 'No pudimos actualizar el usuario. Inténtalo de nuevo.',
      );
    } finally {
      setSaving(false);
    }
  }

  const activeRoleMeta = USER_ROLE_META[role];
  const activeRoleVisual = roleVisuals[role];
  const showNoPortfoliosWarning =
    !isAdminTarget &&
    !scopeAll &&
    !portfoliosLoading &&
    !assignmentsLoading &&
    !portfoliosError &&
    !assignmentsError &&
    selectedPortfolioIds.length === 0;

  return (
    <Dialog.Content className="fixed left-1/2 top-1/2 z-[61] flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-panel border border-border-soft/70 bg-card text-text-primary shadow-modal focus:outline-none dark:ring-1 dark:ring-white/5">
      <header className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-4 border-b border-border-soft bg-card px-6 py-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <UserCog className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Dialog.Title className="text-lg font-bold tracking-tight text-text-primary">
                Usuario y permisos
              </Dialog.Title>
              <span
                className={cn(
                  'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                  activeRoleVisual.badge,
                )}
              >
                {activeRoleMeta.label}
              </span>
            </div>
            <Dialog.Description className="mt-0.5 truncate text-xs text-text-muted">
              {user.name?.trim() || user.username}
              <span className="whitespace-nowrap font-medium text-text-secondary">
                {' '}
                · @{user.username}
              </span>
            </Dialog.Description>
          </div>
        </div>
        <Dialog.Close asChild>
          <button
            type="button"
            aria-label="Cerrar"
            disabled={saving}
            className={cn(
              'flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary hover:bg-border-soft/70 hover:text-text-primary',
              actionMotionClass,
            )}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </Dialog.Close>
      </header>

      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={handleSubmit}
      >
        <div className="modal-scroll min-h-0 flex-1 space-y-5 overflow-y-auto bg-page/70 px-6 py-5">
          {roleLocked ? (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-state-warning/30 bg-state-warning-bg px-4 py-3 text-xs font-semibold text-state-warning"
            >
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              Solo un administrador puede modificar la cuenta de otro administrador.
            </p>
          ) : null}

          <section
            aria-label="Perfil y rol"
            className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <div className="mb-4">
              <h3 className="text-sm font-bold text-text-primary">Perfil y rol</h3>
              <p className="mt-0.5 text-xs text-text-muted">
                Nombre visible, rol asignado, comisión de cobro y acceso.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5 sm:col-span-2">
                <span className="block text-xs font-semibold text-text-secondary">Nombre</span>
                <input
                  autoComplete="off"
                  disabled={saving || roleLocked}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setError('');
                  }}
                  className={fieldClass}
                />
              </label>

              <div className="space-y-2 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-text-secondary">Rol</span>
                  <span className="text-[11px] text-text-muted">
                    {actorIsAdmin
                      ? 'Define la plantilla base de permisos del usuario.'
                      : 'Solo un administrador puede asignar el rol Administrador.'}
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label="Rol"
                  className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                >
                  {USER_ROLES.map((option) => {
                    const meta = USER_ROLE_META[option];
                    const visual = roleVisuals[option];
                    const RoleIcon = visual.icon;
                    const selected = role === option;
                    const optionDisabled =
                      saving || roleLocked || (option === 'ADMIN' && !actorIsAdmin);
                    return (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={optionDisabled}
                        onClick={() => handleRoleChange(option)}
                        className={cn(
                          'flex items-center gap-2.5 rounded-2xl border p-3 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50',
                          selected
                            ? 'border-primary bg-primary-soft/60 ring-2 ring-primary/20'
                            : 'border-border-soft bg-surface-subtle/50 hover:border-primary/30 hover:bg-card',
                        )}
                      >
                        <span
                          className={cn(
                            'flex size-9 shrink-0 items-center justify-center rounded-full',
                            visual.tone,
                          )}
                        >
                          <RoleIcon className="size-4" aria-hidden={true} />
                        </span>
                        <span className="min-w-0">
                          <span
                            className={cn(
                              'block truncate text-xs font-bold',
                              selected ? 'text-primary' : 'text-text-primary',
                            )}
                          >
                            {meta.label}
                          </span>
                          {option === 'ADMIN' ? (
                            <span className="block text-[10px] font-medium text-text-muted">
                              Acceso total
                            </span>
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-text-secondary">
                  Comisión de cobro (%)
                </span>
                <span className="relative block">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={100}
                    step={0.01}
                    disabled={saving || roleLocked}
                    value={commissionRate}
                    onChange={(event) => {
                      setCommissionRate(event.target.value);
                      setError('');
                    }}
                    className={cn(fieldClass, 'pr-9 tabular-nums')}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-xs font-semibold text-text-muted"
                  >
                    %
                  </span>
                </span>
              </label>

              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-text-secondary">
                  Nueva contraseña
                </span>
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={10}
                  disabled={saving || roleLocked}
                  placeholder="Opcional · mínimo 10 caracteres"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError('');
                  }}
                  className={fieldClass}
                />
              </label>
            </div>
          </section>

          {templateNotice ? (
            <p
              role="status"
              className="flex items-start gap-2 rounded-2xl border border-state-info/30 bg-state-info-bg px-4 py-3 text-xs font-semibold text-state-info"
            >
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {templateNotice}
            </p>
          ) : null}

          {!isAdminTarget ? (
            <section
              aria-label="Alcance de carteras"
              className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                    <FolderKanban className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-text-primary">Alcance de carteras</h3>
                    <p className="mt-0.5 text-xs text-text-muted">
                      Controla qué clientes y préstamos puede ver este usuario.
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    'inline-flex items-center rounded-full px-3 py-1 text-xs font-bold',
                    scopeAll
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
                  )}
                >
                  {scopeAll ? 'Acceso total' : 'Restringido'}
                </span>
              </div>

              <div className="mt-4 flex items-center justify-between gap-4 rounded-2xl border border-border-soft bg-surface-subtle/60 px-4 py-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-text-primary">
                    Ver todos los clientes y carteras
                  </p>
                  <p className="mt-0.5 text-xs leading-snug text-text-muted">
                    Actívalo para que vea todos los clientes y préstamos, incluyendo los que no
                    tienen cartera asignada.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={scopeAll}
                  aria-label="Ver todos los clientes y carteras"
                  disabled={saving || roleLocked}
                  onClick={() => handleAllPortfoliosToggle(!scopeAll)}
                  className="flex shrink-0 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <PermissionSwitchTrack checked={scopeAll} disabled={saving || roleLocked} />
                </button>
              </div>

              {showNoPortfoliosWarning ? (
                <div
                  role="alert"
                  className="mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-200/80 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200"
                >
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <p className="leading-relaxed">
                    Sin carteras asignadas: este usuario solo verá los clientes que él cree o los
                    que le asignes en su Ruta de Visitas. Activa «Ver todos los clientes y carteras»
                    o marca al menos una cartera.
                  </p>
                </div>
              ) : null}

              {!scopeAll ? (
                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-text-secondary">Carteras asignadas</p>
                    <span className="text-[11px] font-semibold text-text-muted tabular-nums">
                      {selectedPortfolioIds.length} seleccionada
                      {selectedPortfolioIds.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  {portfoliosLoading || assignmentsLoading ? (
                    <div aria-label="Cargando carteras" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {Array.from({ length: 4 }).map((_, index) => (
                        <SkeletonBone key={index} className="h-12 w-full rounded-2xl" />
                      ))}
                    </div>
                  ) : portfoliosError || assignmentsError ? (
                    <div
                      role="alert"
                      className="flex flex-col items-start gap-2 rounded-2xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
                    >
                      <span>{portfoliosError || assignmentsError}</span>
                      <button
                        type="button"
                        onClick={retryPortfolios}
                        className={cn(
                          'inline-flex h-9 items-center gap-1.5 rounded-full bg-action-primary px-4 text-xs font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover',
                          actionMotionClass,
                        )}
                      >
                        <RefreshCw className="size-3.5" aria-hidden="true" />
                        Reintentar
                      </button>
                    </div>
                  ) : portfolios.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-border-soft bg-surface-subtle/50 px-4 py-5 text-center text-xs text-text-muted">
                      No hay carteras disponibles para asignar.
                    </p>
                  ) : (
                    <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                      {portfolios.map((portfolio) => {
                        const checked = selectedPortfolioIds.includes(portfolio.id);
                        return (
                          <label
                            key={portfolio.id}
                            className={cn(
                              'flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs transition-all duration-150',
                              checked
                                ? 'border-primary/40 bg-primary-soft/60 text-primary shadow-sm'
                                : 'border-border-soft bg-surface-subtle/40 text-text-primary hover:border-primary/30 hover:bg-card',
                              (saving || roleLocked) && 'cursor-not-allowed opacity-60',
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={saving || roleLocked}
                              onChange={() => togglePortfolio(portfolio.id)}
                              className="sr-only"
                            />
                            <span className="min-w-0 truncate font-semibold">{portfolio.name}</span>
                            <span
                              aria-hidden="true"
                              className={cn(
                                'flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors',
                                checked
                                  ? 'border-transparent bg-action-primary text-white'
                                  : 'border-border-strong-ui bg-card text-transparent',
                              )}
                            >
                              <Check className="size-3.5" />
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-3 rounded-2xl border border-primary/20 bg-primary-soft/50 px-4 py-3 text-xs text-text-secondary">
                  Este usuario puede ver y operar todos los clientes, préstamos y carteras del
                  sistema.
                </p>
              )}
            </section>
          ) : null}

          <section
            aria-label="Permisos por módulo"
            className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <KeyRound className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-text-primary">Permisos por módulo</h3>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {isAdminTarget
                      ? 'Los administradores tienen todos los permisos activos y no se pueden modificar.'
                      : `La plantilla del rol ${USER_ROLE_META[role as Exclude<UserRole, 'ADMIN'>].label} es la base; ajusta solo las excepciones de este usuario.`}
                  </p>
                </div>
              </div>
              {isAdminTarget ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-state-warning-bg px-3 py-1 text-xs font-semibold text-state-warning">
                  <Lock className="size-3.5" aria-hidden="true" />
                  Inmutable · acceso total
                </span>
              ) : null}
            </div>

            {!isAdminTarget && templatesLoading ? (
              <div aria-label="Cargando matriz de permisos" className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <SkeletonBone className="h-8 w-48 rounded-full" />
                  <SkeletonBone className="h-9 w-36 rounded-full" />
                </div>
                <SkeletonBone className="h-11 w-full rounded-full" />
                {Array.from({ length: 3 }).map((_, index) => (
                  <SkeletonBone key={index} className="h-28 w-full rounded-2xl" />
                ))}
              </div>
            ) : !isAdminTarget && templatesError ? (
              <div
                role="alert"
                className="flex flex-col items-start gap-3 rounded-2xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
              >
                <span>{templatesError}</span>
                <button
                  type="button"
                  onClick={retryTemplates}
                  className={cn(
                    'inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-5 text-xs font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover',
                    actionMotionClass,
                  )}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  Reintentar
                </button>
              </div>
            ) : (
              <PermissionMatrixEditor
                value={permissions}
                baseline={isAdminTarget ? undefined : templates[role as Exclude<UserRole, 'ADMIN'>]}
                disabled={matrixDisabled}
                onChange={handlePermissionsChange}
                onResetToBaseline={isAdminTarget ? undefined : resetPermissionsToTemplate}
                resetLabel="Restaurar plantilla"
              />
            )}
          </section>
        </div>

        <footer className="sticky bottom-0 z-10 flex shrink-0 flex-col gap-3 border-t border-border-soft bg-card px-6 py-4">
          {error ? (
            <p
              role="alert"
              className="rounded-2xl border border-state-danger/30 bg-state-danger-bg px-4 py-2.5 text-xs font-semibold text-state-danger"
            >
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-text-muted">
              Los cambios se aplican al guardar el usuario.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <Dialog.Close asChild>
                <button
                  type="button"
                  disabled={saving}
                  className={cn(
                    'inline-flex h-11 items-center justify-center rounded-full border border-border-soft bg-card px-5 text-sm font-semibold text-text-secondary hover:bg-surface-subtle hover:text-text-primary',
                    actionMotionClass,
                  )}
                >
                  Cancelar
                </button>
              </Dialog.Close>
              <button
                type="submit"
                disabled={saveDisabled}
                className={cn(
                  'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-action-primary px-6 text-sm font-bold text-action-foreground shadow-action hover:bg-action-primary-hover',
                  actionMotionClass,
                )}
              >
                {saving ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="size-4" aria-hidden="true" />
                )}
                {saving ? 'Guardando...' : 'Guardar usuario'}
              </button>
            </div>
          </div>
        </footer>
      </form>
    </Dialog.Content>
  );
}
