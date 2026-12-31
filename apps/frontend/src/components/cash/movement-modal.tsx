'use client';

import { memo, type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowDownLeft, ArrowUpRight, Wallet, X } from 'lucide-react';
import { type CashAccountItem } from '@inversiones/shared';
import type { CashLedgerMovement } from '@/lib/api/cash';
import { formatCurrencyInput, formatDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { useEscapeKey } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { toSentenceCase } from './cash-utils';

type MovementType = 'in' | 'out' | '';

export interface MovementFormValues {
  type: MovementType;
  person: string;
  amount: string;
  method: string;
  category: string;
  description: string;
  affectsBalance: boolean;
  accountId: string;
}

interface MovementModalProps {
  isOpen: boolean;
  defaultType?: 'in' | 'out';
  editingMovement?: CashLedgerMovement | null;
  accounts?: CashAccountItem[];
  defaultAccountId?: string;
  onClose: () => void;
  onSubmit: (values: MovementFormValues) => Promise<void>;
}

const initialValues: MovementFormValues = {
  type: 'in',
  person: '',
  amount: '',
  method: 'Efectivo',
  category: 'Otro',
  description: '',
  affectsBalance: true,
  accountId: '',
};

function inputClass(hasError = false) {
  return `h-11 w-full rounded-full border-0 bg-surface-subtle px-4 text-sm font-medium text-text-primary outline-none transition-colors placeholder:text-text-secondary/60 focus:ring-2 focus:ring-primary ${
    hasError ? 'ring-2 ring-state-danger' : ''
  }`;
}

function FormField({
  label,
  error,
  children,
  className = '',
}: {
  label: string;
  error?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span
        className={`mb-2 block text-xs font-bold uppercase tracking-[0.1em] ${error ? 'text-state-danger' : 'text-text-secondary'}`}
      >
        {label}
      </span>
      {children}
    </label>
  );
}

function MovementTypeButton({
  active,
  icon,
  label,
  subtitle,
  tone,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  label: string;
  subtitle: string;
  tone: MovementType;
  onClick: () => void;
}) {
  const income = tone === 'in';

  return (
    <button
      aria-pressed={active}
      className={`flex min-h-[66px] flex-1 items-center gap-3 rounded-2xl border px-4 text-left transition-colors ${
        active
          ? income
            ? 'border-emerald-500/45 bg-emerald-500/10'
            : 'border-rose-500/45 bg-rose-500/10'
          : 'border-transparent bg-surface-subtle hover:bg-surface-subtle/80'
      }`}
      onClick={onClick}
      type="button"
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${income ? 'bg-action-primary text-action-foreground shadow-sm shadow-emerald-500/25' : 'bg-rose-500 text-white shadow-sm shadow-rose-500/25'}`}
      >
        {icon}
      </span>
      <span>
        <span className={`block text-sm font-bold ${active && !income ? 'text-rose-600 dark:text-rose-400' : 'text-text-primary'}`}>{label}</span>
        <span className="mt-0.5 block text-xs text-text-secondary">{subtitle}</span>
      </span>
    </button>
  );
}

export const MovementModal = memo(function MovementModal({
  defaultType = 'in',
  editingMovement = null,
  ...props
}: MovementModalProps) {
  if (!props.isOpen) return null;
  return (
    <MovementModalContent
      {...props}
      defaultType={defaultType}
      editingMovement={editingMovement}
      key={
        editingMovement
          ? `edit-${editingMovement.sourceType}-${editingMovement.id}`
          : defaultType
      }
    />
  );
});

function buildInitialValues(
  defaultType: 'in' | 'out',
  resolvedDefaultAccountId: string,
  editingMovement?: CashLedgerMovement | null,
): MovementFormValues {
  if (!editingMovement) {
    return { ...initialValues, type: defaultType, accountId: resolvedDefaultAccountId };
  }
  return {
    type: editingMovement.type === 'OUT' ? 'out' : 'in',
    person: toSentenceCase(editingMovement.person),
    amount: formatCurrencyInput(String(editingMovement.amount)),
    method: editingMovement.paymentMethod || 'Efectivo',
    category: editingMovement.category || 'Otro',
    description: editingMovement.description ? toSentenceCase(editingMovement.description) : '',
    affectsBalance: editingMovement.affectsBalance,
    accountId: editingMovement.accountId || resolvedDefaultAccountId,
  };
}

function MovementModalContent({
  isOpen,
  defaultType = 'in',
  editingMovement = null,
  accounts = [],
  defaultAccountId,
  onClose,
  onSubmit,
}: MovementModalProps) {
  const isEditing = Boolean(editingMovement);
  const isSystemEdit = Boolean(
    editingMovement && editingMovement.sourceType.toUpperCase() !== 'MANUAL',
  );
  const activeAccounts = accounts.filter((account) => account.active !== false);
  const resolvedDefaultAccountId =
    activeAccounts.find((account) => account.type === 'CASH' && account.isDefault)?.id ??
    activeAccounts.find((account) => account.type === 'CASH')?.id ??
    activeAccounts.find((account) => account.isDefault)?.id ??
    activeAccounts[0]?.id ??
    defaultAccountId ??
    '';
  const formRef = useRef<HTMLFormElement>(null);
  const personInputRef = useRef<HTMLInputElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const frame = window.requestAnimationFrame(() => {
      personInputRef.current?.focus();
      personInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  const [values, setValues] = useState<MovementFormValues>(() =>
    buildInitialValues(defaultType, resolvedDefaultAccountId, editingMovement),
  );
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const shouldReduceMotion = useReducedMotion();

  const amountNumber = useMemo(
    () => Number(values.amount.replace(/[^\d.]/g, '')) || 0,
    [values.amount],
  );
  const errors = {
    type: !isSystemEdit && submitted && values.type === '',
    person: !isSystemEdit && submitted && values.person.trim().length === 0,
    amount: !isSystemEdit && submitted && amountNumber <= 0,
  };

  const updateValue = useCallback(<Key extends keyof MovementFormValues,>(
    key: Key,
    value: MovementFormValues[Key],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
  }, []);

  useEffect(() => {
    if (!isOpen || saving) return;
    if (isSystemEdit) return;
    function handleDirectionShortcut(event: KeyboardEvent) {
      if (event.isComposing) return;
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const lowerKey = event.key?.toLowerCase();
      const isExpense = event.code === 'KeyS' || lowerKey === 's';
      const isIncome = event.code === 'KeyE' || lowerKey === 'e';
      if (isExpense) {
        event.preventDefault();
        if (values.type !== 'out') updateValue('type', 'out');
      } else if (isIncome) {
        event.preventDefault();
        if (values.type !== 'in') updateValue('type', 'in');
      }
    }
    window.addEventListener('keydown', handleDirectionShortcut);
    return () => window.removeEventListener('keydown', handleDirectionShortcut);
  }, [isOpen, isSystemEdit, saving, values.type, updateValue]);

  function resetState() {
    setValues(buildInitialValues(defaultType, resolvedDefaultAccountId, editingMovement));
    // keep form defaults aligned with the requested direction
    setSubmitted(false);
    setSaving(false);
    setSubmitError('');
  }

  function closeModal() {
    if (saving) return;
    resetState();
    onClose();
  }

  useEscapeKey(closeModal, isOpen && !saving);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setSubmitError('');
    if (saving) return;

    if (isSystemEdit && editingMovement) {
      setSaving(true);
      try {
        await onSubmit({
          ...values,
          affectsBalance: values.affectsBalance,
        });
        resetState();
      } catch {
        setSaving(false);
        setSubmitError('No se pudo actualizar el movimiento. Intenta de nuevo.');
      }
      return;
    }

    if (!values.type || values.person.trim().length === 0 || amountNumber <= 0) return;

    setSaving(true);
    try {
      await onSubmit({
        ...values,
        category: editingMovement?.category || values.category,
        accountId: editingMovement?.accountId || resolvedDefaultAccountId,
        method: editingMovement?.paymentMethod || 'Efectivo',
        person: toSentenceCase(values.person.trim()),
        description: toSentenceCase(values.description.trim()),
        amount: String(amountNumber),
      });
      resetState();
    } catch {
      setSaving(false);
      setSubmitError(
        isEditing
          ? 'No se pudo actualizar el movimiento. Intenta de nuevo.'
          : 'No se pudo registrar el movimiento. Intenta de nuevo.',
      );
    }
  }

  return (
    <div
      aria-hidden={!isOpen}
      className={`fixed inset-0 z-50 flex items-center justify-center px-4 py-6 ${isOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}
    >
      <div
        className={`absolute inset-0 bg-slate-950/45 backdrop-blur-xs transition-opacity duration-300 motion-reduce:transition-none ${isOpen ? 'opacity-100' : 'opacity-0'}`}
        onClick={closeModal}
      />
      <motion.form
        animate={{ opacity: isOpen ? 1 : 0, scale: shouldReduceMotion ? 1 : isOpen ? 1 : 0.82 }}
        aria-labelledby="movement-modal-title"
        aria-modal="true"
        className="relative max-h-[calc(100dvh-3rem)] w-full max-w-[510px] overflow-y-auto rounded-[20px] bg-card shadow-modal"
        initial={false}
        onSubmit={handleSubmit}
        ref={formRef}
        role="dialog"
        transition={
          shouldReduceMotion
            ? { duration: 0 }
            : {
                scale: { type: 'spring', stiffness: 380, damping: isOpen ? 17 : 18, mass: 0.8 },
                opacity: { duration: isOpen ? 0.14 : 0.12, delay: isOpen ? 0 : 0.25 },
              }
        }
      >
        <header className="flex items-center justify-between gap-4 border-b border-border-soft bg-card px-6 py-4">
          <div className="flex items-center gap-3.5">
            <span className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-full',
              values.type === 'out'
                ? 'bg-rose-500 text-white shadow-md shadow-rose-500/25'
                : 'bg-action-primary text-action-foreground shadow-md shadow-emerald-500/25',
            )}>
              <Wallet className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-[15px] font-bold text-text-primary" id="movement-modal-title">
                {isSystemEdit
                  ? 'Editar movimiento'
                  : isEditing
                    ? values.type === 'out'
                      ? 'Editar salida'
                      : 'Editar entrada'
                    : values.type === 'out'
                      ? 'Nueva salida'
                      : 'Nueva entrada'}
              </h2>
              <p className="mt-0.5 text-sm text-text-secondary">
                {isSystemEdit
                  ? 'Define si este movimiento cuenta en el cuadre de caja'
                  : 'Efectivo en oficina'}
              </p>
            </div>
          </div>
          <button
            aria-label="Cerrar"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition-colors hover:bg-surface-subtle/80 hover:text-text-primary disabled:opacity-50"
            disabled={saving}
            onClick={closeModal}
            type="button"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="space-y-5 px-6 py-6">
          {isSystemEdit && editingMovement ? (
            <>
              <div className="flex items-center justify-between gap-4 rounded-2xl bg-surface-subtle p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-action-foreground shadow-sm',
                      editingMovement.type === 'OUT'
                        ? 'bg-rose-500 shadow-rose-500/25'
                        : 'bg-action-primary shadow-emerald-500/25',
                    )}
                  >
                    {editingMovement.type === 'OUT' ? (
                      <ArrowUpRight className="h-4 w-4" />
                    ) : (
                      <ArrowDownLeft className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-text-primary">
                      {toSentenceCase(editingMovement.person)}
                    </p>
                    <span className="mt-1 inline-flex items-center rounded-full bg-card px-2.5 py-0.5 text-xs font-semibold text-text-secondary">
                      {editingMovement.category || 'Otro'}
                    </span>
                  </div>
                </div>
                <p
                  className={cn(
                    'shrink-0 text-base font-extrabold tabular-nums',
                    editingMovement.type === 'OUT' ? 'text-state-danger' : 'text-state-success',
                  )}
                >
                  {formatDop(editingMovement.amount, { decimals: 2 })}
                </p>
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-[12px] p-2 transition-colors">
                <input
                  checked={!values.affectsBalance}
                  className="peer sr-only"
                  onChange={(event) => updateValue('affectsBalance', !event.target.checked)}
                  type="checkbox"
                />
                <span
                  aria-hidden="true"
                  className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-border-strong-ui shadow-card transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-card after:shadow-sm after:transition-transform peer-checked:bg-action-primary peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2"
                />
                <span>
                  <span className="block text-sm font-bold text-text-primary">
                    Dinero externo al negocio
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-text-secondary">
                    {values.affectsBalance
                      ? 'Sí cuenta en el cuadre de caja.'
                      : 'No suma ni resta en el cuadre de caja.'}
                  </span>
                </span>
              </label>
            </>
          ) : (
            <>
              <div>
                <div className="flex gap-3">
                  <MovementTypeButton
                    active={values.type === 'in'}
                    icon={<ArrowDownLeft className="h-4 w-4" />}
                    label="Entrada"
                    onClick={() => updateValue('type', 'in')}
                    subtitle={values.affectsBalance ? 'Suma al cuadre' : 'Se registra sin sumar'}
                    tone="in"
                  />
                  <MovementTypeButton
                    active={values.type === 'out'}
                    icon={<ArrowUpRight className="h-4 w-4" />}
                    label="Salida"
                    onClick={() => updateValue('type', 'out')}
                    subtitle={values.affectsBalance ? 'Resta del cuadre' : 'Se registra sin restar'}
                    tone="out"
                  />
                </div>
                {errors.type && (
                  <p className="mt-2 text-sm font-semibold text-state-danger">
                    Selecciona si el movimiento es una entrada o una salida.
                  </p>
                )}
              </div>

              <FormField error={errors.person} label="Persona o concepto *">
                <input
                  className={inputClass(errors.person)}
                  ref={personInputRef}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Enter' &&
                      !event.metaKey &&
                      !event.ctrlKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      amountInputRef.current?.focus();
                      amountInputRef.current?.select();
                    }
                  }}
                  onChange={(event) => updateValue('person', toSentenceCase(event.target.value))}
                  placeholder="Ej. Compra de agua o Carmen Reyes"
                  value={values.person}
                />
              </FormField>

              <div>
                <FormField error={errors.amount} label="Monto *">
                  <div className="relative">
                    <span
                      className={cn(
                        'pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold',
                        values.type === 'out'
                          ? 'text-state-danger'
                          : values.type === 'in'
                            ? 'text-state-success'
                            : 'text-text-secondary',
                      )}
                    >
                      RD$
                    </span>
                    <input
                      className={`${inputClass(errors.amount)} pl-12 tabular-nums`}
                      ref={amountInputRef}
                      onKeyDown={(event) => {
                        if (
                          event.key === 'Enter' &&
                          !event.metaKey &&
                          !event.ctrlKey &&
                          !event.nativeEvent.isComposing
                        ) {
                          event.preventDefault();
                          formRef.current?.requestSubmit();
                        }
                      }}
                      inputMode="decimal"
                      onChange={(event) =>
                        updateValue('amount', formatCurrencyInput(event.target.value))
                      }
                      pattern="[0-9,]+([.][0-9]{0,2})?"
                      placeholder="0"
                      value={values.amount}
                    />
                  </div>
                </FormField>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[500, 1000, 2000, 5000].map((increment) => (
                    <button
                      className={cn(
                        'rounded-full px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors',
                        values.type === 'out'
                          ? 'bg-rose-500/12 text-rose-700 hover:bg-rose-500/20 dark:text-rose-300'
                          : 'bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300',
                      )}
                      key={increment}
                      onClick={() => {
                        updateValue('amount', formatCurrencyInput(String(amountNumber + increment)));
                        amountInputRef.current?.focus();
                      }}
                      type="button"
                    >
                      +{increment.toLocaleString('en-US')}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex cursor-pointer items-start gap-3 rounded-[12px] p-2 transition-colors">
                <input
                  checked={!values.affectsBalance}
                  className="peer sr-only"
                  onChange={(event) => updateValue('affectsBalance', !event.target.checked)}
                  type="checkbox"
                />
                <span
                  aria-hidden="true"
                  className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-border-strong-ui shadow-card transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-card after:shadow-sm after:transition-transform peer-checked:bg-action-primary peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2"
                />
                <span>
                  <span className="block text-sm font-bold text-text-primary">
                    Dinero externo al negocio
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-text-secondary">
                    Se registra para control, pero no suma ni resta en el cuadre de caja.
                  </span>
                </span>
              </label>

              <FormField label="Descripción (opcional)">
                <textarea
                  className="h-20 w-full resize-none rounded-2xl border-0 bg-surface-subtle px-4 py-3 text-sm font-medium text-text-primary outline-none transition-colors placeholder:text-text-secondary/60 focus:ring-2 focus:ring-primary"
                  onChange={(event) => updateValue('description', toSentenceCase(event.target.value))}
                  placeholder="Agrega algún detalle si es necesario"
                  value={values.description}
                />
              </FormField>
            </>
          )}

          {submitError && <p className="text-sm font-semibold text-state-danger">{submitError}</p>}
        </div>

        <footer className="flex justify-end gap-3 border-t border-border-soft px-6 py-4">
          <button
            className="h-11 rounded-full bg-surface-subtle px-5 text-sm font-bold text-text-primary transition-colors hover:bg-primary-soft"
            disabled={saving}
            onClick={closeModal}
            type="button"
          >
            Cancelar
          </button>
          <button
            className={cn(
              'inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-bold transition-colors disabled:cursor-wait disabled:opacity-70',
              values.type === 'out'
                ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/25 hover:bg-rose-600'
                : 'bg-action-primary text-action-foreground shadow-lg shadow-emerald-500/25 hover:bg-action-primary-hover',
            )}
            disabled={saving}
            type="submit"
          >
            {saving
              ? isEditing
                ? 'Guardando...'
                : 'Registrando...'
              : isEditing
                ? 'Guardar cambios'
                : values.type === 'out'
                  ? 'Registrar salida'
                  : 'Registrar entrada'}
            <ShortcutBadge keys={['Enter']} tone="onPrimary" />
          </button>
        </footer>
      </motion.form>
    </div>
  );
}
