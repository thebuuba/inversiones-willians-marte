'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Building2,
  Check,
  FolderKanban,
  History,
  Landmark,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShieldX,
  Trash2,
  UsersRound,
  X,
} from 'lucide-react';
import type { InterestType, PaymentFrequency } from '@inversiones/shared';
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
import { getSettings, updateSettings, type SystemSettings } from '@/lib/api/settings';
import {
  createLoanProduct,
  deleteLoanProduct,
  getLoanProducts,
  type LoanProductItem,
} from '@/lib/api/loan-products';
import { getAudit, type AuditEntry } from '@/lib/api/dashboard';
import { useAuth } from '@/lib/auth-context';
import { formatDop } from '@/lib/currency';
import { formatRelativeDate } from '@/lib/date-format';
import { Card } from '@/components/ui/card';
import { ThemeSelector } from './theme-selector';

type SettingsTab = 'General' | 'Préstamos' | 'Usuarios y roles' | 'Auditoría';

const tabs: SettingsTab[] = ['General', 'Préstamos', 'Usuarios y roles', 'Auditoría'];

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

function GeneralTab({ isAdmin }: { isAdmin: boolean }) {
  const [form, setForm] = useState<SystemSettings>({
    graceDays: 5,
    companyName: 'Inversiones Willians Marte',
    companyTaxId: '',
    companyEmail: '',
    companyPhone: '',
    companyAddress: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    getSettings()
      .then((s) =>
        setForm({
          graceDays: s.graceDays ?? 5,
          companyName: s.companyName ?? 'Inversiones Willians Marte',
          companyTaxId: s.companyTaxId ?? '',
          companyEmail: s.companyEmail ?? '',
          companyPhone: s.companyPhone ?? '',
          companyAddress: s.companyAddress ?? '',
        }),
      )
      .catch(() => {
        setLoadFailed(true);
        setError('No pudimos cargar la configuración de la empresa.');
      })
      .finally(() => setLoading(false));
  }, [loadAttempt]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await updateSettings({
        companyName: form.companyName.trim(),
        companyTaxId: form.companyTaxId?.trim() || null,
        companyEmail: form.companyEmail?.trim() || null,
        companyPhone: form.companyPhone?.trim() || null,
        companyAddress: form.companyAddress?.trim() || null,
      });
      setMessage('Datos de la empresa guardados correctamente.');
    } catch {
      setError('No pudimos guardar los cambios.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <Card className="rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 p-5 sm:p-6 xl:col-span-8">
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

        {message ? (
          <div className="mb-4 rounded-xl border border-primary-border bg-primary-soft px-3.5 py-2.5 text-xs font-semibold text-primary">
            {message}
          </div>
        ) : null}
        {error ? (
          <div className="mb-4 rounded-xl border border-danger/30 bg-danger-bg px-3.5 py-2.5 text-xs font-semibold text-danger">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded-xl bg-surface-subtle" />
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
                className={inputClass}
                disabled={!isAdmin}
                placeholder="Ej. 1-31-12345-6"
                value={form.companyTaxId ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, companyTaxId: e.target.value }))}
              />
            </label>
            <label className="space-y-1.5">
              <span className="block text-xs font-semibold text-text-secondary">Teléfono</span>
              <input
                className={inputClass}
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
        )}
      </Card>

      <div className="space-y-6 xl:col-span-4">
        <ThemeSelector />
      </div>
    </div>
  );
}

function LoansSettingsTab({ isAdmin }: { isAdmin: boolean }) {
  const [graceDays, setGraceDays] = useState(5);
  const [savingGrace, setSavingGrace] = useState(false);
  const [graceMessage, setGraceMessage] = useState('');
  const [products, setProducts] = useState<LoanProductItem[]>([]);
  const [loading, setLoading] = useState(true);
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
    setLoading(true);
    setLoadFailed(false);
    setProductError('');
    try {
      const [settings, list] = await Promise.all([getSettings(), getLoanProducts()]);
      setGraceDays(settings.graceDays ?? 5);
      setProducts(list);
    } catch {
      setLoadFailed(true);
      setProductError('No pudimos cargar los parámetros y productos de préstamo.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([getSettings(), getLoanProducts()])
      .then(([settings, list]) => {
        if (!active) return;
        setGraceDays(settings.graceDays ?? 5);
        setProducts(list);
      })
      .catch(() => {
        if (active) {
          setLoadFailed(true);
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
    if (!isAdmin) return;
    setSavingGrace(true);
    setGraceMessage('');
    try {
      await updateSettings({ graceDays });
      setGraceMessage('Días de gracia actualizados.');
    } catch {
      setProductError('No pudimos actualizar los días de gracia.');
    } finally {
      setSavingGrace(false);
    }
  }

  async function handleCreateProduct(e: FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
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
      await loadAll();
    } catch {
      setProductError('No pudimos crear el producto. Revisa los valores ingresados.');
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProduct(id: string) {
    if (!isAdmin) return;
    setDeleting(true);
    setProductError('');
    try {
      await deleteLoanProduct(id);
      setDeletingProduct(null);
      await loadAll();
    } catch {
      setProductError('No se pudo eliminar el producto (puede tener préstamos asociados).');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {productError ? (
        <div className="rounded-xl border border-danger/30 bg-danger-bg px-4 py-3 text-xs font-semibold text-danger">
          {productError}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 p-5 sm:p-6 xl:col-span-4">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-state-success">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[15px] font-bold text-text-primary">Días de gracia</h2>
              <p className="mt-0.5 text-xs text-text-muted">
                Días tras el vencimiento antes de marcar cuotas en atraso o aplicar mora.
              </p>
            </div>
          </div>
          {loading ? (
            <div className="mt-4 h-24 animate-pulse rounded-xl bg-surface-subtle" />
          ) : loadFailed ? (
            <p role="alert" className="mt-4 text-sm text-state-danger">No se pudieron cargar los días de gracia.</p>
          ) : (
            <form onSubmit={saveGrace} className="mt-4 space-y-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-text-secondary">Días permitidos</span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  disabled={!isAdmin}
                  value={graceDays}
                  onChange={(e) => setGraceDays(Number(e.target.value))}
                  className={`${inputClass} tabular-nums`}
                />
              </label>
              {graceMessage ? (
                <p className="text-xs font-semibold text-primary">{graceMessage}</p>
              ) : null}
              {isAdmin && (
                <button
                  type="submit"
                  disabled={savingGrace}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-primary text-text-inverse shadow-action px-4 text-xs font-semibold transition hover:bg-primary-hover disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  {savingGrace ? 'Guardando...' : 'Guardar días de gracia'}
                </button>
              )}
            </form>
          )}
        </Card>

        <Card className="rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5 p-5 sm:p-6 xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-state-success">
                <Landmark className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-[15px] font-bold text-text-primary">
                  Productos de préstamo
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

          <div className="mt-4 divide-y divide-border-soft">
            {loading ? (
              <div className="space-y-2 py-2">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-12 animate-pulse rounded-xl bg-surface-subtle" />
                ))}
              </div>
            ) : loadFailed ? (
              <button type="button" onClick={() => void loadAll()} className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-text-inverse shadow-action hover:bg-primary-hover">Reintentar</button>
            ) : products.length === 0 ? (
              <p className="py-8 text-center text-xs text-text-muted">
                No hay productos de préstamo configurados todavía.
              </p>
            ) : (
              products.map((prod) => (
                <div
                  key={prod.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text-primary">{prod.name}</p>
                    <p className="mt-0.5 text-xs text-text-muted tabular-nums">
                      {interestLabels[prod.interestType] ?? prod.interestType} ·{' '}
                      <strong className="text-text-primary">{prod.interestRate}%</strong> ·{' '}
                      {frequencyLabels[prod.paymentFrequency] ?? prod.paymentFrequency}
                      {prod.minAmount || prod.maxAmount
                        ? ` · ${prod.minAmount ? formatDop(prod.minAmount, { decimals: 0 }) : 'RD$0'} – ${prod.maxAmount ? formatDop(prod.maxAmount, { decimals: 0 }) : 'Sin tope'}`
                        : ''}
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      aria-label={`Eliminar ${prod.name}`}
                      onClick={() => { setProductError(''); setDeletingProduct(prod); }}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-border-soft bg-surface-subtle text-text-secondary transition hover:border-danger/30 hover:bg-state-danger-bg hover:text-state-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))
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
  const [users, setUsers] = useState<UserItem[]>([]);
  const [portfolios, setPortfolios] = useState<PortfolioItem[]>([]);
  const [loading, setLoading] = useState(isAdmin);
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

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [u, p] = await Promise.all([getUsers(), getPortfolios()]);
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
    let active = true;
    Promise.all([getUsers(), getPortfolios()])
      .then(([u, p]) => {
        if (!active) return;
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
      await load();
    } catch {
      setError('No pudimos crear el usuario. Verifica que el username sea único.');
    } finally {
      setCreating(false);
    }
  }

  async function openAssignments(u: UserItem) {
    setAssigningUser(u);
    setSelectedPortfolios([]);
    setLoadingAssignments(true);
    setAssignmentsError('');
    try {
      setSelectedPortfolios(await getUserPortfolioAssignments(u.id));
    } catch {
      setAssignmentsError('No pudimos cargar las carteras asignadas.');
    } finally {
      setLoadingAssignments(false);
    }
  }

  async function saveAssignments() {
    if (!isAdmin || !assigningUser || loadingAssignments || assignmentsError) return;
    setSavingAssignments(true);
    try {
      await updateUserPortfolioAssignments(assigningUser.id, selectedPortfolios);
      setAssigningUser(null);
    } catch {
      setAssignmentsError('No pudimos guardar las carteras asignadas.');
    } finally {
      setSavingAssignments(false);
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
        <div className="rounded-xl border border-danger/30 bg-danger-bg px-4 py-3 text-xs font-semibold text-danger">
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

        <div className="mt-4 divide-y divide-border-soft">
          {loading ? (
            <div className="space-y-2 py-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-surface-subtle" />
              ))}
            </div>
          ) : error && users.length === 0 ? null : users.length === 0 ? (
            <p className="py-8 text-center text-sm text-text-muted">No hay usuarios registrados.</p>
          ) : (
            users.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-subtle text-xs font-bold text-text-primary">
                    {u.name.charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-text-primary">{u.name}</p>
                    <p className="text-xs text-text-muted">
                      @{u.username} · {u.role === 'ADMIN' ? 'Administrador' : 'Cobrador'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      u.active
                        ? 'bg-primary-soft text-primary'
                        : 'bg-state-neutral-bg text-state-neutral'
                    }`}
                  >
                    {u.active ? 'Activo' : 'Inactivo'}
                  </span>
                  {u.role !== 'ADMIN' && (
                    <button
                      type="button"
                      onClick={() => void openAssignments(u)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-2.5 text-xs font-semibold text-text-primary hover:bg-card"
                    >
                      <FolderKanban className="h-3.5 w-3.5" />
                      Carteras
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void toggleActiveUser(u.id).then(load)}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border-soft bg-surface-subtle px-2.5 text-xs font-semibold text-text-secondary hover:text-text-primary"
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
                </div>
              </div>
            ))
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
            <div className="h-24 animate-pulse rounded-xl bg-surface-subtle" />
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
    </div>
  );
}

function AuditTab({ isAdmin }: { isAdmin: boolean }) {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(isAdmin);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setEntries(await getAudit(20));
    } catch {
      setError('No pudimos cargar el registro de auditoría.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    getAudit(20)
      .then((list) => {
        if (active) setEntries(list);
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
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-3 text-xs font-semibold text-text-primary hover:bg-card"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Actualizar
        </button>
      </div>
      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded-xl bg-surface-subtle" />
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
        <div className="divide-y divide-border-soft">
          {entries.map((entry) => (
            <div key={entry.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
              <div className="min-w-0">
                <p className="truncate font-semibold text-text-primary">
                  {entry.user?.name ?? 'Sistema'} · {entry.action}
                </p>
                <p className="truncate text-text-muted">
                  {entry.entityType} ({entry.entityId.slice(0, 8)})
                </p>
              </div>
              <span className="shrink-0 text-text-muted tabular-nums">
                {formatRelativeDate(entry.createdAt)}
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [activeTab, setActiveTab] = useState<SettingsTab>('General');

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <section className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-20 size-64 rounded-full border border-white/10 bg-white/5" />
        <div aria-hidden="true" className="pointer-events-none absolute right-32 top-12 size-32 rounded-full bg-white/5" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-bold tracking-tight">Configuración</h1>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/15 px-4 py-2 text-xs font-semibold backdrop-blur-xs">
            <ShieldCheck className="size-4" aria-hidden="true" />
            {isAdmin ? 'Administrador' : 'Cobrador'}
          </span>
        </div>
        <nav aria-label="Secciones de configuración" className="relative mt-6 flex flex-wrap gap-1.5 rounded-full border border-white/20 bg-white/15 p-1.5 backdrop-blur-xs">
          {tabs.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(tab)}
                className={`min-h-10 flex-1 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  active
                    ? 'bg-primary text-text-inverse shadow-action'
                    : 'text-white hover:bg-white/15'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </nav>
      </section>

      {activeTab === 'General' && <GeneralTab isAdmin={isAdmin} />}
      {activeTab === 'Préstamos' && <LoansSettingsTab isAdmin={isAdmin} />}
      {activeTab === 'Usuarios y roles' && <UsersRolesTab isAdmin={isAdmin} />}
      {activeTab === 'Auditoría' && <AuditTab isAdmin={isAdmin} />}
    </div>
  );
}
