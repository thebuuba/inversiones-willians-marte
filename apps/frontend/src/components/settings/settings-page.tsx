'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { invalidateAfterSettingsMutation } from '@/lib/cache-invalidation';
import { toast } from '@/lib/toast';
import {
  Building2,
  Check,
  CircleDollarSign,
  FolderKanban,
  KeyRound,
  Landmark,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldX,
  Trash2,
  UsersRound,
  X,
} from 'lucide-react';
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_MODULES,
  USER_ROLE_META,
  USER_ROLES,
  countActivePermissions,
  resolveUserPermissions,
  sanitizeRolePermissionTemplates,
  type EditableUserRole,
  type GranularPermissions,
  type InterestType,
  type PaymentFrequency,
  type UserRole,
} from '@inversiones/shared';
import {
  createUser,
  getRoleTemplates,
  getUsers,
  toggleActiveUser,
  type CreateUserInput,
  type RolePermissionTemplateMap,
  type RoleTemplatesResponse,
  type UserItem,
} from '@/lib/api/users';
import { getPortfolios, type PortfolioItem } from '@/lib/api/portfolios';
import {
  getSettings,
  updateCardPinVault,
  updateSettings,
  type SystemSettings,
} from '@/lib/api/settings';
import {
  createLoanProduct,
  deleteLoanProduct,
  getLoanProducts,
  type LoanProductItem,
} from '@/lib/api/loan-products';
import { usePermissions } from '@/lib/use-permissions';
import { formatDop } from '@/lib/currency';
import { readClientCache, writeClientCache } from '@/lib/client-cache';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { Card } from '@/components/ui/card';
import { ThemeSelector } from './theme-selector';
import { DesktopPrinterCard } from './desktop-printer-card';
import { BackupRestoreCard } from './backup-restore-card';
import { UserPermissionsModal } from './user-permissions-modal';
import { RoleTemplatesPanel } from './role-templates-panel';
import { WhatsAppHolidaysCard } from './whatsapp-holidays-card';

type SettingsTab = 'General' | 'Préstamos' | 'Usuarios y roles';

const tabs = [
  { label: 'General', description: 'Empresa y apariencia', icon: Building2, tone: 'bg-primary-soft text-primary' },
  { label: 'Préstamos', description: 'Mora y productos', icon: Landmark, tone: 'bg-state-success-bg text-state-success' },
  { label: 'Usuarios y roles', description: 'Equipo y carteras', icon: UsersRound, tone: 'bg-violet-500/12 text-violet-700 dark:text-violet-300' },
] as const;

const inputClass =
  'h-10 w-full rounded-xl border border-transparent bg-surface-subtle px-3.5 text-sm font-medium text-text-primary outline-none transition focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15';

const roleToneClass: Record<string, string> = {
  emerald: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  blue: 'bg-blue-500/12 text-blue-700 dark:text-blue-300',
  violet: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
  amber: 'bg-amber-400/15 text-amber-700 dark:text-amber-300',
};

function normalizeUserRole(role?: string | null): UserRole {
  const normalized = typeof role === 'string' ? role.trim().toUpperCase() : '';
  return USER_ROLES.find((candidate) => candidate === normalized) ?? 'COLLECTOR';
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function buildRoleDefaults(): Record<UserRole, GranularPermissions> {
  return {
    ADMIN: { ...DEFAULT_ROLE_PERMISSIONS.ADMIN },
    SECRETARIA: { ...DEFAULT_ROLE_PERMISSIONS.SECRETARIA },
    SECRETARIO: { ...DEFAULT_ROLE_PERMISSIONS.SECRETARIO },
    COLLECTOR: { ...DEFAULT_ROLE_PERMISSIONS.COLLECTOR },
  };
}

function openSettingsDialog(dialog: HTMLDialogElement | null) {
  if (dialog && !dialog.open) dialog.showModal();
}

function SettingsModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <dialog
      ref={openSettingsDialog}
      aria-label={title}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-slate-950/45 p-4 backdrop-blur-xs backdrop:bg-transparent open:flex open:items-center open:justify-center"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-[20px] bg-card text-text-primary shadow-modal">
        <header className="iwm-client-hero-gradient flex shrink-0 items-center justify-between gap-4 p-6 text-white">
          <h2 className="text-lg font-bold">{title}</h2>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>
        <div className="overflow-y-auto p-6">{children}</div>
      </div>
    </dialog>
  );
}

const interestLabels: Record<string, string> = {
  FLAT: 'Fijo (Flat)',
  DECLINING: 'Sobre saldo',
  SIMPLE: 'Simple',
  COMPOUND: 'Compuesto',
  INDEFINITE: 'Indefinido',
};

const frequencyLabels: Record<string, string> = {
  DAILY: 'Diario',
  WEEKLY: 'Semanal',
  BIWEEKLY: 'Quincenal',
  MONTHLY: 'Mensual',
};

async function fetchSettings() {
  const settings = await getSettings();
  writeClientCache('settings', settings, 60_000);
  return settings;
}

async function fetchLoanProducts() {
  const products = await getLoanProducts();
  writeClientCache('loan-products', products, 60_000);
  return products;
}

function cacheSavedSettings(settings: SystemSettings) {
  const products = readClientCache<LoanProductItem[]>('loan-products')?.data;
  invalidateAfterSettingsMutation();
  writeClientCache('settings', settings, 60_000);
  // A policy edit keeps the last product list visible until its next revalidation.
  if (products) writeClientCache('loan-products', products, 0);
}

function GeneralTab({
  canManageSettings,
  canManageBackup,
}: {
  canManageSettings: boolean;
  canManageBackup: boolean;
}) {
  const [cachedSettings] = useState(() => readClientCache<SystemSettings>('settings')?.data);
  const [resolvedSettings, setResolvedSettings] = useState<SystemSettings | null>(
    () => cachedSettings ?? null,
  );
  const edited = useRef(false);
  const [form, setForm] = useState<SystemSettings>(() => ({
    graceDays: cachedSettings?.graceDays ?? 7,
    companyName: cachedSettings?.companyName ?? 'Inversiones Willians Marte',
    companyTaxId: cachedSettings?.companyTaxId ?? '',
    companyEmail: cachedSettings?.companyEmail ?? '',
    companyPhone: cachedSettings?.companyPhone ?? '',
    companyAddress: cachedSettings?.companyAddress ?? '',
  }));
  const [loading, setLoading] = useState(!cachedSettings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    const cached = readClientCache<SystemSettings>('settings');
    if (loadAttempt === 0 && cached && !cached.stale) return;
    let active = true;
    fetchSettings()
      .then((s) => {
        if (!active) return;
        setLoadFailed(false);
        setResolvedSettings(s);
        if (!edited.current) setForm({
          graceDays: s.graceDays ?? 7,
          companyName: s.companyName ?? 'Inversiones Willians Marte',
          companyTaxId: s.companyTaxId ?? '',
          companyEmail: s.companyEmail ?? '',
          companyPhone: s.companyPhone ?? '',
          companyAddress: s.companyAddress ?? '',
        });
      })
      .catch(() => {
        if (!active) return;
        setLoadFailed(!readClientCache('settings'));
        setError('No pudimos cargar la configuración de la empresa.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadAttempt]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!canManageSettings || saving || loading || loadFailed) return;
    setSaving(true);
    setError('');
    try {
      const savedSettings = await updateSettings({
        companyName: form.companyName.trim(),
        companyTaxId: form.companyTaxId?.trim() || null,
        companyEmail: form.companyEmail?.trim() || null,
        companyPhone: form.companyPhone?.trim() || null,
        companyAddress: form.companyAddress?.trim() || null,
      });
      cacheSavedSettings(savedSettings);
      setResolvedSettings(savedSettings);
      toast.success('Datos de la empresa guardados correctamente.');
    } catch {
      setError('No pudimos guardar los cambios.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6" onChangeCapture={() => { edited.current = true; }}>
      <Card className="rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[15px] font-bold text-text-primary">Datos de la empresa</h2>
            <p className="text-xs text-text-muted">
              Esta información aparece en recibos de desembolso, pagos y reportes.
            </p>
          </div>
        </div>

        {error ? (
          <div role="alert" className="mb-4 rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonBone key={i} className="h-10 rounded-xl" />
            ))}
          </div>
        ) : loadFailed ? (
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setLoadFailed(false);
              setError('');
              setLoadAttempt((attempt) => attempt + 1);
            }}
            className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-text-inverse shadow-action hover:bg-primary-hover"
          >Reintentar</button>
        ) : (
          <>
            <section aria-label="Vista previa del membrete" className="mb-6 rounded-2xl border border-primary-border bg-primary-soft/40 p-4 sm:p-5">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-primary">
                <Building2 className="size-4" aria-hidden="true" />
                Vista previa del membrete
                <span className="ml-auto rounded-full bg-card px-2.5 py-1 text-xs text-text-secondary">En vivo</span>
              </div>
              <div className="grid gap-3 border-t border-primary-border pt-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="break-words text-base font-bold text-text-primary">{form.companyName.trim() || 'Nombre de tu empresa'}</p>
                  <p className="mt-1 text-xs text-text-secondary tabular-nums">RNC: {form.companyTaxId?.trim() || 'Sin registrar'}</p>
                </div>
                <div className="min-w-0 space-y-1 text-xs text-text-secondary sm:text-right">
                  <p className="tabular-nums">Teléfono: {form.companyPhone?.trim() || 'Sin registrar'}</p>
                  <p className="break-words">Dirección: {form.companyAddress?.trim() || 'Sin registrar'}</p>
                </div>
              </div>
            </section>
            <form onSubmit={handleSave} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="space-y-1.5 sm:col-span-2">
                <span className="block text-xs font-semibold text-text-secondary">
                  Nombre comercial
                </span>
                <input
                  className={inputClass}
                  disabled={!canManageSettings}
                  required
                  value={form.companyName}
                  onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))}
                />
              </label>
              <label className="space-y-1.5">
                <span className="block text-xs font-semibold text-text-secondary">RNC / ID Fiscal</span>
                <input
                  className={`${inputClass} tabular-nums`}
                  disabled={!canManageSettings}
                  placeholder="Ej. 1-31-12345-6"
                  value={form.companyTaxId ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, companyTaxId: e.target.value }))}
                />
              </label>
              <label className="space-y-1.5">
                <span className="block text-xs font-semibold text-text-secondary">Teléfono</span>
                <input
                  className={`${inputClass} tabular-nums`}
                  disabled={!canManageSettings}
                  placeholder="809-000-0000"
                  value={form.companyPhone ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, companyPhone: e.target.value }))}
                />
              </label>
              <label className="space-y-1.5 sm:col-span-2">
                <span className="block text-xs font-semibold text-text-secondary">
                  Correo electrónico
                </span>
                <input
                  className={inputClass}
                  disabled={!canManageSettings}
                  type="email"
                  placeholder="contacto@empresa.com"
                  value={form.companyEmail ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, companyEmail: e.target.value }))}
                />
              </label>
              <label className="space-y-1.5 sm:col-span-2">
                <span className="block text-xs font-semibold text-text-secondary">Dirección</span>
                <input
                  className={inputClass}
                  disabled={!canManageSettings}
                  placeholder="Calle, sector, ciudad"
                  value={form.companyAddress ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, companyAddress: e.target.value }))}
                />
              </label>

              {canManageSettings && (
                <div className="flex justify-end pt-2 sm:col-span-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-primary text-text-inverse shadow-action px-5 text-xs font-semibold transition hover:bg-primary-hover disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    {saving ? 'Guardando...' : 'Guardar empresa'}
                  </button>
                </div>
              )}
            </form>
          </>
        )}
      </Card>

      {canManageSettings && resolvedSettings ? (
        <WhatsAppHolidaysCard
          settings={resolvedSettings}
          onUpdated={(updated) => setResolvedSettings(updated)}
        />
      ) : null}

      <ThemeSelector />
      {canManageBackup && <BackupRestoreCard />}
      <DesktopPrinterCard />
    </div>
  );
}

function LoansSettingsTab({ canManageSettings }: { canManageSettings: boolean }) {
  const [cachedSettings] = useState(() => readClientCache<SystemSettings>('settings')?.data);
  const edited = useRef(false);
  const [graceDays, setGraceDays] = useState(cachedSettings?.graceDays ?? 7);
  const [savingGrace, setSavingGrace] = useState(false);
  const [earlyPayoffMinInterestDays, setEarlyPayoffMinInterestDays] = useState(cachedSettings?.earlyPayoffMinInterestDays ?? 15);
  const [savingPayoffPolicy, setSavingPayoffPolicy] = useState(false);
  const [payoffPolicyError, setPayoffPolicyError] = useState('');
  const [hasCardPinVaultCode, setHasCardPinVaultCode] = useState(cachedSettings?.hasCardPinVaultCode ?? false);
  const [currentAccessPin, setCurrentAccessPin] = useState('');
  const [newAccessPin, setNewAccessPin] = useState('');
  const [confirmAccessPin, setConfirmAccessPin] = useState('');
  const [savingCardPin, setSavingCardPin] = useState(false);
  const [cardPinError, setCardPinError] = useState('');
  const [products, setProducts] = useState<LoanProductItem[]>(() => readClientCache<LoanProductItem[]>('loan-products')?.data ?? []);
  const [loading, setLoading] = useState(() => !cachedSettings || !readClientCache('loan-products'));
  const [showNew, setShowNew] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deletingProduct, setDeletingProduct] = useState<LoanProductItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [productError, setProductError] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [newProduct, setNewProduct] = useState({
    name: '',
    interestType: 'FLAT' as InterestType,
    interestRate: '10',
    paymentFrequency: 'MONTHLY' as PaymentFrequency,
    minAmount: '',
    maxAmount: '',
    maxTerm: '12',
  });

  async function loadAll() {
    setLoading(!readClientCache('settings') || !readClientCache('loan-products'));
    setLoadFailed(false);
    setProductError('');
    try {
      const [settings, list] = await Promise.all([fetchSettings(), fetchLoanProducts()]);
      if (!edited.current) {
        setGraceDays(settings.graceDays ?? 7);
        setEarlyPayoffMinInterestDays(settings.earlyPayoffMinInterestDays ?? 15);
      }
      setHasCardPinVaultCode(settings.hasCardPinVaultCode ?? false);
      setProducts(list);
    } catch {
      setLoadFailed(!readClientCache('settings') || !readClientCache('loan-products'));
      setProductError('No pudimos cargar los parámetros y productos de préstamo.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const cachedS = readClientCache<SystemSettings>('settings');
    const cachedP = readClientCache<LoanProductItem[]>('loan-products');
    if (cachedS && !cachedS.stale && cachedP && !cachedP.stale) return;
    let active = true;
    Promise.all([fetchSettings(), fetchLoanProducts()])
      .then(([settings, list]) => {
        if (!active) return;
        if (!edited.current) {
          setGraceDays(settings.graceDays ?? 7);
          setEarlyPayoffMinInterestDays(settings.earlyPayoffMinInterestDays ?? 15);
        }
        setHasCardPinVaultCode(settings.hasCardPinVaultCode ?? false);
        setProducts(list);
      })
      .catch(() => {
        if (active) {
          setLoadFailed(!readClientCache('settings') || !readClientCache('loan-products'));
          setProductError('No pudimos cargar los parámetros y productos de préstamo.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function saveGrace(e: FormEvent) {
    e.preventDefault();
    if (!canManageSettings || savingGrace || loading || loadFailed) return;
    setSavingGrace(true);
    setProductError('');
    try {
      const savedSettings = await updateSettings({ graceDays });
      cacheSavedSettings(savedSettings);
      toast.success('Días de gracia actualizados.');
    } catch {
      setProductError('No pudimos actualizar los días de gracia.');
    } finally {
      setSavingGrace(false);
    }
  }

  async function savePayoffPolicy() {
    if (!canManageSettings || savingPayoffPolicy || loading || loadFailed) return;
    setSavingPayoffPolicy(true);
    setPayoffPolicyError('');
    try {
      const days = Math.min(
        60,
        Math.max(0, Math.round(Number(earlyPayoffMinInterestDays) || 0)),
      );
      const savedSettings = await updateSettings({ earlyPayoffMinInterestDays: days });
      cacheSavedSettings(savedSettings);
      setEarlyPayoffMinInterestDays(days);
      toast.success('Política de pronto pago actualizada.');
    } catch {
      setPayoffPolicyError('No pudimos actualizar la política de pronto pago.');
    } finally {
      setSavingPayoffPolicy(false);
    }
  }

  async function saveCardPinVault() {
    if (!canManageSettings || savingCardPin || loading || loadFailed) return;
    setCardPinError('');
    const currentPin = currentAccessPin.replace(/\D/g, '');
    const nextPin = newAccessPin.replace(/\D/g, '');
    const confirmation = confirmAccessPin.replace(/\D/g, '');
    if (hasCardPinVaultCode && (currentPin.length < 4 || currentPin.length > 8)) {
      setCardPinError('Escribe el PIN de acceso actual (4 a 8 dígitos).');
      return;
    }
    if (nextPin.length < 4 || nextPin.length > 8) {
      setCardPinError('El nuevo PIN de acceso debe tener entre 4 y 8 dígitos.');
      return;
    }
    if (nextPin !== confirmation) {
      setCardPinError('Los PIN no coinciden. Verifica la confirmación.');
      return;
    }
    setSavingCardPin(true);
    try {
      const result = await updateCardPinVault({
        currentAccessPin: hasCardPinVaultCode ? currentPin : undefined,
        newAccessPin: nextPin,
      });
      setHasCardPinVaultCode(result.hasCardPinVaultCode ?? true);
      const savedSettings = readClientCache<SystemSettings>('settings')?.data;
      if (savedSettings) cacheSavedSettings({ ...savedSettings, hasCardPinVaultCode: result.hasCardPinVaultCode ?? true });
      else invalidateAfterSettingsMutation();
      setCurrentAccessPin('');
      setNewAccessPin('');
      setConfirmAccessPin('');
      toast.success('PIN de acceso para tarjetas guardado correctamente.');
    } catch {
      setCardPinError(
        'No pudimos guardar el PIN de acceso. Verifica el PIN actual e inténtalo de nuevo.',
      );
    } finally {
      setSavingCardPin(false);
    }
  }

  async function handleCreateProduct(e: FormEvent) {
    e.preventDefault();
    if (!canManageSettings || creating) return;
    setCreating(true);
    setProductError('');
    try {
      await createLoanProduct({
        name: newProduct.name.trim(),
        interestType: newProduct.interestType,
        interestRate: Number(newProduct.interestRate),
        paymentFrequency: newProduct.paymentFrequency,
        minAmount: newProduct.minAmount ? Number(newProduct.minAmount) : undefined,
        maxAmount: newProduct.maxAmount ? Number(newProduct.maxAmount) : undefined,
        maxTerm: newProduct.maxTerm ? Number(newProduct.maxTerm) : undefined,
      });
      setShowNew(false);
      setNewProduct({
        name: '',
        interestType: 'FLAT',
        interestRate: '10',
        paymentFrequency: 'MONTHLY',
        minAmount: '',
        maxAmount: '',
        maxTerm: '12',
      });
      toast.success('Producto de préstamo creado correctamente.');
      await loadAll();
    } catch {
      setProductError('No pudimos crear el producto. Revisa los valores ingresados.');
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProduct(id: string) {
    if (!canManageSettings || deleting) return;
    setDeleting(true);
    setProductError('');
    try {
      await deleteLoanProduct(id);
      setDeletingProduct(null);
      toast.success('Producto de préstamo eliminado.');
      await loadAll();
    } catch {
      setProductError('No se pudo eliminar el producto (puede tener préstamos asociados).');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6" onChangeCapture={() => { edited.current = true; }}>
      {productError ? (
        <div role="alert" className="rounded-xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger">
          {productError}
        </div>
      ) : null}

      <div className="space-y-6">
        <Card className="rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 p-5 sm:p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-state-success-bg text-state-success">
                <ShieldCheck className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-[15px] font-bold text-text-primary">Política de gracia</h2>
                <p className="mt-0.5 text-xs text-text-muted">
                  Días tras el vencimiento antes de marcar cuotas en atraso o aplicar mora.
                </p>
              </div>
            </div>
            {loading ? (
              <SkeletonBone className="h-10 w-full rounded-xl xl:w-64" />
            ) : loadFailed ? (
              <p role="alert" className="mt-4 text-sm text-state-danger">No se pudieron cargar los días de gracia.</p>
            ) : (
              <form onSubmit={saveGrace} className="flex shrink-0 flex-wrap items-end gap-3">
                <label className="block w-32 space-y-1.5">
                  <span className="text-xs font-semibold text-text-secondary">Días permitidos</span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    required
                    disabled={!canManageSettings}
                    value={graceDays}
                    onChange={(e) => setGraceDays(Number(e.target.value))}
                    className={`${inputClass} tabular-nums`}
                  />
                </label>
                {canManageSettings && (
                  <button
                    type="submit"
                    disabled={savingGrace}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary text-text-inverse shadow-action px-4 text-xs font-semibold transition hover:bg-primary-hover disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    {savingGrace ? 'Guardando...' : 'Guardar días de gracia'}
                  </button>
                )}
              </form>
            )}
          </div>
        </Card>

        <Card className="rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 p-5 sm:p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
            <div className="flex max-w-2xl items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <CircleDollarSign className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-[15px] font-bold text-text-primary">Política de pronto pago</h2>
                <p className="mt-0.5 text-xs text-text-muted">
                  Mínimo de días de interés sugerido cuando un cliente salda muy rápido. Si ya superó ese plazo, el sistema recomienda siempre el interés exacto al día.
                </p>
              </div>
            </div>
            {loading ? (
              <SkeletonBone className="h-10 w-full rounded-xl xl:w-64" />
            ) : loadFailed ? (
              <p role="alert" className="text-sm text-state-danger">No se pudo cargar la política de pronto pago.</p>
            ) : (
              <div className="flex shrink-0 flex-col gap-3 xl:items-end">
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { days: 0, label: '0 días · Siempre exacto' },
                    { days: 15, label: '15 días' },
                    { days: 30, label: '30 días' },
                  ].map(({ days, label }) => (
                    <button
                      key={days}
                      type="button"
                      disabled={!canManageSettings}
                      aria-pressed={earlyPayoffMinInterestDays === days}
                      onClick={() => {
                        setEarlyPayoffMinInterestDays(days);
                        setPayoffPolicyError('');
                      }}
                      className={`inline-flex h-9 items-center rounded-full border px-3 text-xs font-semibold transition disabled:opacity-50 ${
                        earlyPayoffMinInterestDays === days
                          ? 'border-primary bg-primary-soft text-primary'
                          : 'border-border-soft bg-surface-subtle text-text-secondary hover:bg-card'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="block w-32 space-y-1.5">
                    <span className="text-xs font-semibold text-text-secondary">Días mínimos</span>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      disabled={!canManageSettings}
                      value={earlyPayoffMinInterestDays}
                      onChange={(e) => {
                        setEarlyPayoffMinInterestDays(Number(e.target.value));
                        setPayoffPolicyError('');
                      }}
                      className={`${inputClass} tabular-nums`}
                    />
                  </label>
                  {canManageSettings && (
                    <button
                      type="button"
                      disabled={savingPayoffPolicy}
                      onClick={() => { void savePayoffPolicy(); }}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary text-text-inverse shadow-action px-4 text-xs font-semibold transition hover:bg-primary-hover disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                      {savingPayoffPolicy ? 'Guardando...' : 'Guardar política'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
          {payoffPolicyError && (
            <p role="alert" className="mt-4 rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger">
              {payoffPolicyError}
            </p>
          )}
        </Card>

        <Card className="rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-state-warning-bg text-state-warning">
              <KeyRound className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[15px] font-bold text-text-primary">
                  PIN de acceso para tarjetas
                </h2>
                {loading ? (
                  <SkeletonBone className="h-5 w-20 rounded-full" />
                ) : loadFailed ? null : (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      hasCardPinVaultCode
                        ? 'bg-state-success-bg text-state-success'
                        : 'bg-state-warning-bg text-state-warning'
                    }`}
                  >
                    {hasCardPinVaultCode ? 'Configurado' : 'Sin configurar'}
                  </span>
                )}
              </div>
              <p className="mt-0.5 max-w-2xl text-xs text-text-muted">
                Código especial del personal para desbloquear y consultar el PIN cifrado de las
                tarjetas de clientes. Cada consulta queda registrada en auditoría.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <SkeletonBone key={index} className="h-16 rounded-xl" />
              ))}
            </div>
          ) : loadFailed ? (
            <p role="alert" className="mt-4 text-xs font-semibold text-state-danger">
              No pudimos cargar el estado del PIN de acceso para tarjetas.
            </p>
          ) : (
            <form
              className="mt-5 flex flex-col gap-4 xl:flex-row xl:items-end"
              onSubmit={(event) => {
                event.preventDefault();
                void saveCardPinVault();
              }}
            >
              <div className="grid flex-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {hasCardPinVaultCode ? (
                  <label className="space-y-1.5">
                    <span className="text-xs font-semibold text-text-secondary">
                      PIN de acceso actual
                    </span>
                    <input
                      aria-label="PIN de acceso actual"
                      autoComplete="off"
                      className={`${inputClass} font-mono tracking-[0.3em] tabular-nums`}
                      disabled={!canManageSettings || savingCardPin}
                      inputMode="numeric"
                      maxLength={8}
                      onChange={(event) => {
                        setCurrentAccessPin(
                          event.target.value.replace(/\D/g, '').slice(0, 8),
                        );
                        setCardPinError('');
                      }}
                      pattern="[0-9]*"
                      placeholder="••••"
                      type="password"
                      value={currentAccessPin}
                    />
                  </label>
                ) : null}
                <label className="space-y-1.5">
                  <span className="text-xs font-semibold text-text-secondary">
                    Nuevo PIN de acceso (4 a 8 dígitos)
                  </span>
                  <input
                    aria-label="Nuevo PIN de acceso"
                    autoComplete="new-password"
                    className={`${inputClass} font-mono tracking-[0.3em] tabular-nums`}
                    disabled={!canManageSettings || savingCardPin}
                    inputMode="numeric"
                    maxLength={8}
                    onChange={(event) => {
                      setNewAccessPin(event.target.value.replace(/\D/g, '').slice(0, 8));
                      setCardPinError('');
                    }}
                    pattern="[0-9]*"
                    placeholder="••••"
                    type="password"
                    value={newAccessPin}
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-xs font-semibold text-text-secondary">Confirmar PIN</span>
                  <input
                    aria-label="Confirmar PIN de acceso"
                    autoComplete="new-password"
                    className={`${inputClass} font-mono tracking-[0.3em] tabular-nums`}
                    disabled={!canManageSettings || savingCardPin}
                    inputMode="numeric"
                    maxLength={8}
                    onChange={(event) => {
                      setConfirmAccessPin(
                        event.target.value.replace(/\D/g, '').slice(0, 8),
                      );
                      setCardPinError('');
                    }}
                    pattern="[0-9]*"
                    placeholder="••••"
                    type="password"
                    value={confirmAccessPin}
                  />
                </label>
              </div>
              {canManageSettings ? (
                <button
                  type="button"
                  disabled={savingCardPin}
                  onClick={() => void saveCardPinVault()}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-4 text-xs font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:opacity-50"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {savingCardPin ? 'Guardando...' : 'Guardar PIN de acceso'}
                </button>
              ) : null}
            </form>
          )}

          {cardPinError ? (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger"
            >
              {cardPinError}
            </p>
          ) : null}
        </Card>

        <Card className="rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-state-success-bg text-state-success">
                <Landmark className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-[15px] font-bold text-text-primary">
                  Catálogo de productos
                </h2>
                <p className="text-xs text-text-muted">
                  Plantillas activas disponibles al crear nuevos préstamos.
                </p>
              </div>
            </div>
            {canManageSettings && (
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary text-text-inverse shadow-action px-3.5 text-xs font-semibold transition hover:bg-primary-hover"
              >
                <Plus className="h-4 w-4" />
                {showNew ? 'Cerrar formulario' : 'Nuevo producto'}
              </button>
            )}
          </div>

          {showNew && canManageSettings && (
            <SettingsModal title="Nuevo producto de préstamo" onClose={() => { if (!creating) setShowNew(false); }}>
              {productError && <p role="alert" className="mb-4 text-sm text-state-danger">{productError}</p>}
              <form
                onSubmit={handleCreateProduct}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2"
              >
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-xs font-semibold text-text-secondary">Nombre</span>
                  <input
                    required
                    minLength={2}
                    placeholder="Ej. Quincenal Estándar 10%"
                    className={inputClass}
                    value={newProduct.name}
                    onChange={(e) => setNewProduct((p) => ({ ...p, name: e.target.value }))}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-text-secondary">Tasa (%)</span>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min={0}
                    className={`${inputClass} tabular-nums`}
                    value={newProduct.interestRate}
                    onChange={(e) => setNewProduct((p) => ({ ...p, interestRate: e.target.value }))}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-text-secondary">Tipo interés</span>
                  <select
                    className={inputClass}
                    value={newProduct.interestType}
                    onChange={(e) =>
                      setNewProduct((p) => ({ ...p, interestType: e.target.value as InterestType }))
                    }
                  >
                    <option value="FLAT">Fijo (Flat)</option>
                    <option value="DECLINING">Sobre saldo</option>
                    <option value="SIMPLE">Simple</option>
                    <option value="COMPOUND">Compuesto</option>
                    <option value="INDEFINITE">Indefinido</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-text-secondary">Frecuencia</span>
                  <select
                    className={inputClass}
                    value={newProduct.paymentFrequency}
                    onChange={(e) =>
                      setNewProduct((p) => ({
                        ...p,
                        paymentFrequency: e.target.value as PaymentFrequency,
                      }))
                    }
                  >
                    <option value="DAILY">Diario</option>
                    <option value="WEEKLY">Semanal</option>
                    <option value="BIWEEKLY">Quincenal</option>
                    <option value="MONTHLY">Mensual</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-text-secondary">Plazo máx.</span>
                  <input
                    type="number"
                    min={1}
                    className={`${inputClass} tabular-nums`}
                    value={newProduct.maxTerm}
                    onChange={(e) => setNewProduct((p) => ({ ...p, maxTerm: e.target.value }))}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-text-secondary">Monto mín. (RD$)</span>
                  <input
                    type="number"
                    min={0}
                    placeholder="Opcional"
                    className={`${inputClass} tabular-nums`}
                    value={newProduct.minAmount}
                    onChange={(e) => setNewProduct((p) => ({ ...p, minAmount: e.target.value }))}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-text-secondary">Monto máx. (RD$)</span>
                  <input
                    type="number"
                    min={0}
                    placeholder="Opcional"
                    className={`${inputClass} tabular-nums`}
                    value={newProduct.maxAmount}
                    onChange={(e) => setNewProduct((p) => ({ ...p, maxAmount: e.target.value }))}
                  />
                </label>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={creating}
                    className="h-10 w-full rounded-full bg-primary text-text-inverse shadow-action text-xs font-semibold transition hover:bg-primary-hover disabled:opacity-50"
                  >
                    {creating ? 'Creando...' : 'Crear producto'}
                  </button>
                </div>
              </form>
            </SettingsModal>
          )}

          <div className="mt-5">
            {loading ? (
              <div aria-label="Cargando productos" className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <SkeletonBone key={i} className="h-48 rounded-xl" />
                ))}
              </div>
            ) : loadFailed ? (
              <button type="button" onClick={() => void loadAll()} className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-text-inverse shadow-action hover:bg-primary-hover">Reintentar</button>
            ) : products.length === 0 ? (
              <p className="py-8 text-center text-xs text-text-muted">
                No hay productos de préstamo configurados todavía.
              </p>
            ) : (
              <div aria-label="Productos de préstamo" className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {products.map((prod) => (
                  <article
                    key={prod.id}
                    className="min-w-0 rounded-2xl border border-border-soft bg-surface-subtle/40 p-4"
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-state-success-bg text-state-success">
                        <Landmark className="size-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="break-words text-sm font-bold text-text-primary">{prod.name}</h3>
                        <p className="mt-1 text-xs text-text-muted">{interestLabels[prod.interestType] ?? prod.interestType}</p>
                      </div>
                      {canManageSettings && (
                        <button
                          type="button"
                          aria-label={`Eliminar ${prod.name}`}
                          onClick={() => { setProductError(''); setDeletingProduct(prod); }}
                          className="flex size-8 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:bg-state-danger-bg hover:text-state-danger"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <span className="mt-4 inline-flex items-baseline gap-1.5 rounded-full bg-state-success-bg px-3 py-1.5 text-state-success">
                      <strong className="text-lg font-bold tabular-nums">{prod.interestRate}%</strong>
                      <span className="text-xs font-semibold">de interés</span>
                    </span>
                    <div className="mt-4 flex flex-wrap gap-2 text-xs text-text-secondary">
                      <span className="rounded-full border border-border-soft bg-card px-3 py-1.5 tabular-nums">
                        Mín / Máx: {prod.minAmount != null ? formatDop(prod.minAmount, { decimals: 0 }) : 'Sin mínimo'} / {prod.maxAmount != null ? formatDop(prod.maxAmount, { decimals: 0 }) : 'Sin tope'}
                      </span>
                      <span className="rounded-full border border-border-soft bg-card px-3 py-1.5">
                        Frecuencia: {frequencyLabels[prod.paymentFrequency] ?? prod.paymentFrequency}
                      </span>
                      <span className="rounded-full border border-border-soft bg-card px-3 py-1.5 tabular-nums">
                        Plazo máx.: {prod.maxTerm != null ? `${prod.maxTerm} cuotas` : 'Sin límite'}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>
      {deletingProduct && canManageSettings && (
        <SettingsModal title="Eliminar producto" onClose={() => { if (!deleting) setDeletingProduct(null); }}>
          <p className="text-sm text-text-secondary">¿Deseas eliminar el producto <strong className="text-text-primary">{deletingProduct.name}</strong>?</p>
          {productError && <p role="alert" className="mt-3 text-sm text-state-danger">{productError}</p>}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button type="button" disabled={deleting} onClick={() => setDeletingProduct(null)}
              className="h-10 rounded-full border border-border-soft bg-surface-subtle px-5 text-sm font-semibold text-text-secondary disabled:opacity-50">Cancelar</button>
            <button type="button" disabled={deleting} onClick={() => void handleDeleteProduct(deletingProduct.id)}
              className="h-10 rounded-full bg-state-danger px-5 text-sm font-semibold text-white shadow-action transition hover:bg-state-danger/90 disabled:opacity-50">
              {deleting ? 'Eliminando...' : 'Eliminar producto'}
            </button>
          </div>
        </SettingsModal>
      )}
    </div>
  );
}

function UsersRolesTab({ canManageUsers }: { canManageUsers: boolean }) {
  const { isAdmin: actorIsAdmin } = usePermissions();
  const [activeSubTab, setActiveSubTab] = useState<'users' | 'templates'>('users');
  const [users, setUsers] = useState<UserItem[]>(() =>
    canManageUsers ? readClientCache<UserItem[]>('settings:users')?.data ?? [] : [],
  );
  const [portfolios, setPortfolios] = useState<PortfolioItem[]>(() =>
    canManageUsers ? readClientCache<PortfolioItem[]>('portfolios:with-loans')?.data ?? [] : [],
  );
  const [templates, setTemplates] = useState<RolePermissionTemplateMap>(() => {
    const cached = readClientCache<RoleTemplatesResponse>('settings:role-templates')?.data;
    return sanitizeRolePermissionTemplates(cached?.templates);
  });
  const [loading, setLoading] = useState(
    () =>
      canManageUsers &&
      (!readClientCache('settings:users') ||
        !readClientCache('portfolios:with-loans') ||
        !readClientCache('settings:role-templates')),
  );
  const [error, setError] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<CreateUserInput>({
    name: '',
    username: '',
    password: '',
    role: 'COLLECTOR',
  });
  const [createCommission, setCreateCommission] = useState('');
  const [createPortfolioIds, setCreatePortfolioIds] = useState<string[]>([]);
  const [createError, setCreateError] = useState('');
  const [confirmToggleUser, setConfirmToggleUser] = useState<UserItem | null>(null);
  const [toggleError, setToggleError] = useState('');
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [permissionsUser, setPermissionsUser] = useState<UserItem | null>(null);

  const roleCounts = useMemo(() => {
    const counts: Record<UserRole | 'ALL', number> = {
      ALL: users.length,
      ADMIN: 0,
      SECRETARIA: 0,
      SECRETARIO: 0,
      COLLECTOR: 0,
    };
    for (const u of users) {
      counts[normalizeUserRole(u.role)] += 1;
    }
    return counts;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const query = normalizeSearchText(search);
    return users.filter((u) => {
      const userRole = normalizeUserRole(u.role);
      if (roleFilter !== 'ALL' && userRole !== roleFilter) return false;
      if (!query) return true;
      return normalizeSearchText(
        `${u.name} ${u.username} ${u.email} ${USER_ROLE_META[userRole].label}`,
      ).includes(query);
    });
  }, [users, roleFilter, search]);

  const previewRole = form.role;
  const previewIsAdmin = previewRole === 'ADMIN';
  const previewTemplate = previewIsAdmin
    ? { ...DEFAULT_ROLE_PERMISSIONS.ADMIN }
    : {
        ...(templates[previewRole as EditableUserRole] ??
          DEFAULT_ROLE_PERMISSIONS[previewRole as EditableUserRole]),
      };
  const previewCount = countActivePermissions(previewTemplate);
  const previewModules = PERMISSION_MODULES.filter((module) =>
    module.permissions.some((permission) => Boolean(previewTemplate[permission.key])),
  ).map((module) => module.label);

  async function load() {
    if (!canManageUsers) return;
    setLoading(
      !readClientCache('settings:users') ||
        !readClientCache('portfolios:with-loans') ||
        !readClientCache('settings:role-templates'),
    );
    setError('');
    try {
      const [u, p, roleTemplates] = await Promise.all([
        getUsers(),
        getPortfolios(),
        getRoleTemplates(),
      ]);
      const nextTemplates = sanitizeRolePermissionTemplates(roleTemplates?.templates);
      writeClientCache('settings:users', u, 60_000);
      writeClientCache('portfolios:with-loans', p, 60_000);
      writeClientCache(
        'settings:role-templates',
        { templates: nextTemplates, defaults: roleTemplates?.defaults ?? buildRoleDefaults() },
        60_000,
      );
      setUsers(u);
      setPortfolios(p);
      setTemplates(nextTemplates);
    } catch {
      setError('No pudimos cargar los usuarios, carteras y plantillas.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!canManageUsers) return;
    const cachedU = readClientCache<UserItem[]>('settings:users');
    const cachedP = readClientCache<PortfolioItem[]>('portfolios:with-loans');
    const cachedT = readClientCache<RoleTemplatesResponse>('settings:role-templates');
    if (cachedU && !cachedU.stale && cachedP && !cachedP.stale && cachedT && !cachedT.stale) {
      return;
    }
    let active = true;
    Promise.all([getUsers(), getPortfolios(), getRoleTemplates()])
      .then(([u, p, roleTemplates]) => {
        if (!active) return;
        const nextTemplates = sanitizeRolePermissionTemplates(roleTemplates?.templates);
        writeClientCache('settings:users', u, 60_000);
        writeClientCache('portfolios:with-loans', p, 60_000);
        writeClientCache(
          'settings:role-templates',
          { templates: nextTemplates, defaults: roleTemplates?.defaults ?? buildRoleDefaults() },
          60_000,
        );
        setUsers(u);
        setPortfolios(p);
        setTemplates(nextTemplates);
      })
      .catch(() => {
        if (active) setError('No pudimos cargar los usuarios, carteras y plantillas.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canManageUsers]);

  function handleSelectSubTab(nextTab: 'users' | 'templates') {
    setActiveSubTab(nextTab);
    if (nextTab === 'templates') {
      setShowCreate(false);
      setCreateError('');
      return;
    }
    if (!canManageUsers) return;
    const cachedTemplates = readClientCache<RoleTemplatesResponse>('settings:role-templates');
    if (cachedTemplates?.data?.templates) {
      setTemplates(sanitizeRolePermissionTemplates(cachedTemplates.data.templates));
    }
    const cachedUsers = readClientCache<UserItem[]>('settings:users');
    if (!cachedUsers || cachedUsers.stale) void load();
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    if (!canManageUsers || creating) return;
    setCreateError('');
    const trimmedName = form.name.trim();
    const trimmedUsername = form.username.trim();
    if (trimmedName.length < 2) {
      setCreateError('El nombre debe tener al menos 2 caracteres.');
      return;
    }
    if (trimmedUsername.length < 3) {
      setCreateError('El usuario debe tener al menos 3 caracteres.');
      return;
    }
    if (form.password.length < 10) {
      setCreateError('La contraseña debe tener al menos 10 caracteres.');
      return;
    }
    if (form.role === 'ADMIN' && !actorIsAdmin) {
      setCreateError('Solo un administrador puede crear administradores.');
      return;
    }
    let commissionRate: number | undefined;
    if (createCommission.trim() !== '') {
      const rawRate = createCommission.replace(',', '.').trim();
      const numericRate = Number(rawRate);
      if (!Number.isFinite(numericRate) || numericRate < 0 || numericRate > 100) {
        setCreateError('La comisión de cobro debe ser un porcentaje entre 0 y 100.');
        return;
      }
      commissionRate = Math.round(numericRate * 100) / 100;
    }
    const payload: CreateUserInput = {
      name: trimmedName,
      username: trimmedUsername,
      password: form.password,
      role: form.role,
      ...(commissionRate !== undefined ? { commissionRate } : {}),
      ...(form.role === 'COLLECTOR' ? { portfolioIds: createPortfolioIds } : {}),
    };
    setCreating(true);
    try {
      await createUser(payload);
      setShowCreate(false);
      setForm({ name: '', username: '', password: '', role: 'COLLECTOR' });
      setCreateCommission('');
      setCreatePortfolioIds([]);
      setCreateError('');
      toast.success('Usuario creado correctamente.');
      await load();
    } catch {
      setCreateError('No pudimos crear el usuario. Verifica que el username sea único.');
    } finally {
      setCreating(false);
    }
  }

  function askToggleActive(u: UserItem) {
    if (!canManageUsers || togglingUserId) return;
    setToggleError('');
    setConfirmToggleUser(u);
  }

  async function handleToggleActiveUser(u: UserItem) {
    if (!canManageUsers || togglingUserId) return;
    setTogglingUserId(u.id);
    setToggleError('');
    setError('');
    try {
      await toggleActiveUser(u.id);
      toast.success(u.active ? `Usuario ${u.name} desactivado.` : `Usuario ${u.name} activado.`);
      setConfirmToggleUser(null);
      await load();
    } catch {
      setToggleError('No pudimos cambiar el estado del usuario. Inténtalo de nuevo.');
    } finally {
      setTogglingUserId(null);
    }
  }

  if (!canManageUsers) {
    return (
      <Card className="rounded-panel border border-border-soft/70 bg-card p-6 text-sm text-text-secondary shadow-card dark:ring-1 dark:ring-white/5">
        No tienes permiso para gestionar usuarios y permisos.
      </Card>
    );
  }

  const filterOptions: { key: UserRole | 'ALL'; label: string }[] = [
    { key: 'ALL', label: 'Todos' },
    ...USER_ROLES.map((roleKey) => ({ key: roleKey, label: USER_ROLE_META[roleKey].label })),
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Secciones de usuarios y roles"
          className="inline-flex items-center gap-0.5 rounded-full bg-surface-subtle p-1"
        >
          {(
            [
              { id: 'users' as const, label: 'Usuarios' },
              { id: 'templates' as const, label: 'Plantillas por rol' },
            ]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeSubTab === tab.id}
              onClick={() => handleSelectSubTab(tab.id)}
              className={`flex h-9 items-center whitespace-nowrap rounded-full px-4 text-xs font-semibold transition ${
                activeSubTab === tab.id
                  ? 'bg-primary text-text-inverse shadow-action'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {activeSubTab === 'users' ? (
          <button
            type="button"
            onClick={() => {
              setCreateError('');
              setShowCreate((value) => !value);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {showCreate ? 'Cerrar' : 'Crear usuario'}
          </button>
        ) : null}
      </div>

      {activeSubTab === 'templates' ? (
        <RoleTemplatesPanel />
      ) : (
        <div className="space-y-5">
          {error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void load()}
                className="rounded-full bg-primary px-4 py-2 text-text-inverse shadow-action hover:bg-primary-hover"
              >
                Reintentar
              </button>
            </div>
          ) : null}

          {showCreate ? (
            <SettingsModal
              title="Crear usuario"
              onClose={() => {
                if (!creating) {
                  setShowCreate(false);
                  setCreateError('');
                }
              }}
            >
              <form onSubmit={handleCreateUser} className="space-y-5" noValidate>
                {createError ? (
                  <p
                    role="alert"
                    className="rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger"
                  >
                    {createError}
                  </p>
                ) : null}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="space-y-1.5 sm:col-span-2">
                    <span className="block text-xs font-semibold text-text-secondary">
                      Nombre completo
                    </span>
                    <input
                      autoComplete="off"
                      placeholder="Nombre completo"
                      className={inputClass}
                      value={form.name}
                      onChange={(e) => {
                        setForm((f) => ({ ...f, name: e.target.value }));
                        setCreateError('');
                      }}
                    />
                  </label>
                  <label className="space-y-1.5">
                    <span className="block text-xs font-semibold text-text-secondary">
                      Usuario (login)
                    </span>
                    <input
                      autoComplete="off"
                      placeholder="usuario.login"
                      className={inputClass}
                      value={form.username}
                      onChange={(e) => {
                        setForm((f) => ({ ...f, username: e.target.value }));
                        setCreateError('');
                      }}
                    />
                  </label>
                  <label className="space-y-1.5">
                    <span className="block text-xs font-semibold text-text-secondary">
                      Contraseña
                    </span>
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder="Mínimo 10 caracteres"
                      className={inputClass}
                      value={form.password}
                      onChange={(e) => {
                        setForm((f) => ({ ...f, password: e.target.value }));
                        setCreateError('');
                      }}
                    />
                  </label>
                  <label className="space-y-1.5">
                    <span className="block text-xs font-semibold text-text-secondary">Rol</span>
                    <select
                      aria-label="Rol del usuario"
                      className={inputClass}
                      value={form.role}
                      onChange={(e) => {
                        const nextRole = e.target.value as UserRole;
                        setForm((f) => ({ ...f, role: nextRole }));
                        if (nextRole !== 'COLLECTOR') setCreatePortfolioIds([]);
                        setCreateError('');
                      }}
                    >
                      {USER_ROLES.map((roleKey) => (
                        <option
                          key={roleKey}
                          value={roleKey}
                          disabled={roleKey === 'ADMIN' && !actorIsAdmin}
                        >
                          {USER_ROLE_META[roleKey].label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1.5">
                    <span className="block text-xs font-semibold text-text-secondary">
                      Comisión de cobro (%){' '}
                      <span className="font-normal text-text-muted">(opcional)</span>
                    </span>
                    <span className="relative block">
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={100}
                        step={0.01}
                        placeholder="0"
                        value={createCommission}
                        onChange={(e) => {
                          setCreateCommission(e.target.value);
                          setCreateError('');
                        }}
                        className={`${inputClass} pr-9 tabular-nums`}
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

                <div className="rounded-2xl border border-border-soft bg-surface-subtle/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          roleToneClass[USER_ROLE_META[previewRole].badgeTone]
                        }`}
                      >
                        {USER_ROLE_META[previewRole].label}
                      </span>
                      <span className="text-xs text-text-muted">
                        {USER_ROLE_META[previewRole].description}
                      </span>
                    </div>
                    <span className="rounded-full bg-card px-2.5 py-1 text-[11px] font-semibold text-text-secondary shadow-soft tabular-nums">
                      {previewCount.active}/{previewCount.total} permisos
                    </span>
                  </div>
                  <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                    Plantilla de permisos del rol
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {previewModules.map((label) => (
                      <span
                        key={label}
                        className="rounded-full border border-border-soft bg-card px-2.5 py-1 text-[11px] font-medium text-text-secondary"
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-text-muted">
                    {previewIsAdmin
                      ? 'El administrador recibe acceso completo a todas las acciones del sistema.'
                      : 'Después de crear el usuario podrás ajustar permisos individuales desde «Editar y permisos».'}
                  </p>
                </div>

                {form.role === 'COLLECTOR' ? (
                  <fieldset className="rounded-2xl border border-border-soft bg-surface-subtle/50 p-4">
                    <legend className="text-xs font-bold text-text-primary">
                      Carteras asignadas (opcional)
                    </legend>
                    <p className="mt-0.5 text-[11px] text-text-muted">
                      Selecciona las carteras que podrá ver este cobrador. Si no marcas ninguna,
                      podrás asignarlas más tarde.
                    </p>
                    {portfolios.length === 0 ? (
                      <p className="mt-3 rounded-xl border border-dashed border-border-soft bg-card px-3.5 py-3 text-center text-xs text-text-muted">
                        No hay carteras disponibles.
                      </p>
                    ) : (
                      <div className="mt-3 grid max-h-48 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                        {portfolios.map((portfolio) => {
                          const checked = createPortfolioIds.includes(portfolio.id);
                          return (
                            <label
                              key={portfolio.id}
                              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border-soft bg-card px-3 py-2 text-xs transition hover:border-primary/30"
                            >
                              <span className="min-w-0 break-words font-medium text-text-primary">
                                {portfolio.name}
                              </span>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setCreatePortfolioIds((previous) =>
                                    checked
                                      ? previous.filter((id) => id !== portfolio.id)
                                      : [...previous, portfolio.id],
                                  )
                                }
                                className="size-4 shrink-0 accent-primary"
                              />
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </fieldset>
                ) : null}

                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => {
                      setShowCreate(false);
                      setCreateError('');
                    }}
                    className="h-10 rounded-full border border-border-soft bg-surface-subtle px-5 text-xs font-semibold text-text-secondary disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary text-text-inverse shadow-action px-5 text-xs font-semibold transition hover:bg-primary-hover disabled:opacity-50"
                  >
                    {creating ? (
                      <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Plus className="size-4" aria-hidden="true" />
                    )}
                    {creating ? 'Creando...' : 'Crear usuario'}
                  </button>
                </div>
              </form>
            </SettingsModal>
          ) : null}

          <Card className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-700 dark:text-violet-300">
                  <UsersRound className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-[15px] font-bold text-text-primary">Equipo y accesos</h2>
                  <p className="text-xs text-text-muted">
                    Administra usuarios, roles, permisos y carteras asignadas.
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-border-soft bg-surface-subtle px-3 py-1 text-xs font-semibold text-text-secondary tabular-nums">
                {users.length} {users.length === 1 ? 'usuario' : 'usuarios'}
              </span>
            </div>

            <div className="mt-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="inline-flex flex-wrap items-center gap-0.5 rounded-full bg-surface-subtle p-1">
                {filterOptions.map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={roleFilter === key}
                    onClick={() => setRoleFilter(key)}
                    className={`flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold transition ${
                      roleFilter === key
                        ? 'bg-card text-text-primary shadow-soft'
                        : 'text-text-muted hover:text-primary'
                    }`}
                  >
                    {label}
                    <span
                      className={`rounded-full px-1.5 text-xs tabular-nums ${
                        roleFilter === key
                          ? 'bg-primary-soft text-primary'
                          : 'bg-page/60 text-text-muted'
                      }`}
                    >
                      {roleCounts[key]}
                    </span>
                  </button>
                ))}
              </div>
              <div className="relative w-full xl:w-72">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-muted"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar por nombre o usuario…"
                  aria-label="Buscar usuarios"
                  className="h-10 w-full rounded-full border border-transparent bg-surface-subtle pl-10 pr-10 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15"
                />
                {search ? (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setSearch('')}
                    className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-text-muted transition hover:bg-border-soft/60 hover:text-text-primary"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="mt-5">
              {loading ? (
                <div aria-label="Cargando equipo" className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <SkeletonBone key={index} className="h-48 rounded-2xl" />
                  ))}
                </div>
              ) : error && users.length === 0 ? null : filteredUsers.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border-soft bg-surface-subtle/40 px-4 py-10 text-center">
                  <UsersRound className="size-6 text-text-muted" aria-hidden="true" />
                  <p className="text-sm font-semibold text-text-primary">
                    {users.length === 0
                      ? 'No hay usuarios registrados.'
                      : 'No hay usuarios que coincidan con los filtros.'}
                  </p>
                  <p className="text-xs text-text-muted">
                    {users.length === 0
                      ? 'Crea el primer usuario para empezar a asignar roles y permisos.'
                      : 'Prueba cambiando el rol o la búsqueda.'}
                  </p>
                  {users.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setRoleFilter('ALL');
                        setSearch('');
                      }}
                      className="mt-2 inline-flex h-9 items-center rounded-xl border border-border-soft bg-card px-3 text-xs font-semibold text-text-primary hover:bg-surface-subtle"
                    >
                      Limpiar filtros
                    </button>
                  ) : null}
                </div>
              ) : (
                <div
                  aria-label="Miembros del equipo"
                  className="grid grid-cols-1 gap-4 md:grid-cols-2"
                >
                  {filteredUsers.map((u) => {
                    const userRole = normalizeUserRole(u.role);
                    const roleMeta = USER_ROLE_META[userRole];
                    const resolvedPermissions = resolveUserPermissions(userRole, u.permissions);
                    const counts = countActivePermissions(resolvedPermissions);
                    const activeCount = u.activePermissionsCount ?? counts.active;
                    const totalCount = u.totalPermissionsCount ?? counts.total;
                    const commissionRate = Number(u.commissionRate ?? 0);
                    const hasAllPortfolios =
                      userRole === 'ADMIN' || Boolean(resolvedPermissions['scope.allPortfolios']);
                    const assignedCount = u.portfolioIds?.length ?? 0;
                    const initials =
                      u.name
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((part) => part.charAt(0))
                        .join('')
                        .toUpperCase() || '?';
                    return (
                      <article
                        key={u.id}
                        className="flex min-w-0 flex-col rounded-2xl border border-border-soft bg-surface-subtle/40 p-4"
                      >
                        <div className="flex items-start gap-3">
                          <span
                            aria-hidden="true"
                            className={`flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ${roleToneClass[roleMeta.badgeTone]}`}
                          >
                            {initials}
                          </span>
                          <div className="min-w-0 flex-1">
                            <h3 className="break-words text-sm font-bold text-text-primary">
                              {u.name}
                            </h3>
                            <p className="mt-0.5 break-all text-xs font-medium text-text-secondary">
                              @{u.username}
                            </p>
                            {u.email ? (
                              <p className="break-all text-[11px] text-text-muted">{u.email}</p>
                            ) : null}
                          </div>
                        </div>
                        <div className="my-4 flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${roleToneClass[roleMeta.badgeTone]}`}
                          >
                            {roleMeta.label}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                              u.active
                                ? 'bg-state-success-bg text-state-success'
                                : 'bg-state-neutral-bg text-state-neutral'
                            }`}
                          >
                            {u.active ? 'Activo' : 'Inactivo'}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-border-soft bg-card px-2.5 py-1 text-xs font-semibold text-text-secondary tabular-nums">
                            <FolderKanban className="size-3" aria-hidden="true" />
                            {hasAllPortfolios
                              ? 'Todas las carteras'
                              : `${assignedCount} ${assignedCount === 1 ? 'cartera' : 'carteras'}`}
                          </span>
                          {commissionRate > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-state-success-bg px-2.5 py-1 text-xs font-semibold text-state-success tabular-nums">
                              <CircleDollarSign className="size-3" aria-hidden="true" />
                              {commissionRate}% comisión
                            </span>
                          ) : null}
                          <span className="rounded-full border border-border-soft bg-card px-2.5 py-1 text-xs font-semibold text-text-secondary tabular-nums">
                            {activeCount}/{totalCount} permisos
                          </span>
                          {u.isCustomized ? (
                            <span className="rounded-full bg-state-warning-bg px-2.5 py-1 text-xs font-semibold text-state-warning">
                              Personalizado
                            </span>
                          ) : null}
                        </div>
                        <footer className="mt-auto flex flex-wrap items-center gap-2 border-t border-border-soft pt-3">
                          <button
                            type="button"
                            aria-label={`Editar y permisos de ${u.name}`}
                            onClick={() => setPermissionsUser(u)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-border-soft bg-card px-3 text-xs font-semibold text-text-primary transition hover:bg-primary-soft"
                          >
                            <KeyRound className="size-3.5" aria-hidden="true" />
                            Editar y permisos
                          </button>
                          <button
                            type="button"
                            aria-label={`${u.active ? 'Desactivar' : 'Activar'} a ${u.name}`}
                            aria-busy={togglingUserId === u.id}
                            disabled={Boolean(togglingUserId)}
                            onClick={() => askToggleActive(u)}
                            className={`ml-auto inline-flex h-8 items-center gap-1.5 rounded-xl border border-border-soft bg-card px-3 text-xs font-semibold transition disabled:opacity-50 ${
                              u.active
                                ? 'text-text-secondary hover:border-state-danger/30 hover:text-state-danger'
                                : 'text-text-secondary hover:text-primary'
                            }`}
                          >
                            {u.active ? (
                              <>
                                <ShieldX className="size-3.5 text-state-danger" aria-hidden="true" />
                                Desactivar
                              </>
                            ) : (
                              <>
                                <ShieldCheck
                                  className="size-3.5 text-primary"
                                  aria-hidden="true"
                                />
                                Activar
                              </>
                            )}
                          </button>
                        </footer>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>

          {confirmToggleUser ? (
            <SettingsModal
              title={confirmToggleUser.active ? 'Desactivar usuario' : 'Activar usuario'}
              onClose={() => {
                if (!togglingUserId) {
                  setConfirmToggleUser(null);
                  setToggleError('');
                }
              }}
            >
              <p className="text-sm text-text-secondary">
                {confirmToggleUser.active ? (
                  <>
                    ¿Deseas desactivar a{' '}
                    <strong className="text-text-primary">{confirmToggleUser.name}</strong>? No
                    podrá iniciar sesión hasta que lo actives nuevamente.
                  </>
                ) : (
                  <>
                    ¿Deseas activar a{' '}
                    <strong className="text-text-primary">{confirmToggleUser.name}</strong>? Podrá
                    iniciar sesión y usar sus permisos asignados.
                  </>
                )}
              </p>
              {toggleError ? (
                <p
                  role="alert"
                  className="mt-3 rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger"
                >
                  {toggleError}
                </p>
              ) : null}
              <div className="mt-6 flex flex-wrap justify-end gap-3">
                <button
                  type="button"
                  disabled={Boolean(togglingUserId)}
                  onClick={() => {
                    setConfirmToggleUser(null);
                    setToggleError('');
                  }}
                  className="h-10 rounded-full border border-border-soft bg-surface-subtle px-5 text-sm font-semibold text-text-secondary disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={Boolean(togglingUserId)}
                  onClick={() => void handleToggleActiveUser(confirmToggleUser)}
                  className={`h-10 rounded-full px-5 text-sm font-semibold text-white shadow-action transition disabled:opacity-50 ${
                    confirmToggleUser.active
                      ? 'bg-state-danger hover:bg-state-danger/90'
                      : 'bg-primary hover:bg-primary-hover'
                  }`}
                >
                  {togglingUserId
                    ? confirmToggleUser.active
                      ? 'Desactivando...'
                      : 'Activando...'
                    : confirmToggleUser.active
                      ? 'Desactivar usuario'
                      : 'Activar usuario'}
                </button>
              </div>
            </SettingsModal>
          ) : null}

          <UserPermissionsModal
            user={permissionsUser}
            onClose={() => setPermissionsUser(null)}
            onSaved={() => {
              setPermissionsUser(null);
              void load();
            }}
          />
        </div>
      )}
    </div>
  );
}

export function SettingsPage() {
  const { roleMeta, can } = usePermissions();
  const canManageSettings = can('settings.manage');
  const canManageUsers = can('users.manage');
  const canManageBackup = can('backup.manage');
  const tabAccess = useMemo<Record<SettingsTab, boolean>>(
    () => ({
      General: canManageSettings || canManageBackup,
      'Préstamos': canManageSettings,
      'Usuarios y roles': canManageUsers,
    }),
    [canManageSettings, canManageBackup, canManageUsers],
  );
  const visibleTabs = useMemo(() => tabs.filter((tab) => tabAccess[tab.label]), [tabAccess]);
  const firstAllowedTab = visibleTabs[0]?.label ?? 'General';
  const [selectedTab, setActiveTab] = useState<SettingsTab>('General');
  const activeTab = tabAccess[selectedTab] ? selectedTab : firstAllowedTab;

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6 xl:px-8">
      <section className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-20 size-64 rounded-full border border-white/10 bg-white/5" />
        <div aria-hidden="true" className="pointer-events-none absolute right-32 top-12 size-32 rounded-full bg-white/5" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight">Configuración</h1>
            <span aria-live="polite" className="rounded-full border border-white/20 bg-white/15 px-3 py-1 text-xs font-semibold">{activeTab}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/15 px-4 py-2 text-xs font-semibold backdrop-blur-xs">
              <ShieldCheck className="size-4" aria-hidden="true" />
              {roleMeta.label}
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-xs font-medium">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-white" />
              Sistema activo
            </span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
        <nav aria-label="Secciones de configuración" className="space-y-1.5 rounded-panel border border-border-soft/70 bg-card p-3 shadow-card lg:sticky lg:top-[84px] dark:ring-1 dark:ring-white/5">
          {visibleTabs.map(({ label, description, icon: Icon, tone }) => {
            const active = activeTab === label;
            const navIndex = tabs.findIndex((tab) => tab.label === label);
            return (
              <button
                key={label}
                id={`settings-nav-${navIndex}`}
                type="button"
                aria-current={active ? 'page' : undefined}
                aria-controls="settings-workspace"
                onClick={() => setActiveTab(label)}
                className={`flex w-full items-center gap-3 rounded-xl p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card ${
                  active
                    ? 'bg-primary text-text-inverse shadow-action'
                    : 'text-text-primary hover:bg-surface-subtle'
                }`}
              >
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${active ? 'bg-white/20 text-white' : tone}`}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-bold">{label}</span>
                  <span className={`mt-0.5 block text-xs ${active ? 'text-text-inverse' : 'text-text-muted'}`}>{description}</span>
                </span>
              </button>
            );
          })}
        </nav>
        <section id="settings-workspace" aria-labelledby={`settings-nav-${tabs.findIndex((tab) => tab.label === activeTab)}`} className="min-w-0">
          {visibleTabs.length === 0 ? (
            <Card className="rounded-panel border border-border-soft/70 bg-card p-6 text-sm text-text-secondary shadow-card dark:ring-1 dark:ring-white/5">
              No tienes acceso a ninguna sección de configuración.
            </Card>
          ) : (
            <>
              {activeTab === 'General' && tabAccess.General && (
                <GeneralTab
                  canManageSettings={canManageSettings}
                  canManageBackup={canManageBackup}
                />
              )}
              {activeTab === 'Préstamos' && tabAccess['Préstamos'] && (
                <LoansSettingsTab canManageSettings={canManageSettings} />
              )}
              {activeTab === 'Usuarios y roles' && tabAccess['Usuarios y roles'] && (
                <UsersRolesTab canManageUsers={canManageUsers} />
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
