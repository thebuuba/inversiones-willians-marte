'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { invalidateAfterSettingsMutation } from '@/lib/cache-invalidation';
import { toast } from '@/lib/toast';
import {
  Building2,
  Check,
  CircleDollarSign,
  FolderKanban,
  History,
  KeyRound,
  Landmark,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShieldX,
  Trash2,
  UsersRound,
  X,
} from 'lucide-react';
import {
  USER_PERMISSION_LABELS,
  resolveUserPermissions,
  type InterestType,
  type PaymentFrequency,
} from '@inversiones/shared';
import {
  createUser,
  getUserPortfolioAssignments,
  getUsers,
  toggleActiveUser,
  updateUserPortfolioAssignments,
  type CreateUserInput,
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
import { getAudit, type AuditEntry } from '@/lib/api/dashboard';
import { toDashboardAuditRow } from '@/components/dashboard/dashboard-audit';
import { useAuth } from '@/lib/auth-context';
import { formatDop } from '@/lib/currency';
import { formatRelativeDate } from '@/lib/date-format';
import { readClientCache, writeClientCache } from '@/lib/client-cache';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { Card } from '@/components/ui/card';
import { ThemeSelector } from './theme-selector';
import { DesktopPrinterCard } from './desktop-printer-card';
import { BackupRestoreCard } from './backup-restore-card';
import { UserPermissionsModal } from './user-permissions-modal';
import { WhatsAppHolidaysCard } from './whatsapp-holidays-card';

type SettingsTab = 'General' | 'Préstamos' | 'Usuarios y roles' | 'Auditoría';

const tabs = [
  { label: 'General', description: 'Empresa y apariencia', icon: Building2, tone: 'bg-primary-soft text-primary' },
  { label: 'Préstamos', description: 'Mora y productos', icon: Landmark, tone: 'bg-state-success-bg text-state-success' },
  { label: 'Usuarios y roles', description: 'Equipo y carteras', icon: UsersRound, tone: 'bg-violet-500/12 text-violet-700 dark:text-violet-300' },
  { label: 'Auditoría', description: 'Registro de actividad', icon: ShieldCheck, tone: 'bg-state-warning-bg text-state-warning' },
] as const;

const inputClass =
  'h-10 w-full rounded-xl border border-transparent bg-surface-subtle px-3.5 text-sm font-medium text-text-primary outline-none transition focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15';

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

function GeneralTab({ isAdmin }: { isAdmin: boolean }) {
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
    if (!isAdmin || saving || loading || loadFailed) return;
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
                  disabled={!isAdmin}
                  required
                  value={form.companyName}
                  onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))}
                />
              </label>
              <label className="space-y-1.5">
                <span className="block text-xs font-semibold text-text-secondary">RNC / ID Fiscal</span>
                <input
                  className={`${inputClass} tabular-nums`}
                  disabled={!isAdmin}
                  placeholder="Ej. 1-31-12345-6"
                  value={form.companyTaxId ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, companyTaxId: e.target.value }))}
                />
              </label>
              <label className="space-y-1.5">
                <span className="block text-xs font-semibold text-text-secondary">Teléfono</span>
                <input
                  className={`${inputClass} tabular-nums`}
                  disabled={!isAdmin}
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
                  disabled={!isAdmin}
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
                  disabled={!isAdmin}
                  placeholder="Calle, sector, ciudad"
                  value={form.companyAddress ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, companyAddress: e.target.value }))}
                />
              </label>

              {isAdmin && (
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

      {isAdmin && resolvedSettings ? (
        <WhatsAppHolidaysCard
          settings={resolvedSettings}
          onUpdated={(updated) => setResolvedSettings(updated)}
        />
      ) : null}

      <ThemeSelector />
      {isAdmin && <BackupRestoreCard />}
      <DesktopPrinterCard />
    </div>
  );
}

function LoansSettingsTab({ isAdmin }: { isAdmin: boolean }) {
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
    if (!isAdmin || savingGrace || loading || loadFailed) return;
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
    if (!isAdmin || savingPayoffPolicy || loading || loadFailed) return;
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
    if (!isAdmin || savingCardPin || loading || loadFailed) return;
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
    if (!isAdmin || creating) return;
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
    if (!isAdmin || deleting) return;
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
                    disabled={!isAdmin}
                    value={graceDays}
                    onChange={(e) => setGraceDays(Number(e.target.value))}
                    className={`${inputClass} tabular-nums`}
                  />
                </label>
                {isAdmin && (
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
                      disabled={!isAdmin}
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
                      disabled={!isAdmin}
                      value={earlyPayoffMinInterestDays}
                      onChange={(e) => {
                        setEarlyPayoffMinInterestDays(Number(e.target.value));
                        setPayoffPolicyError('');
                      }}
                      className={`${inputClass} tabular-nums`}
                    />
                  </label>
                  {isAdmin && (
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
                      disabled={!isAdmin || savingCardPin}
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
                    disabled={!isAdmin || savingCardPin}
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
                    disabled={!isAdmin || savingCardPin}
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
              {isAdmin ? (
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
            {isAdmin && (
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

          {showNew && isAdmin && (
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
                      {isAdmin && (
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
      {deletingProduct && isAdmin && (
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

function UsersRolesTab({ isAdmin }: { isAdmin: boolean }) {
  const [users, setUsers] = useState<UserItem[]>(() => isAdmin ? readClientCache<UserItem[]>('settings:users')?.data ?? [] : []);
  const [portfolios, setPortfolios] = useState<PortfolioItem[]>(() => isAdmin ? readClientCache<PortfolioItem[]>('portfolios:with-loans')?.data ?? [] : []);
  const [loading, setLoading] = useState(() => isAdmin && (!readClientCache('settings:users') || !readClientCache('portfolios:with-loans')));
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<CreateUserInput>({
    name: '',
    username: '',
    password: '',
    role: 'COLLECTOR',
  });
  const [assigningUser, setAssigningUser] = useState<UserItem | null>(null);
  const [selectedPortfolios, setSelectedPortfolios] = useState<string[]>([]);
  const [savingAssignments, setSavingAssignments] = useState(false);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [assignmentsError, setAssignmentsError] = useState('');
  const assignmentsVersion = useRef(0);
  useEffect(() => () => { assignmentsVersion.current += 1; }, []);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [permissionsUser, setPermissionsUser] = useState<UserItem | null>(null);

  async function load() {
    if (!isAdmin) return;
    setLoading(!readClientCache('settings:users') || !readClientCache('portfolios:with-loans'));
    setError('');
    try {
      const [u, p] = await Promise.all([getUsers(), getPortfolios()]);
      writeClientCache('settings:users', u, 60_000);
      writeClientCache('portfolios:with-loans', p, 60_000);
      setUsers(u);
      setPortfolios(p);
    } catch {
      setError('No pudimos cargar los usuarios y carteras.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!isAdmin) return;
    const cachedU = readClientCache<UserItem[]>('settings:users');
    const cachedP = readClientCache<PortfolioItem[]>('portfolios:with-loans');
    if (cachedU && !cachedU.stale && cachedP && !cachedP.stale) return;
    let active = true;
    Promise.all([getUsers(), getPortfolios()])
      .then(([u, p]) => {
        if (!active) return;
        writeClientCache('settings:users', u, 60_000);
        writeClientCache('portfolios:with-loans', p, 60_000);
        setUsers(u);
        setPortfolios(p);
      })
      .catch(() => {
        if (active) setError('No pudimos cargar los usuarios y carteras.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    if (!isAdmin || creating) return;
    setCreating(true);
    setError('');
    try {
      await createUser(form);
      setShowCreate(false);
      setForm({ name: '', username: '', password: '', role: 'COLLECTOR' });
      toast.success('Usuario creado correctamente.');
      await load();
    } catch {
      setError('No pudimos crear el usuario. Verifica que el username sea único.');
    } finally {
      setCreating(false);
    }
  }

  async function openAssignments(u: UserItem) {
    if (!isAdmin || savingAssignments) return;
    const version = ++assignmentsVersion.current;
    setAssigningUser(u);
    setSelectedPortfolios([]);
    setLoadingAssignments(true);
    setAssignmentsError('');
    try {
      const assigned = await getUserPortfolioAssignments(u.id);
      if (version === assignmentsVersion.current) setSelectedPortfolios(assigned);
    } catch {
      if (version === assignmentsVersion.current) setAssignmentsError('No pudimos cargar las carteras asignadas.');
    } finally {
      if (version === assignmentsVersion.current) setLoadingAssignments(false);
    }
  }

  async function saveAssignments() {
    if (!isAdmin || !assigningUser || savingAssignments || loadingAssignments || assignmentsError) return;
    setSavingAssignments(true);
    try {
      await updateUserPortfolioAssignments(assigningUser.id, selectedPortfolios);
      toast.success(`Carteras de ${assigningUser.name} actualizadas.`);
      setAssigningUser(null);
    } catch {
      setAssignmentsError('No pudimos guardar las carteras asignadas.');
    } finally {
      setSavingAssignments(false);
    }
  }

  async function handleToggleActiveUser(u: UserItem) {
    if (!isAdmin || togglingUserId) return;
    setTogglingUserId(u.id);
    setError('');
    try {
      await toggleActiveUser(u.id);
      toast.success(
        u.active ? `Usuario ${u.name} desactivado.` : `Usuario ${u.name} activado.`,
      );
      await load();
    } catch {
      setError('No pudimos cambiar el estado del usuario. Inténtalo de nuevo.');
    } finally {
      setTogglingUserId(null);
    }
  }

  if (!isAdmin) {
    return (
      <Card className="rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 p-6 text-sm text-text-secondary">
        Solo los administradores pueden gestionar usuarios y permisos.
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {error ? (
        <div role="alert" className="rounded-xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger">
          {error}
          <button type="button" onClick={() => void load()} className="ml-3 rounded-full bg-primary px-4 py-2 text-text-inverse shadow-action hover:bg-primary-hover">Reintentar</button>
        </div>
      ) : null}

      <Card className="rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-700 dark:text-violet-300">
              <UsersRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[15px] font-bold text-text-primary">Equipo y accesos</h2>
              <p className="text-xs text-text-muted">
                Administra cobradores, estado activo y carteras asignadas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary text-text-inverse shadow-action px-3.5 text-xs font-semibold transition hover:bg-primary-hover"
          >
            <Plus className="h-4 w-4" />
            {showCreate ? 'Cerrar' : 'Nuevo usuario'}
          </button>
        </div>

        {showCreate && (
          <SettingsModal title="Nuevo usuario" onClose={() => { if (!creating) setShowCreate(false); }}>
            {error && <p role="alert" className="mb-4 text-sm text-state-danger">{error}</p>}
            <form
              onSubmit={handleCreateUser}
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <input
                required
                aria-label="Nombre completo"
                placeholder="Nombre completo"
                className={inputClass}
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
              <input
                required
                aria-label="Usuario de acceso"
                placeholder="Usuario (login)"
                className={inputClass}
                value={form.username}
                onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
              />
              <input
                required
                type="password"
                minLength={6}
                aria-label="Contraseña"
                placeholder="Contraseña"
                className={inputClass}
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              />
              <select
                aria-label="Rol del usuario"
                className={inputClass}
                value={form.role}
                onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
              >
                <option value="COLLECTOR">Cobrador</option>
                <option value="ADMIN">Administrador</option>
              </select>
              <button
                type="submit"
                disabled={creating}
                className="h-10 rounded-full bg-primary text-text-inverse shadow-action text-xs font-semibold hover:bg-primary-hover disabled:opacity-50"
              >
                {creating ? 'Creando...' : 'Crear usuario'}
              </button>
            </form>
          </SettingsModal>
        )}

        <div className="mt-5">
          {loading ? (
            <div aria-label="Cargando equipo" className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonBone key={i} className="h-48 rounded-xl" />
              ))}
            </div>
          ) : error && users.length === 0 ? null : users.length === 0 ? (
            <p className="py-8 text-center text-sm text-text-muted">No hay usuarios registrados.</p>
          ) : (
            <div aria-label="Miembros del equipo" className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {users.map((u) => {
                const resolvedPermissions = resolveUserPermissions(u.role, u.permissions);
                const activePermissions = Object.values(resolvedPermissions).filter(Boolean).length;
                const permissionTotal = Object.keys(USER_PERMISSION_LABELS).length;
                const commissionRate = Number(u.commissionRate ?? 0);
                return (
                <article
                  key={u.id}
                  className="flex min-w-0 flex-col rounded-2xl border border-border-soft bg-surface-subtle/40 p-4"
                >
                  <div className="flex items-start gap-3">
                    <span aria-hidden="true" className={`flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ${u.role === 'ADMIN' ? 'bg-violet-500/12 text-violet-700 dark:text-violet-300' : 'bg-primary-soft text-primary'}`}>
                      {u.name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase() || '?'}
                    </span>
                    <div className="min-w-0">
                      <h3 className="break-words text-sm font-bold text-text-primary">{u.name}</h3>
                      <p className="mt-1 break-all text-xs text-text-secondary">{u.email || 'Sin correo registrado'}</p>
                      <p className="mt-1 break-all text-xs text-text-muted">@{u.username}</p>
                    </div>
                  </div>
                  <div className="my-4 flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${u.role === 'ADMIN' ? 'bg-violet-500/12 text-violet-700 dark:text-violet-300' : 'bg-primary-soft text-primary'}`}>
                      {u.role === 'ADMIN' ? 'ADMIN' : 'COLLECTOR'}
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
                    {commissionRate > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-state-success-bg px-2.5 py-1 text-xs font-semibold text-state-success tabular-nums">
                        <CircleDollarSign className="h-3 w-3" aria-hidden="true" />
                        {commissionRate}% comisión
                      </span>
                    )}
                    <span className="rounded-full border border-border-soft bg-card px-2.5 py-1 text-xs font-semibold text-text-secondary tabular-nums">
                      {activePermissions}/{permissionTotal} permisos
                    </span>
                  </div>
                  <footer className="mt-auto flex flex-wrap items-center gap-2 border-t border-border-soft pt-3">
                    <button
                      type="button"
                      aria-label={`Editar permisos de ${u.name}`}
                      onClick={() => setPermissionsUser(u)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-2.5 text-xs font-semibold text-text-primary hover:bg-card"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Permisos
                    </button>
                    {u.role !== 'ADMIN' && (
                      <button
                        type="button"
                        aria-label={`Gestionar carteras de ${u.name}`}
                        onClick={() => void openAssignments(u)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-2.5 text-xs font-semibold text-text-primary hover:bg-card"
                      >
                        <FolderKanban className="h-3.5 w-3.5" />
                        Carteras
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`${u.active ? 'Desactivar' : 'Activar'} a ${u.name}`}
                      aria-busy={togglingUserId === u.id}
                      disabled={Boolean(togglingUserId)}
                      onClick={() => void handleToggleActiveUser(u)}
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-border-soft bg-surface-subtle px-2.5 text-xs font-semibold text-text-secondary hover:text-text-primary disabled:opacity-50"
                    >
                      {u.active ? (
                        <>
                          <ShieldX className="h-3.5 w-3.5 text-state-danger" />
                          Desactivar
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="h-3.5 w-3.5 text-primary" />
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

      {assigningUser && (
        <SettingsModal title={`Carteras de ${assigningUser.name}`} onClose={() => { if (!savingAssignments && !loadingAssignments) setAssigningUser(null); }}>
          <p className="mb-4 text-sm text-text-secondary">Selecciona las carteras que puede ver.</p>
          {assignmentsError && (
            <div role="alert" className="mb-4 text-sm text-state-danger">
              <p>{assignmentsError}</p>
              <button type="button" onClick={() => void openAssignments(assigningUser)} className="mt-3 rounded-full bg-primary px-4 py-2 font-semibold text-text-inverse shadow-action hover:bg-primary-hover">Reintentar</button>
            </div>
          )}
          {loadingAssignments ? (
            <SkeletonBone className="h-24 rounded-xl" />
          ) : !assignmentsError && (
          <div className="max-h-64 space-y-2 overflow-y-auto">
            {portfolios.length === 0 && <p className="py-4 text-sm text-text-muted">No hay carteras disponibles.</p>}
            {portfolios.map((p) => {
              const checked = selectedPortfolios.includes(p.id);
              return (
                <label
                  key={p.id}
                  className="flex cursor-pointer items-center justify-between rounded-xl border border-border-soft bg-surface-subtle px-3.5 py-2.5 text-sm"
                >
                  <span className="font-medium text-text-primary">{p.name}</span>
                  <input
                    type="checkbox"
                    disabled={savingAssignments}
                    checked={checked}
                    onChange={() =>
                      setSelectedPortfolios((curr) =>
                        checked ? curr.filter((id) => id !== p.id) : [...curr, p.id],
                      )
                    }
                  />
                </label>
              );
            })}
          </div>
          )}
          <div className="mt-5 flex gap-2.5">
            <button
              type="button"
              disabled={savingAssignments || loadingAssignments}
              onClick={() => setAssigningUser(null)}
              className="h-10 flex-1 rounded-full border border-border-soft bg-surface-subtle text-xs font-semibold text-text-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingAssignments || loadingAssignments || Boolean(assignmentsError)}
              onClick={() => void saveAssignments()}
              className="h-10 flex-1 rounded-full bg-primary text-text-inverse shadow-action text-xs font-semibold disabled:opacity-50 hover:bg-primary-hover"
            >
              {savingAssignments ? 'Guardando...' : 'Guardar acceso'}
            </button>
          </div>
        </SettingsModal>
      )}

      <UserPermissionsModal
        user={permissionsUser}
        onClose={() => setPermissionsUser(null)}
        onSaved={() => {
          setPermissionsUser(null);
          void load();
        }}
      />
    </div>
  );
}

function AuditTab({ isAdmin }: { isAdmin: boolean }) {
  const [entries, setEntries] = useState<AuditEntry[]>(() => isAdmin ? readClientCache<AuditEntry[]>('settings-audit-20')?.data ?? [] : []);
  const [loading, setLoading] = useState(() => isAdmin && !readClientCache('settings-audit-20'));
  const [error, setError] = useState('');

  async function load() {
    if (!isAdmin) return;
    setLoading(!readClientCache('settings-audit-20'));
    setError('');
    try {
      const list = await getAudit(20);
      writeClientCache('settings-audit-20', list, 60_000);
      setEntries(list);
    } catch {
      setError('No pudimos cargar el registro de auditoría.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!isAdmin) return;
    const cached = readClientCache<AuditEntry[]>('settings-audit-20');
    if (cached && !cached.stale) return;
    let active = true;
    getAudit(20)
      .then((list) => {
        if (active) {
          writeClientCache('settings-audit-20', list, 60_000);
          setEntries(list);
        }
      })
      .catch(() => {
        if (active) setError('No pudimos cargar el registro de auditoría.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <Card className="rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 p-6 text-sm text-text-secondary">
        El registro de auditoría está restringido a administradores.
      </Card>
    );
  }

  return (
    <Card className="rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-400/20 text-state-warning">
            <History className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[15px] font-bold text-text-primary">Registro de auditoría</h2>
            <p className="text-xs text-text-muted">Últimas <span className="tabular-nums">20</span> operaciones registradas en el sistema</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-3 text-xs font-semibold text-text-primary hover:bg-card disabled:opacity-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Actualizar
        </button>
      </div>
      {loading ? (
        <div className="space-y-2">
          {/* SkeletonBone replaces animate-pulse rounded-xl bg-surface-subtle with the shared shimmer. */}
          {Array.from({ length: 5 }).map((_, i) => (
            <SkeletonBone key={i} className="h-12 rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl bg-state-danger-bg p-4 text-sm text-state-danger">
          <p>{error}</p>
          <button type="button" onClick={() => void load()} className="mt-3 rounded-full bg-primary px-4 py-2 font-semibold text-text-inverse shadow-action hover:bg-primary-hover">Reintentar</button>
        </div>
      ) : entries.length === 0 ? (
        <p className="py-8 text-center text-xs text-text-muted">Sin registros de auditoría.</p>
      ) : (
        <ol aria-label="Actividad de auditoría" className="ml-4 space-y-4 border-l-2 border-border-soft pl-5">
          {entries.map((entry) => {
            const row = toDashboardAuditRow(entry);
            const actionTitle = row.action.replace(/^./, (letter) => letter.toLocaleUpperCase('es-DO'));
            return (
              <li key={entry.id} className="relative rounded-2xl bg-surface-subtle/50 p-4">
                <span aria-hidden="true" className="absolute -left-7 top-5 size-3 rounded-full bg-primary ring-4 ring-card" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary">
                    <UsersRound className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{entry.user?.name ?? row.actor}</span>
                  </span>
                  <time dateTime={entry.createdAt} title={entry.createdAt} className="ml-auto shrink-0 text-right text-xs text-text-muted tabular-nums">
                    {formatRelativeDate(entry.createdAt)}
                  </time>
                </div>
                <h3 className="mt-3 break-words text-sm font-semibold text-text-primary">{actionTitle}</h3>
                <span className="mt-2 inline-block max-w-full break-all rounded-full border border-border-soft bg-card px-2.5 py-1 text-xs text-text-secondary tabular-nums">
                  {row.reference !== row.entity ? `${row.entity} · ${row.reference}` : `${row.entity} · ${entry.entityId.slice(0, 8)}`}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [activeTab, setActiveTab] = useState<SettingsTab>('General');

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
              {isAdmin ? 'Administrador' : 'Cobrador'}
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
          {tabs.map(({ label, description, icon: Icon, tone }, index) => {
            const active = activeTab === label;
            return (
              <button
                key={label}
                id={`settings-nav-${index}`}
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
          {activeTab === 'General' && <GeneralTab isAdmin={isAdmin} />}
          {activeTab === 'Préstamos' && <LoansSettingsTab isAdmin={isAdmin} />}
          {activeTab === 'Usuarios y roles' && <UsersRolesTab isAdmin={isAdmin} />}
          {activeTab === 'Auditoría' && <AuditTab isAdmin={isAdmin} />}
        </section>
      </div>
    </div>
  );
}
