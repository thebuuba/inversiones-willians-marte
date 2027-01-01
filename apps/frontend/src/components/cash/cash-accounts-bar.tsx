'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Landmark, Wallet, X } from 'lucide-react';
import type { CashAccountItem, CashAccountType } from '@inversiones/shared';
import { createCashAccount, createCashTransfer } from '@/lib/api/cash';
import { invalidateAfterCashMutation } from '@/lib/cache-invalidation';
import { usePermissions } from '@/lib/use-permissions';
import { formatCurrencyInput, parseCurrencyInput } from '@/lib/currency';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import {
  PolymetField,
  polymetInputClass,
  polymetTextareaClass,
} from '@/components/ui/polymet-form-primitives';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { Skeleton } from './cash-bento';
import { buildManualCashMovementDate } from './cash-ledger.helpers';
import { todayInOffice } from './cash-utils';

interface CashAccountsBarProps {
  accounts: CashAccountItem[];
  selectedAccountId: string;
  onSelect: (accountId: string) => void;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  onAccountsChanged?: () => void;
  accountDialogOpen?: boolean;
  onAccountDialogOpenChange?: (open: boolean) => void;
  transferDialogOpen?: boolean;
  onTransferDialogOpenChange?: (open: boolean) => void;
}

function getApiErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === 'object') {
    const response = (error as { response?: { data?: { message?: string | string[] } } }).response;
    const message = response?.data?.message;
    if (Array.isArray(message) && message.length > 0) return String(message[0]);
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

function DialogShell({
  open,
  onOpenChange,
  busy,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return;
        onOpenChange(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(92vw,500px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-border-soft bg-card font-sans text-text-primary shadow-modal outline-none"
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <header className="flex items-start justify-between gap-4 border-b border-border-soft px-5 py-4">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Wallet aria-hidden="true" className="size-5" />
              </span>
              <div>
                <Dialog.Title className="text-[15px] font-bold tracking-tight text-text-primary">
                  {title}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-text-secondary">
                  {description}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                aria-label="Cerrar"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition-colors hover:bg-primary-soft hover:text-primary disabled:opacity-50"
                disabled={busy}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </Dialog.Close>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function NewAccountDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState<CashAccountType>('CASH');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [openingBalance, setOpeningBalance] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!name.trim()) {
      setError('El nombre de la cuenta es obligatorio.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await createCashAccount({
        name: name.trim(),
        type,
        bankName: bankName.trim() || null,
        accountNumber: accountNumber.trim() || null,
        openingBalance: parseCurrencyInput(openingBalance),
      });
      invalidateAfterCashMutation();
      toast.success('Cuenta de caja creada.');
      onCreated();
      onOpenChange(false);
    } catch (err) {
      setSaving(false);
      setError(getApiErrorMessage(err, 'No se pudo crear la cuenta. Intenta de nuevo.'));
    }
  }

  return (
    <DialogShell
      busy={saving}
      description="Registra una caja física o una cuenta bancaria."
      onOpenChange={onOpenChange}
      open={open}
      title="Nueva cuenta"
    >
      <form onSubmit={handleSubmit}>
        <div className="space-y-4 px-5 py-5">
          <PolymetField htmlFor="cash-account-name" label="Nombre *" required>
            <input
              autoFocus
              className={polymetInputClass}
              id="cash-account-name"
              onChange={(event) => setName(event.target.value)}
              placeholder="Ej. Caja principal o Banco Popular"
              value={name}
            />
          </PolymetField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <PolymetField htmlFor="cash-account-type" label="Tipo">
              <select
                className={polymetInputClass}
                id="cash-account-type"
                onChange={(event) => setType(event.target.value as CashAccountType)}
                value={type}
              >
                <option value="CASH">Efectivo</option>
                <option value="BANK">Banco</option>
              </select>
            </PolymetField>
            <PolymetField htmlFor="cash-account-opening" label="Saldo inicial (RD$)">
              <input
                className={cn(polymetInputClass, 'tabular-nums')}
                id="cash-account-opening"
                inputMode="decimal"
                onChange={(event) => setOpeningBalance(formatCurrencyInput(event.target.value))}
                placeholder="0"
                value={openingBalance}
              />
            </PolymetField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <PolymetField htmlFor="cash-account-bank" label="Banco">
              <input
                className={polymetInputClass}
                id="cash-account-bank"
                onChange={(event) => setBankName(event.target.value)}
                placeholder="Ej. Banco Popular"
                value={bankName}
              />
            </PolymetField>
            <PolymetField htmlFor="cash-account-number" label="Número de cuenta">
              <input
                className={cn(polymetInputClass, 'tabular-nums')}
                id="cash-account-number"
                onChange={(event) => setAccountNumber(event.target.value)}
                placeholder="Opcional"
                value={accountNumber}
              />
            </PolymetField>
          </div>
          {error && (
            <p className="text-sm font-semibold text-state-danger" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer className="flex justify-end gap-2 border-t border-border-soft px-5 py-4">
          <Dialog.Close asChild>
            <button
              className="h-10 rounded-full bg-surface-subtle px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-primary-soft disabled:opacity-50"
              disabled={saving}
              type="button"
            >
              Cancelar
            </button>
          </Dialog.Close>
          <button
            className="h-10 rounded-full bg-action-primary px-4 text-sm font-bold text-action-foreground shadow-action transition-colors hover:bg-action-primary-hover disabled:cursor-wait disabled:opacity-70"
            disabled={saving}
            type="submit"
          >
            {saving ? 'Guardando...' : 'Crear cuenta'}
          </button>
        </footer>
      </form>
    </DialogShell>
  );
}

function TransferDialog({
  open,
  onOpenChange,
  activeAccounts,
  onTransferred,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeAccounts: CashAccountItem[];
  onTransferred: () => void;
}) {
  const [fromAccountId, setFromAccountId] = useState(activeAccounts[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState(activeAccounts[1]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const parsedAmount = parseCurrencyInput(amount);
    if (!fromAccountId || !toAccountId) {
      setError('Selecciona la cuenta de origen y la cuenta de destino.');
      return;
    }
    if (fromAccountId === toAccountId) {
      setError('La cuenta de origen y la de destino deben ser distintas.');
      return;
    }
    if (parsedAmount <= 0) {
      setError('Ingresa un monto mayor a cero.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await createCashTransfer({
        fromAccountId,
        toAccountId,
        amount: parsedAmount,
        movementDate: buildManualCashMovementDate(todayInOffice()),
        description: description.trim() || undefined,
      });
      invalidateAfterCashMutation();
      toast.success('Transferencia registrada.');
      onTransferred();
      onOpenChange(false);
    } catch (err) {
      setSaving(false);
      setError(getApiErrorMessage(err, 'No se pudo registrar la transferencia. Intenta de nuevo.'));
    }
  }

  return (
    <DialogShell
      busy={saving}
      description="Mueve fondos entre dos cuentas activas."
      onOpenChange={onOpenChange}
      open={open}
      title="Transferencia entre cuentas"
    >
      <form onSubmit={handleSubmit}>
        <div className="space-y-4 px-5 py-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <PolymetField htmlFor="cash-transfer-from" label="Desde">
              <select
                className={polymetInputClass}
                id="cash-transfer-from"
                onChange={(event) => setFromAccountId(event.target.value)}
                value={fromAccountId}
              >
                {activeAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </PolymetField>
            <PolymetField htmlFor="cash-transfer-to" label="Hacia">
              <select
                className={polymetInputClass}
                id="cash-transfer-to"
                onChange={(event) => setToAccountId(event.target.value)}
                value={toAccountId}
              >
                {activeAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </PolymetField>
          </div>
          <PolymetField htmlFor="cash-transfer-amount" label="Monto (RD$) *" required>
            <input
              className={cn(polymetInputClass, 'tabular-nums')}
              id="cash-transfer-amount"
              inputMode="decimal"
              onChange={(event) => setAmount(formatCurrencyInput(event.target.value))}
              placeholder="0"
              value={amount}
            />
          </PolymetField>
          <PolymetField htmlFor="cash-transfer-description" label="Descripción (opcional)">
            <textarea
              className={polymetTextareaClass}
              id="cash-transfer-description"
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Ej. Fondeo de caja chica"
              value={description}
            />
          </PolymetField>
          {error && (
            <p className="text-sm font-semibold text-state-danger" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer className="flex justify-end gap-2 border-t border-border-soft px-5 py-4">
          <Dialog.Close asChild>
            <button
              className="h-10 rounded-full bg-surface-subtle px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-primary-soft disabled:opacity-50"
              disabled={saving}
              type="button"
            >
              Cancelar
            </button>
          </Dialog.Close>
          <button
            className="h-10 rounded-full bg-action-primary px-4 text-sm font-bold text-action-foreground shadow-action transition-colors hover:bg-action-primary-hover disabled:cursor-wait disabled:opacity-70"
            disabled={saving}
            type="submit"
          >
            {saving ? 'Transfiriendo...' : 'Transferir'}
          </button>
        </footer>
      </form>
    </DialogShell>
  );
}

export function CashAccountsBar({
  accounts,
  selectedAccountId,
  onSelect,
  loading = false,
  error = '',
  onRetry,
  onAccountsChanged,
  accountDialogOpen: controlledAccountDialogOpen,
  onAccountDialogOpenChange,
  transferDialogOpen: controlledTransferDialogOpen,
  onTransferDialogOpenChange,
}: CashAccountsBarProps) {
  const { can } = usePermissions();
  const isAdmin = can('cash.manageAccounts');
  const [localAccountDialogOpen, setLocalAccountDialogOpen] = useState(false);
  const [localTransferDialogOpen, setLocalTransferDialogOpen] = useState(false);
  const accountDialogOpen = controlledAccountDialogOpen ?? localAccountDialogOpen;
  const transferDialogOpen = controlledTransferDialogOpen ?? localTransferDialogOpen;
  const setAccountDialogOpen = (open: boolean) => {
    setLocalAccountDialogOpen(open);
    onAccountDialogOpenChange?.(open);
  };
  const setTransferDialogOpen = (open: boolean) => {
    setLocalTransferDialogOpen(open);
    onTransferDialogOpenChange?.(open);
  };
  const activeAccounts = accounts.filter((account) => account.active !== false);

  const dialogs = (
    <>
      {isAdmin && accountDialogOpen && (
        <NewAccountDialog
          onCreated={() => onAccountsChanged?.()}
          onOpenChange={setAccountDialogOpen}
          open={accountDialogOpen}
        />
      )}
      {isAdmin && transferDialogOpen && activeAccounts.length >= 2 && (
        <TransferDialog
          activeAccounts={activeAccounts}
          onOpenChange={setTransferDialogOpen}
          onTransferred={() => onAccountsChanged?.()}
          open={transferDialogOpen}
        />
      )}
    </>
  );

  if (!loading && !error && accounts.length <= 1) return dialogs;

  return (
    <section
      aria-label="Cuentas de caja"
      aria-busy={loading}
      className="rounded-panel bg-card p-3 shadow-card dark:ring-1 dark:ring-white/5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <button
            aria-pressed={selectedAccountId === ''}
            className={cn(
              'inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-xs font-semibold transition-colors',
              selectedAccountId === ''
                ? 'bg-action-primary text-action-foreground shadow-action'
                : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary',
            )}
            onClick={() => onSelect('')}
            type="button"
          >
            <Wallet aria-hidden="true" className="size-3.5" />
            Todas las cuentas
          </button>

          {loading && accounts.length === 0
            ? [0, 1, 2].map((item) => <Skeleton className="h-9 w-36 rounded-full" key={item} />)
            : accounts.map((account) => {
                const active = selectedAccountId === account.id;
                const Icon = account.type === 'BANK' ? Landmark : Wallet;
                return (
                  <button
                    aria-pressed={active}
                    className={cn(
                      'inline-flex h-9 max-w-full shrink-0 items-center gap-2 rounded-full px-3.5 text-xs font-semibold transition-colors',
                      active
                        ? 'bg-action-primary text-action-foreground shadow-action'
                        : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary',
                    )}
                    key={account.id}
                    onClick={() => onSelect(account.id)}
                    title={[account.name, account.bankName, account.accountNumber]
                      .filter(Boolean)
                      .join(' · ')}
                    type="button"
                  >
                    <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="truncate">{account.name}</span>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-[11px] tabular-nums',
                        active ? 'bg-white/15 text-text-inverse' : 'bg-card text-text-primary',
                      )}
                    >
                      <ScaledMoney
                        value={account.balance}
                        decimals={2}
                        sign={account.balance < 0 ? '−' : undefined}
                      />
                    </span>
                  </button>
                );
              })}
        </div>
      </div>

      {error && (
        <div
          className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-state-danger-bg px-3 py-2 text-xs font-semibold text-state-danger"
          role="alert"
        >
          <span>{error}</span>
          {onRetry && (
            <button
              className="h-7 rounded-full bg-card px-3 text-xs font-semibold text-text-primary shadow-soft"
              onClick={onRetry}
              type="button"
            >
              Reintentar
            </button>
          )}
        </div>
      )}

      {dialogs}
    </section>
  );
}
