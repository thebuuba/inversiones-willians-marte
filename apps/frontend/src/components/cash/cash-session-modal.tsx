'use client';

import { useMemo, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Minus, Plus, X } from 'lucide-react';
import {
  RD_BILL_DENOMINATIONS,
  type CashAccountItem,
  type CashSessionItem,
} from '@inversiones/shared';
import { closeCashSession, openCashSession } from '@/lib/api/cash';
import { invalidateAfterCashMutation } from '@/lib/cache-invalidation';
import { formatCurrencyInput, formatDop, parseCurrencyInput } from '@/lib/currency';
import { printHtmlDocument } from '@/lib/print-document';
import { toast } from '@/lib/toast';
import { cn, escapeHtml } from '@/lib/utils';
import {
  PolymetField,
  polymetInputClass,
  polymetTextareaClass,
} from '@/components/ui/polymet-form-primitives';
import { formatOfficeDate } from './cash-utils';

export type CashSessionModalMode = 'open' | 'close';

export interface CashSessionModalProps {
  isOpen: boolean;
  mode: CashSessionModalMode;
  date: string;
  accounts?: CashAccountItem[];
  defaultAccountId?: string;
  session?: CashSessionItem | null;
  expectedBalance?: number;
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

function buildClosingTicketDocument(input: {
  date: string;
  accountName?: string | null;
  openedByName?: string | null;
  closedByName?: string | null;
  expectedBalance: number;
  countedBalance: number;
  difference: number;
  denominations: Record<string, number> | null;
  notes?: string;
  closedAt?: string | null;
}) {
  const differenceLabel =
    Math.abs(input.difference) < 0.005
      ? 'Cuadrado'
      : input.difference > 0
        ? 'Sobrante'
        : 'Faltante';
  const denominationRows = input.denominations
    ? RD_BILL_DENOMINATIONS.filter((denomination) => (input.denominations?.[String(denomination)] ?? 0) > 0)
        .map((denomination) => {
          const quantity = input.denominations?.[String(denomination)] ?? 0;
          return `<tr><td>${formatDop(denomination)}</td><td>${quantity}</td><td>${formatDop(denomination * quantity)}</td></tr>`;
        })
        .join('')
    : '';

  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
    <title>Arqueo de caja - ${escapeHtml(input.date)}</title>
    <style>
      @page { size: 80mm auto; margin: 4mm; }
      * { box-sizing: border-box; }
      body { margin: 0; color: black; background: white; font: 600 11px/1.45 Arial, Helvetica, sans-serif; font-variant-numeric: tabular-nums; }
      h1 { margin: 0; font-size: 14px; font-weight: 800; text-align: center; }
      h2 { margin: 2px 0 10px; font-size: 11px; font-weight: 700; text-align: center; text-transform: uppercase; letter-spacing: 0.08em; }
      .meta { margin: 0 0 8px; padding-bottom: 8px; border-bottom: 1px dashed gray; font-size: 10px; }
      .meta div { display: flex; justify-content: space-between; gap: 8px; }
      .rows { width: 100%; border-collapse: collapse; margin-top: 8px; }
      .rows td, .rows th { padding: 3px 0; text-align: right; border-bottom: 1px solid lightgray; }
      .rows th:first-child, .rows td:first-child { text-align: left; }
      .totals { margin-top: 10px; padding-top: 8px; border-top: 1px solid black; }
      .totals div { display: flex; justify-content: space-between; gap: 8px; padding: 2px 0; }
      .totals .difference { font-weight: 800; }
      .notes { margin-top: 8px; font-size: 10px; }
      footer { margin-top: 22px; display: grid; grid-template-columns: 1fr 1fr; gap: 16px; text-align: center; font-size: 9px; }
      footer div { border-top: 1px solid black; padding-top: 4px; }
    </style></head><body>
      <h1>Inversiones Willians Marte</h1>
      <h2>Arqueo y cierre de caja</h2>
      <div class="meta">
        <div><span>Fecha</span><span>${escapeHtml(formatOfficeDate(input.date))}</span></div>
        ${input.accountName ? `<div><span>Cuenta</span><span>${escapeHtml(input.accountName)}</span></div>` : ''}
        ${input.openedByName ? `<div><span>Abierta por</span><span>${escapeHtml(input.openedByName)}</span></div>` : ''}
        ${input.closedByName ? `<div><span>Cerrada por</span><span>${escapeHtml(input.closedByName)}</span></div>` : ''}
        ${input.closedAt ? `<div><span>Cierre</span><span>${escapeHtml(input.closedAt)}</span></div>` : ''}
      </div>
      <div class="totals">
        <div><span>Esperado en sistema</span><span>${escapeHtml(formatDop(input.expectedBalance, { decimals: 2 }))}</span></div>
        <div><span>Contado</span><span>${escapeHtml(formatDop(input.countedBalance, { decimals: 2 }))}</span></div>
        <div class="difference"><span>Diferencia (${differenceLabel})</span><span>${escapeHtml(formatDop(Math.abs(input.difference), { decimals: 2 }))}</span></div>
      </div>
      ${
        denominationRows
          ? `<table class="rows"><thead><tr><th>Denominación</th><th>Cant.</th><th>Subtotal</th></tr></thead><tbody>${denominationRows}</tbody></table>`
          : ''
      }
      ${input.notes ? `<p class="notes">Notas: ${escapeHtml(input.notes)}</p>` : ''}
      <footer><div>Contado por</div><div>Revisado por</div></footer>
    </body></html>`;
}

function differenceVisual(difference: number) {
  if (Math.abs(difference) < 0.005) {
    return { label: 'Cuadrado', className: 'bg-state-success-bg text-state-success' };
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
  accounts = [],
  defaultAccountId = '',
  session = null,
  expectedBalance,
  onClose,
  onSaved,
}: CashSessionModalProps) {
  const [accountId, setAccountId] = useState(
    () =>
      defaultAccountId ||
      accounts.find((account) => account.active !== false && account.isDefault)?.id ||
      accounts.find((account) => account.active !== false)?.id ||
      '',
  );
  const [openingBalance, setOpeningBalance] = useState('');
  const [notes, setNotes] = useState('');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [manualMode, setManualMode] = useState(false);
  const [manualTotal, setManualTotal] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const activeAccounts = accounts.filter((account) => account.active !== false);
  const expected = expectedBalance ?? session?.expectedClosingBalance ?? 0;

  const denominationTotal = useMemo(
    () =>
      RD_BILL_DENOMINATIONS.reduce(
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

  async function handleClose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !session) return;
    setSaving(true);
    setError('');
    const denominations: Record<string, number> = {};
    if (!manualMode) {
      for (const denomination of RD_BILL_DENOMINATIONS) {
        const quantity = counts[String(denomination)] ?? 0;
        if (quantity > 0) denominations[String(denomination)] = quantity;
      }
    }
    try {
      const closed = await closeCashSession(session.id, {
        countedBalance,
        denominations: manualMode ? null : denominations,
        notes: notes.trim() || undefined,
      });
      invalidateAfterCashMutation();
      toast.success('Caja cerrada y arqueo guardado.');
      try {
        printHtmlDocument(
          buildClosingTicketDocument({
            date,
            accountName: closed.accountName ?? session.accountName,
            openedByName: closed.openedByName ?? session.openedByName,
            closedByName: closed.closedByName,
            expectedBalance: closed.expectedClosingBalance ?? safeExpected,
            countedBalance: closed.actualClosingBalance ?? countedBalance,
            difference: closed.difference ?? difference,
            denominations: closed.denominations ?? (manualMode ? null : denominations),
            notes: notes.trim() || undefined,
            closedAt: closed.closedAt,
          }),
          { title: `Arqueo de caja - ${date}` },
        );
      } catch {
        // The closing was saved; a print failure must not revert or hide it.
      }
      onSaved?.(closed);
      onClose();
    } catch (err) {
      setSaving(false);
      setError(getApiErrorMessage(err, 'No se pudo cerrar la caja. Intenta de nuevo.'));
    }
  }

  const isOpenMode = mode === 'open';
  const canSubmitClose = Boolean(session) && !saving;

  return (
    <Dialog.Root
      open
      onOpenChange={(next) => {
        if (!next && saving) return;
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(94vw,600px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-border-soft bg-card font-sans text-text-primary shadow-modal outline-none"
          onEscapeKeyDown={(event) => {
            if (saving) event.preventDefault();
          }}
        >
          <header className="flex items-start justify-between gap-4 border-b border-border-soft px-5 py-4">
            <div>
              <Dialog.Title className="text-[15px] font-bold tracking-tight text-text-primary">
                {isOpenMode ? 'Apertura de caja' : 'Arqueo y cierre de caja'}
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-xs capitalize text-text-muted">
                {formatOfficeDate(date)}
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
                {activeAccounts.length > 0 && (
                  <PolymetField htmlFor="cash-session-account" label="Cuenta / Banco">
                    <select
                      className={polymetInputClass}
                      id="cash-session-account"
                      onChange={(event) => setAccountId(event.target.value)}
                      value={accountId}
                    >
                      {activeAccounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.name}
                        </option>
                      ))}
                    </select>
                  </PolymetField>
                )}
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
                  className="h-10 rounded-full bg-primary px-4 text-sm font-bold text-text-inverse shadow-action transition-colors hover:bg-primary-hover disabled:cursor-wait disabled:opacity-70"
                  disabled={saving}
                  type="submit"
                >
                  {saving ? 'Abriendo...' : 'Abrir caja'}
                </button>
              </footer>
            </form>
          ) : !session ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-semibold text-text-primary">
                No hay una caja abierta para esta fecha.
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                Abre la caja antes de registrar el arqueo y cierre.
              </p>
              <div className="mt-5 flex justify-center">
                <Dialog.Close asChild>
                  <button
                    className="h-10 rounded-full bg-primary px-4 text-sm font-bold text-text-inverse shadow-action transition-colors hover:bg-primary-hover"
                    type="button"
                  >
                    Entendido
                  </button>
                </Dialog.Close>
              </div>
            </div>
          ) : (
            <form onSubmit={handleClose}>
              <div className="space-y-4 px-5 py-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl bg-surface-subtle p-3.5">
                    <p className="text-[11px] font-semibold text-text-muted">
                      Esperado en sistema
                    </p>
                    <p className="mt-1 text-base font-extrabold tabular-nums text-text-primary">
                      {formatDop(safeExpected, { decimals: 2 })}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-surface-subtle p-3.5">
                    <p className="text-[11px] font-semibold text-text-muted">Contado</p>
                    <p className="mt-1 text-base font-extrabold tabular-nums text-text-primary">
                      {formatDop(countedBalance, { decimals: 2 })}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-surface-subtle p-3.5">
                    <p className="text-[11px] font-semibold text-text-muted">Diferencia</p>
                    <span
                      className={cn(
                        'mt-1 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold tabular-nums',
                        differenceBadge.className,
                      )}
                    >
                      {differenceBadge.label}
                      {Math.abs(difference) >= 0.005
                        ? ` · ${formatDop(Math.abs(difference), { decimals: 2 })}`
                        : ''}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.1em] text-text-secondary">
                    Conteo de billetes y monedas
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
                      onClick={() => setManualMode((current) => !current)}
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
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {RD_BILL_DENOMINATIONS.map((denomination) => {
                      const quantity = counts[String(denomination)] ?? 0;
                      return (
                        <div
                          className="flex items-center justify-between gap-2 rounded-xl bg-surface-subtle px-3 py-2"
                          key={denomination}
                        >
                          <span className="w-[72px] shrink-0 text-xs font-bold tabular-nums text-text-primary">
                            {formatDop(denomination)}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              aria-label={`Quitar ${formatDop(denomination)}`}
                              className="flex size-7 items-center justify-center rounded-full bg-card text-text-secondary shadow-soft transition-colors hover:text-primary disabled:opacity-40"
                              disabled={quantity <= 0}
                              onClick={() => setDenominationCount(denomination, quantity - 1)}
                              type="button"
                            >
                              <Minus aria-hidden="true" className="size-3.5" />
                            </button>
                            <input
                              aria-label={`Cantidad de ${formatDop(denomination)}`}
                              className="h-7 w-12 rounded-lg border-0 bg-card px-1 text-center text-xs font-bold tabular-nums text-text-primary outline-none focus:ring-2 focus:ring-primary"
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
                              className="flex size-7 items-center justify-center rounded-full bg-card text-text-secondary shadow-soft transition-colors hover:text-primary"
                              onClick={() => setDenominationCount(denomination, quantity + 1)}
                              type="button"
                            >
                              <Plus aria-hidden="true" className="size-3.5" />
                            </button>
                          </div>
                          <span className="w-[74px] shrink-0 text-right text-[11px] font-semibold tabular-nums text-text-muted">
                            {formatDop(denomination * quantity, { decimals: 2 })}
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
                  className="h-10 rounded-full bg-primary px-4 text-sm font-bold text-text-inverse shadow-action transition-colors hover:bg-primary-hover disabled:cursor-wait disabled:opacity-70"
                  disabled={!canSubmitClose}
                  type="submit"
                >
                  {saving ? 'Cerrando...' : 'Cerrar caja e imprimir'}
                </button>
              </footer>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
