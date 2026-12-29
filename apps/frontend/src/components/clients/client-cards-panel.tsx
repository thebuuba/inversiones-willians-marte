'use client';

import { useState } from 'react';
import { addClientCard, removeClientCard, updateClientCard } from '@/lib/api/clients';
import { usePermissions } from '@/lib/use-permissions';
import {
  invalidateAfterClientMutation,
  invalidateAfterPayrollMutation,
} from '@/lib/cache-invalidation';
import { PAYROLL_BANKS } from '@/components/payroll/payroll.helpers';
import { CardPinRevealModal } from './card-pin-reveal-modal';
import type {
  ClientCardSummary,
  ClientDetail,
  UpdateClientCardDto,
} from '@inversiones/shared';
import { Check, CreditCard, KeyRound, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';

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
        inCustody,
        pin: cleanPin || undefined,
      });
      onClientChange({ cards: [...(client.cards ?? []), card] });
      invalidateAfterClientMutation(client.id);
      invalidateAfterPayrollMutation();
      setLast4('');
      setPin('');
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
      className={
        embedded
          ? 'p-6'
          : 'rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <CreditCard className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
              Tarjetas de cobro
            </h2>
            <p className="mt-0.5 text-xs text-text-muted">
              Solo se guardan los últimos 4 dígitos. El PIN se guarda cifrado y solo puede verse con
              el PIN especial del personal.
            </p>
          </div>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-xs font-semibold text-state-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-4 space-y-2.5">
        {cards.length === 0 ? (
          <span className="block text-xs text-text-muted">Sin tarjetas registradas.</span>
        ) : (
          cards.map((card) => {
            const isEditing = editingCardId === card.id;
            return (
              <div
                key={card.id}
                className="rounded-2xl border border-border-soft bg-surface-subtle/60 p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-text-primary tabular-nums">
                    <CreditCard className="size-3.5 text-text-muted" aria-hidden="true" />
                    {card.bank} · •••• {card.last4}
                  </span>
                  {card.inCustody ? (
                    <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
                      En custodia
                    </span>
                  ) : null}
                  {card.hasPin ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-state-success-bg px-2 py-0.5 text-xs font-semibold text-state-success">
                      <KeyRound className="size-3" aria-hidden="true" />
                      PIN guardado
                    </span>
                  ) : null}
                  <div className="ml-auto flex items-center gap-1">
                    {canRevealPin && card.hasPin ? (
                      <button
                        type="button"
                        onClick={() => {
                          setRevealCard(card);
                          setError('');
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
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
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition ${
                        isEditing
                          ? 'bg-primary text-text-inverse'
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
                          className="rounded-full bg-state-danger-bg px-2.5 py-1 text-xs font-bold text-state-danger transition hover:bg-state-danger hover:text-text-inverse disabled:opacity-60"
                          disabled={removingId === card.id}
                          onClick={() => void handleRemoveCard(card.id)}
                        >
                          {removingId === card.id ? 'Quitando…' : 'Quitar'}
                        </button>
                        <button
                          type="button"
                          aria-label="Cancelar quitar tarjeta"
                          className="rounded-full bg-card p-1.5 text-text-muted transition hover:text-text-primary"
                          onClick={() => setConfirmRemoveId(null)}
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Quitar tarjeta ${card.bank} terminada en ${card.last4}`}
                        className="rounded-full p-1.5 text-text-muted transition hover:bg-state-danger-bg hover:text-state-danger"
                        onClick={() => setConfirmRemoveId(card.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    ))}
                  </div>
                </div>

                {isEditing ? (
                  <form
                    className="mt-3 grid gap-3 border-t border-border-soft pt-3 sm:grid-cols-[1fr_auto] sm:items-end"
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
                            className="size-3.5 rounded border-border-soft accent-primary"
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
                        className="inline-flex h-10 items-center rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
                        disabled={savingEditId === card.id}
                        onClick={cancelEdit}
                      >
                        Cancelar
                      </button>
                      <button
                        className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-text-inverse transition hover:bg-primary-hover disabled:opacity-60"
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
              </div>
            );
          })
        )}
        {canManageCards && (
        <button
          type="button"
          aria-expanded={adding}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
          onClick={() => {
            setAdding((current) => !current);
            setError('');
          }}
        >
          {adding ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
          {adding ? 'Cancelar' : 'Agregar tarjeta'}
        </button>
        )}
      </div>

      {canManageCards && adding ? (
        <form
          className="mt-4 space-y-3 rounded-2xl border border-border-soft bg-surface-subtle/40 p-4"
          onSubmit={(event) => void handleAddCard(event)}
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1.5 text-xs font-semibold text-text-secondary">
              <span>Banco</span>
              <select
                aria-label="Banco de la tarjeta"
                className="h-10 w-full rounded-xl border border-border-soft bg-card px-3 text-sm font-medium text-text-primary outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-primary/15"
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
            <label className="space-y-1.5 text-xs font-semibold text-text-secondary">
              <span>Últimos 4</span>
              <input
                aria-label="Últimos 4 dígitos de la tarjeta"
                autoComplete="off"
                className="h-10 w-full rounded-xl border border-border-soft bg-card px-3 font-mono text-sm font-bold tracking-[0.2em] text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:ring-2 focus:ring-primary/15"
                inputMode="numeric"
                maxLength={4}
                onChange={(event) => setLast4(event.target.value.replace(/\D/g, '').slice(0, 4))}
                pattern="[0-9]*"
                placeholder="4821"
                value={last4}
              />
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-text-secondary">
              <span>PIN de la tarjeta (opcional, 4 a 6 dígitos)</span>
              <input
                aria-label="PIN de la tarjeta"
                autoComplete="new-password"
                className="h-10 w-full rounded-xl border border-border-soft bg-card px-3 font-mono text-sm font-bold tracking-[0.3em] text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:ring-2 focus:ring-primary/15"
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
          <p className="text-xs font-medium text-text-muted">
            El PIN se guarda cifrado y solo puede verse con el PIN especial del personal.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
              <input
                checked={inCustody}
                className="size-4 rounded border-border-soft accent-primary"
                onChange={(event) => setInCustody(event.target.checked)}
                type="checkbox"
              />
              En custodia
            </label>
            <button
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-text-inverse transition hover:bg-primary-hover disabled:opacity-60"
              disabled={savingCard || last4.length !== 4}
              type="submit"
            >
              {savingCard ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
              Guardar
            </button>
          </div>
        </form>
      ) : null}

      <CardPinRevealModal
        open={Boolean(revealCard)}
        clientId={client.id}
        clientName={`${client.firstName} ${client.lastName}`.trim()}
        card={revealCard}
        onClose={() => setRevealCard(null)}
      />
    </section>
  );
}
