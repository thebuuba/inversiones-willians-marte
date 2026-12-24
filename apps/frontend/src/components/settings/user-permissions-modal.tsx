'use client';

import { useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Loader2, UserCog, X } from 'lucide-react';
import {
  USER_PERMISSION_LABELS,
  resolveUserPermissions,
  type UserPermissions,
} from '@inversiones/shared';
import { updateUser, type UserItem } from '@/lib/api/users';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';

const permissionKeys = Object.keys(USER_PERMISSION_LABELS) as Array<keyof UserPermissions>;

const fieldClass =
  'h-11 w-full rounded-xl border border-transparent bg-surface-subtle px-3.5 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15 disabled:opacity-60';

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
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs" />
        {user ? (
          <UserPermissionsDialogContent
            key={user.id}
            user={user}
            onClose={onClose}
            onSaved={onSaved}
          />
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
  const isAdminTarget = String(user.role ?? '').trim().toUpperCase() === 'ADMIN';
  const [name, setName] = useState(() => user.name ?? '');
  const [commissionRate, setCommissionRate] = useState(() => {
    const numeric = Number(user.commissionRate ?? 0);
    return Number.isFinite(numeric) ? String(numeric) : '0';
  });
  const [permissions, setPermissions] = useState<UserPermissions>(() =>
    resolveUserPermissions(user.role, user.permissions),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const activePermissionCount = isAdminTarget
    ? permissionKeys.length
    : permissionKeys.filter((key) => Boolean(permissions[key])).length;

  function togglePermission(key: keyof UserPermissions) {
    if (isAdminTarget || saving) return;
    setPermissions((prev) => ({ ...prev, [key]: !prev[key] }));
    setError('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('El nombre del usuario es obligatorio.');
      return;
    }

    const rawRate = String(commissionRate).replace(',', '.').trim();
    const numericRate = Number(rawRate);
    if (rawRate === '' || !Number.isFinite(numericRate) || numericRate < 0 || numericRate > 100) {
      setError('La comisión de cobro debe ser un porcentaje entre 0 y 100.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const nextPermissions = isAdminTarget
        ? resolveUserPermissions('ADMIN', null)
        : { ...permissions };
      await updateUser(user.id, {
        name: trimmedName,
        commissionRate: Math.round(numericRate * 100) / 100,
        permissions: nextPermissions,
      });
      toast.success('Usuario actualizado.');
      onSaved();
    } catch {
      setError('No pudimos actualizar el usuario. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-border-soft bg-card p-6 text-text-primary shadow-modal focus:outline-none dark:ring-1 dark:ring-white/5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <UserCog className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <Dialog.Title className="text-lg font-bold tracking-tight text-text-primary">
              Permisos del usuario
            </Dialog.Title>
            <Dialog.Description className="mt-0.5 break-words text-xs text-text-secondary">
              Ajusta el nombre, la comisión de cobro y los permisos de{' '}
              {user.name?.trim() || user.username}.
            </Dialog.Description>
          </div>
        </div>
        <Dialog.Close asChild>
          <button
            type="button"
            aria-label="Cerrar"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:text-text-primary"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </Dialog.Close>
      </div>

      <form className="mt-5 space-y-5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
          <label className="block space-y-1.5">
            <span className="block text-xs font-semibold text-text-secondary">Nombre</span>
            <input
              required
              autoComplete="off"
              disabled={saving}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError('');
              }}
              className={fieldClass}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="block text-xs font-semibold text-text-secondary">
              Comisión de cobro (%)
            </span>
            <span className="relative block">
              <input
                required
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step={0.01}
                disabled={saving}
                value={commissionRate}
                onChange={(event) => {
                  setCommissionRate(event.target.value);
                  setError('');
                }}
                className={cn(fieldClass, 'pr-9 tabular-nums')}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-xs font-semibold text-text-muted"
              >
                %
              </span>
            </span>
          </label>
        </div>

        <fieldset className="rounded-2xl border border-border-soft bg-surface-subtle/50 p-4">
          <legend className="sr-only">Permisos granulares</legend>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-text-primary">Permisos granulares</p>
              <p className="mt-0.5 text-[11px] text-text-muted">
                {isAdminTarget
                  ? 'Los administradores tienen todos los permisos activos y bloqueados.'
                  : 'Activa solo las acciones que este cobrador puede ejecutar.'}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-primary shadow-soft tabular-nums">
              {activePermissionCount}/{permissionKeys.length} activos
            </span>
          </div>
          <ul className="space-y-2">
            {permissionKeys.map((key) => {
              const label = USER_PERMISSION_LABELS[key];
              const checked = isAdminTarget ? true : Boolean(permissions[key]);
              return (
                <li
                  key={key}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border-soft bg-card px-3.5 py-2.5"
                >
                  <span className="text-xs font-semibold text-text-primary">{label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={label}
                    disabled={isAdminTarget || saving}
                    onClick={() => togglePermission(key)}
                    className={cn(
                      'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed',
                      checked
                        ? 'border-primary bg-primary'
                        : 'border-border-strong-ui bg-surface-muted-ui',
                      isAdminTarget && 'opacity-70',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'inline-block size-4 rounded-full bg-card shadow-soft transition-transform',
                        checked ? 'translate-x-6' : 'translate-x-1',
                      )}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger"
          >
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2">
          <Dialog.Close asChild>
            <button
              type="button"
              disabled={saving}
              className="h-10 rounded-full border border-border-strong-ui bg-card px-5 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle disabled:opacity-50"
            >
              Cancelar
            </button>
          </Dialog.Close>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-4" aria-hidden="true" />
            )}
            {saving ? 'Guardando...' : 'Guardar usuario'}
          </button>
        </div>
      </form>
    </Dialog.Content>
  );
}
