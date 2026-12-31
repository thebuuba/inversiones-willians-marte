'use client';

import { useMemo, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Minus, Plus, Printer, X } from 'lucide-react';
import {
  RD_BILL_DENOMINATIONS,
  type CashAccountItem,
  type CashSessionItem,
} from '@inversiones/shared';
import { closeCashSession, openCashSession, type CashLedgerDay } from '@/lib/api/cash';
import { invalidateAfterCashMutation } from '@/lib/cache-invalidation';
import { formatCurrencyInput, formatDop, parseCurrencyInput } from '@/lib/currency';
import { printHtmlDocument } from '@/lib/print-document';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import {
  PolymetField,
  polymetInputClass,
  polymetTextareaClass,
} from '@/components/ui/polymet-form-primitives';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { buildCashClosingPrintDocument } from './cash-ledger.helpers';
import { formatOfficeDate, toSentenceCase } from './cash-utils';

export type CashSessionModalMode = 'open' | 'close';

const OFFICE_DENOMINATIONS = RD_BILL_DENOMINATIONS.filter(
  (denomination) => denomination >= 50,
);

export interface CashSessionModalProps {
  isOpen: boolean;
  mode: CashSessionModalMode;
  date: string;
  ledger?: CashLedgerDay;
  companyName?: string;
  accounts?: CashAccountItem[];
  defaultAccountId?: string;
  session?: CashSessionItem | null;
  expectedBalance?: number;
  openingBalance?: number;
  onClose: () => void;
  onSaved?: (session: CashSessionItem) => void;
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

function differenceVisual(difference: number) {
  if (Math.abs(difference) < 0.005) {
    return { label: 'Cuadrada', className: 'bg-state-success-bg text-state-success' };
  }
  if (difference > 0) {
    return { label: 'Sobrante', className: 'bg-state-warning-bg text-state-warning' };
  }
  return { label: 'Faltante', className: 'bg-state-danger-bg text-state-danger' };
}

export function CashSessionModal(props: CashSessionModalProps) {
  if (!props.isOpen) return null;
  return (
    <CashSessionDialogContent
      key={`${props.mode}:${props.session?.id ?? ''}:${props.date}`}
      {...props}
    />
  );
}

function CashSessionDialogContent({
  mode,
  date,
  ledger,
  companyName,
  accounts = [],
  defaultAccountId,
  session = null,
  expectedBalance,
  openingBalance: initialOpeningBalance = 0,
  onClose,
  onSaved,
}: CashSessionModalProps) {
  const activeAccounts = accounts.filter((account) => account.active !== false);
  const accountId =
    activeAccounts.find((account) => account.type === 'CASH' && account.isDefault)?.id ??
    activeAccounts.find((account) => account.type === 'CASH')?.id ??
    activeAccounts.find((account) => account.isDefault)?.id ??
    activeAccounts[0]?.id ??
    defaultAccountId ??
    '';
  const isReEditing = session?.status === 'CLOSED';
  const existingDenominations =
    isReEditing &&
    session?.denominations &&
    Object.keys(session.denominations).length > 0
      ? session.denominations
      : null;
  const hasLegacyDenominations = Boolean(
    existingDenominations &&
      Object.entries(existingDenominations).some(
        ([key, quantity]) => Number(key) < 50 && Number(quantity) > 0,
      ),
  );
  const initialManualMode = Boolean(
    isReEditing &&
      session?.actualClosingBalance != null &&
      (!existingDenominations || hasLegacyDenominations),
  );
  const [openingBalance, setOpeningBalance] = useState('');
  const [notes, setNotes] = useState(isReEditing ? (session?.notes ?? '') : '');
  const [counts, setCounts] = useState<Record<string, number>>(
    existingDenominations && !hasLegacyDenominations ? { ...existingDenominations } : {},
  );
  const [manualMode, setManualMode] = useState(initialManualMode);
  const [manualTotal, setManualTotal] = useState(
    initialManualMode && session?.actualClosingBalance != null
      ? formatCurrencyInput(String(session.actualClosingBalance))
      : '',
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const expected = expectedBalance ?? session?.expectedClosingBalance ?? 0;

  const denominationTotal = useMemo(
    () =>
      OFFICE_DENOMINATIONS.reduce(
        (sum, denomination) => sum + denomination * (counts[String(denomination)] ?? 0),
        0,
      ),
    [counts],
  );
  const countedBalance = manualMode ? parseCurrencyInput(manualTotal) : denominationTotal;
  const difference = Number((countedBalance - expected).toFixed(2));
  const differenceBadge = differenceVisual(difference);
  const safeExpected = Number.isFinite(expected) ? expected : 0;

  function setDenominationCount(denomination: number, nextCount: number) {
    const safeCount = Math.max(0, Math.min(99999, Math.floor(nextCount) || 0));
    setCounts((current) => ({ ...current, [String(denomination)]: safeCount }));
  }

  function clearCounts() {
    setCounts({});
    setManualTotal('');
  }

  async function handleOpen(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const created = await openCashSession({
        businessDate: date,
        accountId: accountId || undefined,
        openingBalance: parseCurrencyInput(openingBalance),
        notes: notes.trim() || undefined,
      });
      invalidateAfterCashMutation();
      toast.success('Caja abierta.');
      onSaved?.(created);
      onClose();
    } catch (err) {
      setSaving(false);
      setError(getApiErrorMessage(err, 'No se pudo abrir la caja. Intenta de nuevo.'));
    }
  }

  function handlePrintTicket() {
    setError('');
    const denominations: Record<string, number> = {};
    if (!manualMode) {
      for (const denomination of OFFICE_DENOMINATIONS) {
        const quantity = counts[String(denomination)] ?? 0;
        if (quantity > 0) denominations[String(denomination)] = quantity;
      }
    }
    const printLedger: CashLedgerDay = ledger ?? {
      date,
      movements: [],
      totals: {
        openingBalance: initialOpeningBalance ?? 0,
        income: 0,
        expense: 0,
        balance: safeExpected - (initialOpeningBalance ?? 0),
      },
    };
    try {
      if (
        !printHtmlDocument(
          buildCashClosingPrintDocument(printLedger, companyName || 'Inversiones Willians Marte', {
            expectedBalance: safeExpected,
            countedBalance,
            difference,
            denominations: manualMode ? null : denominations,
            notes: notes.trim() || null,
          }),
          { title: `Cuadre de caja - ${date}` },
        )
      ) {
        setError('No se pudo imprimir el arqueo en este dispositivo.');
      }
    } catch {
      setError('No se pudo imprimir el arqueo en este dispositivo.');
    }
  }

  async function handleClose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    const denominations: Record<string, number> = {};
    if (!manualMode) {
      for (const denomination of OFFICE_DENOMINATIONS) {
        const quantity = counts[String(denomination)] ?? 0;
        if (quantity > 0) denominations[String(denomination)] = quantity;
      }
    }
    try {
      const activeSession =
        session ??
        (await openCashSession({
          businessDate: date,
          accountId: accountId || undefined,
          openingBalance: initialOpeningBalance ?? 0,
          notes: 'Apertura automática',
        }));
      const closed = await closeCashSession(activeSession.id, {
        countedBalance,
        denominations: manualMode ? null : denominations,
        notes: notes.trim() || undefined,
      });
      invalidateAfterCashMutation();
      toast.success(isReEditing ? 'Cuadre actualizado.' : 'Cuadre guardado.');
      onSaved?.(closed);
      onClose();
    } catch (err) {
      setSaving(false);
      setError(getApiErrorMessage(err, 'No se pudo guardar el cuadre. Intenta de nuevo.'));
    }
  }

  const formattedDate = useMemo(() => toSentenceCase(formatOfficeDate(date)), [date]);
  const isOpenMode = mode === 'open';
  const canSubmitClose = !saving;

  return (
    <Dialog.Root
      open
      onOpenChange={(next) => {
        if (!next && saving) return;
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(94vw,720px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-border-soft bg-card font-sans text-text-primary shadow-modal outline-none [contain:layout_style]"
          onEscapeKeyDown={(event) => {
            if (saving) event.preventDefault();
          }}
        >
          <header className="flex items-start justify-between gap-4 border-b border-border-soft px-5 py-4">
            <div>
              <Dialog.Title className="text-[15px] font-bold tracking-tight text-text-primary">
                {isOpenMode
                  ? 'Apertura de caja'
                  : isReEditing
                    ? 'Editar cuadre de caja'
                    : 'Cuadre de caja'}
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-xs text-text-muted">
                {formattedDate}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                aria-label="Cerrar"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition-colors hover:bg-primary-soft hover:text-primary disabled:opacity-50"
                disabled={saving}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </Dialog.Close>
          </header>

          {isOpenMode ? (
            <form onSubmit={handleOpen}>
              <div className="space-y-4 px-5 py-5">
                <PolymetField htmlFor="cash-session-opening" label="Saldo de apertura (RD$) *" required>
                  <input
                    autoFocus
                    className={cn(polymetInputClass, 'tabular-nums')}
                    id="cash-session-opening"
                    inputMode="decimal"
                    onChange={(event) =>
                      setOpeningBalance(formatCurrencyInput(event.target.value))
                    }
                    placeholder="0"
                    value={openingBalance}
                  />
                </PolymetField>
                <PolymetField htmlFor="cash-session-open-notes" label="Notas (opcional)">
                  <textarea
                    className={polymetTextareaClass}
                    id="cash-session-open-notes"
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Observaciones de la apertura"
                    value={notes}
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
                  {saving ? 'Abriendo...' : 'Abrir caja'}
                </button>
              </footer>
            </form>
          ) : (
            <form onSubmit={handleClose}>
              <div className="space-y-4 px-5 py-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="min-w-0 rounded-2xl bg-surface-subtle p-3.5">
                    <p className="text-[11px] font-semibold text-text-muted">
                      Esperado en sistema
                    </p>
                    <p className="mt-1 truncate text-base font-extrabold tabular-nums text-text-primary">
                      <ScaledMoney
                        value={safeExpected}
                        decimals={2}
                        sign={safeExpected < 0 ? '−' : undefined}
                      />
                    </p>
                  </div>
                  <div className="min-w-0 rounded-2xl bg-surface-subtle p-3.5">
                    <p className="text-[11px] font-semibold text-text-muted">Contado</p>
                    <p className="mt-1 truncate text-base font-extrabold tabular-nums text-text-primary">
                      <ScaledMoney value={countedBalance} decimals={2} />
                    </p>
                  </div>
                  <div className="min-w-0 rounded-2xl bg-surface-subtle p-3.5">
                    <p className="text-[11px] font-semibold text-text-muted">Diferencia</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          'inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold',
                          differenceBadge.className,
                        )}
                      >
                        {differenceBadge.label}
                      </span>
                      {Math.abs(difference) >= 0.005 && (
                        <span className="whitespace-nowrap text-xs font-bold tabular-nums text-text-primary">
                          {formatDop(Math.abs(difference), { decimals: 2 })}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.1em] text-text-secondary">
                    Conteo de billetes
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {!manualMode && (
                      <button
                        className="h-8 rounded-full bg-surface-subtle px-3 text-xs font-semibold text-text-secondary transition-colors hover:bg-primary-soft hover:text-primary"
                        onClick={clearCounts}
                        type="button"
                      >
                        Limpiar
                      </button>
                    )}
                    <button
                      className="h-8 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary-border"
                      onClick={() => {
                        setManualMode((current) => {
                          if (!current && denominationTotal > 0) {
                            setManualTotal(formatCurrencyInput(String(denominationTotal)));
                          }
                          return !current;
                        });
                      }}
                      type="button"
                    >
                      {manualMode ? 'Usar contador' : 'Ingresar total manual'}
                    </button>
                  </div>
                </div>

                {manualMode ? (
                  <PolymetField htmlFor="cash-session-manual-total" label="Total contado manual (RD$)">
                    <input
                      autoFocus
                      className={cn(polymetInputClass, 'tabular-nums')}
                      id="cash-session-manual-total"
                      inputMode="decimal"
                      onChange={(event) => setManualTotal(formatCurrencyInput(event.target.value))}
                      placeholder="0"
                      value={manualTotal}
                    />
                  </PolymetField>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {OFFICE_DENOMINATIONS.map((denomination) => {
                      const quantity = counts[String(denomination)] ?? 0;
                      return (
                        <div
                          className="grid grid-cols-[72px_auto_minmax(0,1fr)] items-center gap-2 rounded-2xl bg-surface-subtle px-3.5 py-2.5"
                          key={denomination}
                        >
                          <span className="text-xs font-bold tabular-nums text-text-primary">
                            {formatDop(denomination)}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              aria-label={`Quitar ${formatDop(denomination)}`}
                              className="flex size-7 items-center justify-center rounded-full border border-border-soft bg-card text-text-secondary hover:text-primary disabled:opacity-40"
                              disabled={quantity <= 0}
                              onClick={() => setDenominationCount(denomination, quantity - 1)}
                              type="button"
                            >
                              <Minus aria-hidden="true" className="size-3.5" />
                            </button>
                            <input
                              aria-label={`Cantidad de ${formatDop(denomination)}`}
                              className="h-8 w-12 rounded-lg border-0 bg-card px-1 text-center text-xs font-bold tabular-nums text-text-primary outline-none focus:ring-2 focus:ring-primary"
                              inputMode="numeric"
                              min={0}
                              onChange={(event) =>
                                setDenominationCount(denomination, Number(event.target.value))
                              }
                              type="number"
                              value={quantity === 0 ? '' : quantity}
                            />
                            <button
                              aria-label={`Agregar ${formatDop(denomination)}`}
                              className="flex size-7 items-center justify-center rounded-full border border-border-soft bg-card text-text-secondary hover:text-primary"
                              onClick={() => setDenominationCount(denomination, quantity + 1)}
                              type="button"
                            >
                              <Plus aria-hidden="true" className="size-3.5" />
                            </button>
                          </div>
                          <span
                            className={cn(
                              'min-w-0 truncate text-right text-xs font-semibold tabular-nums',
                              quantity > 0 ? 'text-text-primary' : 'text-text-muted',
                            )}
                          >
                            {formatDop(denomination * quantity, { decimals: 0 })}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <PolymetField htmlFor="cash-session-close-notes" label="Notas (opcional)">
                  <textarea
                    className={polymetTextareaClass}
                    id="cash-session-close-notes"
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Observaciones del arqueo"
                    value={notes}
                  />
                </PolymetField>

                {error && (
                  <p className="text-sm font-semibold text-state-danger" role="alert">
                    {error}
                  </p>
                )}
              </div>
              <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border-soft px-5 py-4">
                <button
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-border-soft bg-card px-4 text-sm font-semibold text-text-primary shadow-soft transition-colors hover:bg-surface-subtle disabled:opacity-50"
                  disabled={saving}
                  onClick={handlePrintTicket}
                  type="button"
                >
                  <Printer aria-hidden="true" className="size-4" />
                  Imprimir arqueo
                </button>
                <div className="flex items-center gap-2">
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
                    className="h-10 rounded-full bg-action-primary px-5 text-sm font-bold text-action-foreground shadow-action transition-colors hover:bg-action-primary-hover disabled:cursor-wait disabled:opacity-70"
                    disabled={!canSubmitClose}
                    type="submit"
                  >
                    {saving ? 'Guardando...' : isReEditing ? 'Guardar cuadre' : 'Cuadrar'}
                  </button>
                </div>
              </footer>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
