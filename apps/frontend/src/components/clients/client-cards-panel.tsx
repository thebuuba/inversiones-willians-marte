'use client';

import { useState } from 'react';
import { addClientCard, removeClientCard, updateClient, updateClientCard } from '@/lib/api/clients';
import { usePermissions } from '@/lib/use-permissions';
import {
  invalidateAfterClientMutation,
  invalidateAfterPayrollMutation,
} from '@/lib/cache-invalidation';
import { PAYROLL_BANKS, PAYROLL_DAY_OPTIONS } from '@/components/payroll/payroll.helpers';
import { actionMotionClass } from '@/components/ui/visual-system';
import { CardPinRevealModal } from './card-pin-reveal-modal';
import type {
  ClientCardSummary,
  ClientDetail,
  UpdateClientCardDto,
} from '@inversiones/shared';
import { Check, KeyRound, Loader2, Nfc, Pencil, Plus, Trash2, X } from 'lucide-react';

const CARD_BRAND_OPTIONS = ['Visa', 'Mastercard', 'Débito', 'Nómina'] as const;

const cardFieldClass =
  'h-10 w-full rounded-xl border border-border-strong-ui bg-card px-3 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-action-primary focus:ring-3 focus:ring-action-primary/25';

export function ClientCardsPanel({
  client,
  onClientChange,
  embedded = false,
}: {
  client: ClientDetail;
  onClientChange: (patch: Partial<ClientDetail>) => void;
  embedded?: boolean;
}) {
  const { can } = usePermissions();
  const canManageCards = can('clients.edit');
  const canRevealPin = can('clients.revealCardPin');
  const [adding, setAdding] = useState(false);
  const [bank, setBank] = useState<string>(PAYROLL_BANKS[0]);
  const [last4, setLast4] = useState('');
  const [pin, setPin] = useState('');
  const [brand, setBrand] = useState<string>(CARD_BRAND_OPTIONS[0]);
  const [payrollDay, setPayrollDay] = useState<string>(client.payrollDay ?? '');
  const [inCustody, setInCustody] = useState(true);
  const [savingCard, setSavingCard] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editPin, setEditPin] = useState('');
  const [editClearPin, setEditClearPin] = useState(false);
  const [savingEditId, setSavingEditId] = useState<string | null>(null);
  const [revealCard, setRevealCard] = useState<ClientCardSummary | null>(null);
  const [error, setError] = useState('');

  const cards = (client.cards ?? []).filter((card) => card.active !== false);
  const cardholderName = `${client.firstName} ${client.lastName}`.trim();
  const payrollLabel = client.payrollDay
    ? client.payrollDay === '15_30'
      ? 'Cobra 15 y 30'
      : `Cobra el día ${client.payrollDay}`
    : null;

  async function handleAddCard(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const digits = last4.replace(/\D/g, '');
    const cleanPin = pin.replace(/\D/g, '');
    if (digits.length !== 4) {
      setError('Escribe los últimos 4 dígitos de la tarjeta.');
      return;
    }
    if (cleanPin && (cleanPin.length < 4 || cleanPin.length > 6)) {
      setError('El PIN de la tarjeta debe tener entre 4 y 6 dígitos.');
      return;
    }
    setSavingCard(true);
    setError('');
    try {
      const card = await addClientCard(client.id, {
        bank,
        last4: digits,
        label: brand || undefined,
        inCustody,
        pin: cleanPin || undefined,
      });
      const nextPayrollDay = payrollDay.trim() || null;
      const patch: Partial<ClientDetail> = { cards: [...(client.cards ?? []), card] };
      if (nextPayrollDay !== (client.payrollDay ?? null)) {
        await updateClient(client.id, { payrollDay: nextPayrollDay });
        patch.payrollDay = nextPayrollDay;
      }
      onClientChange(patch);
      invalidateAfterClientMutation(client.id);
      invalidateAfterPayrollMutation();
      setLast4('');
      setPin('');
      setBrand(CARD_BRAND_OPTIONS[0]);
      setInCustody(true);
      setAdding(false);
    } catch {
      setError('No se pudo agregar la tarjeta. Revisa los datos e inténtalo de nuevo.');
    } finally {
      setSavingCard(false);
    }
  }

  function cancelEdit() {
    setEditingCardId(null);
    setEditPin('');
    setEditClearPin(false);
  }

  function toggleEdit(card: ClientCardSummary) {
    if (editingCardId === card.id) {
      cancelEdit();
      return;
    }
    setEditingCardId(card.id);
    setEditPin('');
    setEditClearPin(false);
    setConfirmRemoveId(null);
    setError('');
  }

  async function handleSaveEdit(
    event: React.FormEvent<HTMLFormElement>,
    card: ClientCardSummary,
  ) {
    event.preventDefault();
    if (savingEditId) return;
    const cleanPin = editPin.replace(/\D/g, '');
    if (!editClearPin && cleanPin && (cleanPin.length < 4 || cleanPin.length > 6)) {
      setError('El PIN de la tarjeta debe tener entre 4 y 6 dígitos.');
      return;
    }
    if (!editClearPin && !cleanPin) {
      cancelEdit();
      return;
    }
    const patch: UpdateClientCardDto = {
      pin: editClearPin ? null : cleanPin,
    };
    setSavingEditId(card.id);
    setError('');
    try {
      const updated = await updateClientCard(client.id, card.id, patch);
      onClientChange({
        cards: (client.cards ?? []).map((item) => (item.id === card.id ? updated : item)),
      });
      invalidateAfterClientMutation(client.id);
      invalidateAfterPayrollMutation();
      cancelEdit();
    } catch {
      setError('No se pudo actualizar la tarjeta. Inténtalo de nuevo.');
    } finally {
      setSavingEditId(null);
    }
  }

  async function handleRemoveCard(cardId: string) {
    setRemovingId(cardId);
    setError('');
    try {
      await removeClientCard(client.id, cardId);
      onClientChange({ cards: (client.cards ?? []).filter((card) => card.id !== cardId) });
      invalidateAfterClientMutation(client.id);
      invalidateAfterPayrollMutation();
      setConfirmRemoveId(null);
    } catch {
      setError('No se pudo quitar la tarjeta. Inténtalo de nuevo.');
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <section
      aria-label="Tarjetas de cobro"
      className={embedded ? 'space-y-4' : 'space-y-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5'}
    >
      {error ? (
        <p role="alert" className="rounded-2xl border border-state-danger/25 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger">
          {error}
        </p>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {!canManageCards && cards.length === 0 ? (
          <div className="rounded-panel bg-card p-8 text-center text-sm text-text-muted shadow-card">
            Sin tarjetas registradas.
          </div>
        ) : null}
        {cards.map((card) => {
          const isEditing = editingCardId === card.id;
          return (
            <article key={card.id} className="rounded-panel bg-card p-3 shadow-card dark:ring-1 dark:ring-white/5">
              <div className="relative flex aspect-[1.7] flex-col justify-between overflow-hidden rounded-[1.25rem] bg-action-primary p-5 text-action-foreground transition-transform duration-300 hover:-translate-y-1 hover:rotate-1 motion-reduce:transform-none motion-reduce:transition-none">
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-lg font-extrabold tracking-tight italic">
                    {card.label?.trim() || card.bank}
                  </span>
                  <Nfc className="size-5 shrink-0 opacity-80" aria-hidden="true" />
                </div>
                <p className="text-xl font-semibold tracking-[0.18em] tabular-nums">•••• •••• {card.last4}</p>
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="truncate">{cardholderName}</span>
                  <div className="flex shrink-0 flex-wrap justify-end gap-1">
                    {card.inCustody ? (
                      <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold">En custodia</span>
                    ) : null}
                    {card.hasPin ? (
                      <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold">PIN cifrado</span>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-3 pb-1 text-xs">
                <div className="min-w-0">
                  <span className="font-bold text-text-primary">{card.bank}</span>
                  {payrollLabel ? <span className="ml-2 text-text-muted">{payrollLabel}</span> : null}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {canRevealPin && card.hasPin ? (
                    <button
                      type="button"
                      onClick={() => {
                        setRevealCard(card);
                        setError('');
                      }}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-bold text-primary hover:bg-action-primary-hover hover:text-action-foreground ${actionMotionClass}`}
                    >
                      <KeyRound className="size-3.5" aria-hidden="true" />
                      Ver PIN
                    </button>
                  ) : null}
                  {canManageCards && (
                    <button
                      type="button"
                      aria-expanded={isEditing}
                      aria-label={`Editar tarjeta ${card.bank} terminada en ${card.last4}`}
                      onClick={() => toggleEdit(card)}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold ${actionMotionClass} ${
                        isEditing
                          ? 'bg-action-primary text-action-foreground'
                          : 'bg-surface-subtle text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      {isEditing ? 'Cerrar' : 'Editar'}
                    </button>
                  )}
                  {canManageCards && (confirmRemoveId === card.id ? (
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        className={`rounded-full bg-state-danger-bg px-2.5 py-1 text-xs font-bold text-state-danger transition hover:bg-state-danger hover:text-text-inverse disabled:opacity-60 ${actionMotionClass}`}
                        disabled={removingId === card.id}
                        onClick={() => void handleRemoveCard(card.id)}
                      >
                        {removingId === card.id ? 'Quitando…' : 'Quitar'}
                      </button>
                      <button
                        type="button"
                        aria-label="Cancelar quitar tarjeta"
                        className={`rounded-full bg-card p-1.5 text-text-muted transition hover:text-text-primary ${actionMotionClass}`}
                        onClick={() => setConfirmRemoveId(null)}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Quitar tarjeta ${card.bank} terminada en ${card.last4}`}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-text-muted transition hover:bg-state-danger-bg hover:text-state-danger ${actionMotionClass}`}
                      onClick={() => setConfirmRemoveId(card.id)}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Quitar
                    </button>
                  ))}
                </div>
              </div>

              {isEditing ? (
                <form
                  className="mt-3 grid gap-3 border-t border-border-soft pt-3"
                  onSubmit={(event) => void handleSaveEdit(event, card)}
                >
                  <div className="space-y-1.5">
                    <label className="block space-y-1.5 text-xs font-semibold text-text-secondary">
                      <span>
                        {card.hasPin
                          ? 'Nuevo PIN (opcional)'
                          : 'PIN de la tarjeta (4 a 6 dígitos)'}
                      </span>
                      <input
                        aria-label="PIN de la tarjeta"
                        autoComplete="new-password"
                        className="h-10 w-full rounded-xl border border-border-soft bg-card px-3 font-mono text-sm font-bold tracking-[0.3em] text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:ring-2 focus:ring-primary/15 disabled:opacity-50"
                        disabled={editClearPin}
                        inputMode="numeric"
                        maxLength={6}
                        onChange={(event) =>
                          setEditPin(event.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        pattern="[0-9]*"
                        placeholder={card.hasPin ? 'Dejar vacío para conservar' : 'Opcional'}
                        type="password"
                        value={editPin}
                      />
                    </label>
                    {card.hasPin ? (
                      <label className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
                        <input
                          checked={editClearPin}
                          className="size-3.5 rounded border-border-soft accent-action-primary"
                          onChange={(event) => {
                            setEditClearPin(event.target.checked);
                            if (event.target.checked) setEditPin('');
                          }}
                          type="checkbox"
                        />
                        Quitar PIN guardado
                      </label>
                    ) : null}
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      className={`inline-flex h-11 items-center rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle ${actionMotionClass}`}
                      disabled={savingEditId === card.id}
                      onClick={cancelEdit}
                    >
                      Cancelar
                    </button>
                    <button
                      className={`inline-flex h-11 items-center gap-1.5 rounded-full bg-action-primary px-4 text-xs font-bold text-action-foreground transition hover:bg-action-primary-hover disabled:opacity-60 ${actionMotionClass}`}
                      disabled={savingEditId === card.id}
                      type="submit"
                    >
                      {savingEditId === card.id ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Check className="size-3.5" />
                      )}
                      Guardar
                    </button>
                  </div>
                </form>
              ) : null}
            </article>
          );
        })}
        {canManageCards && !adding ? (
          <button
            type="button"
            aria-expanded={adding}
            onClick={() => {
              setPayrollDay(client.payrollDay ?? '');
              setAdding(true);
              setError('');
            }}
            className="group flex min-h-48 flex-col items-center justify-center gap-3 rounded-panel border-2 border-dashed border-border-strong-ui bg-transparent p-6 text-sm font-semibold text-text-secondary transition-all outline-none hover:border-action-primary hover:bg-primary-soft/50 hover:text-primary focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none"
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-card text-text-primary shadow-soft transition-transform duration-300 group-hover:rotate-90 group-hover:text-primary motion-reduce:transform-none motion-reduce:transition-none">
              <Plus className="size-5" aria-hidden="true" />
            </span>
            <span>Registrar tarjeta</span>
          </button>
        ) : null}

        {canManageCards && adding ? (
          <form
            className="flex flex-col justify-between gap-3.5 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
            onSubmit={(event) => void handleAddCard(event)}
          >
            <div className="space-y-3">
              <label className="block space-y-1.5">
                <span className="block text-[13px] font-semibold text-text-primary">Banco</span>
                <select
                  aria-label="Banco de la tarjeta"
                  autoFocus
                  className={cardFieldClass}
                  onChange={(event) => setBank(event.target.value)}
                  value={bank}
                >
                  {PAYROLL_BANKS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="block text-[13px] font-semibold text-text-primary">
                    Últimos 4 dígitos
                  </span>
                  <input
                    aria-label="Últimos 4 dígitos de la tarjeta"
                    autoComplete="off"
                    className={`${cardFieldClass} font-mono font-bold tracking-[0.2em]`}
                    inputMode="numeric"
                    maxLength={4}
                    onChange={(event) => setLast4(event.target.value.replace(/\D/g, '').slice(0, 4))}
                    pattern="[0-9]*"
                    placeholder="4821"
                    value={last4}
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="block text-[13px] font-semibold text-text-primary">
                    PIN (opcional)
                  </span>
                  <input
                    aria-label="PIN de la tarjeta"
                    autoComplete="new-password"
                    className={`${cardFieldClass} font-mono font-bold tracking-[0.25em]`}
                    inputMode="numeric"
                    maxLength={6}
                    onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    pattern="[0-9]*"
                    placeholder="••••"
                    type="password"
                    value={pin}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="block text-[13px] font-semibold text-text-primary">Marca</span>
                  <select
                    aria-label="Marca de la tarjeta"
                    className={cardFieldClass}
                    onChange={(event) => setBrand(event.target.value)}
                    value={brand}
                  >
                    {CARD_BRAND_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="block text-[13px] font-semibold text-text-primary">
                    Día de cobro
                  </span>
                  <select
                    aria-label="Día de cobro"
                    className={cardFieldClass}
                    onChange={(event) => setPayrollDay(event.target.value)}
                    value={payrollDay}
                  >
                    {PAYROLL_DAY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
                <input
                  checked={inCustody}
                  className="size-4 rounded border-border-soft accent-action-primary"
                  onChange={(event) => setInCustody(event.target.checked)}
                  type="checkbox"
                />
                En custodia
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingCard}
                  onClick={() => {
                    setAdding(false);
                    setError('');
                  }}
                  className="inline-flex h-10 items-center rounded-full px-3 text-sm font-semibold text-text-primary transition hover:bg-surface-subtle disabled:opacity-60"
                >
                  Cancelar
                </button>
                <button
                  className={`inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-foreground shadow-sm shadow-emerald-500/20 hover:bg-action-primary-hover disabled:opacity-60 ${actionMotionClass}`}
                  disabled={savingCard || last4.length !== 4}
                  type="submit"
                >
                  {savingCard ? <Loader2 className="size-4 animate-spin" /> : null}
                  Guardar tarjeta
                </button>
              </div>
            </div>
          </form>
        ) : null}
      </div>

      <CardPinRevealModal
        open={Boolean(revealCard)}
        clientId={client.id}
        clientName={cardholderName}
        card={revealCard}
        onClose={() => setRevealCard(null)}
      />
    </section>
  );
}
