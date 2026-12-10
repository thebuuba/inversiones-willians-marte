'use client';

import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { MessageCircle, Phone, X } from 'lucide-react';
import type { CollectionChannel, CollectionResult } from '@inversiones/shared';
import type { ClientListItem } from '@/lib/api/clients';
import { createCollectionInteraction } from '@/lib/api/collection-interactions';

export function ClientContactModal({
  client,
  onSaved,
}: {
  client: ClientListItem;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState<CollectionChannel>('CALL');
  const [result, setResult] = useState<CollectionResult>('CONTACTED');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const name = `${client.firstName} ${client.lastName}`.trim();
  const digits = client.phone?.replace(/\D/g, '') ?? '';
  const phone = digits.length === 10 ? `1${digits}` : digits;
  const greeting = `¡Saludos, ${client.firstName}! Le contactamos de Inversiones Willians Marte para dar seguimiento a su cuenta. ¿Cómo podemos ayudarle hoy?`;
  const inputClass =
    'mt-2 w-full rounded-xl border border-border-soft bg-card p-3 text-sm text-text-primary focus-visible:outline-primary';

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!notes.trim()) {
      setError('Escribe la información de la gestión.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await createCollectionInteraction({
        clientId: client.id,
        channel,
        result,
        notes: notes.trim(),
      });
      setNotes('');
      onSaved();
      setOpen(false);
    } catch {
      setError('No se pudo guardar la gestión. Tus notas se conservaron; vuelve a intentarlo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!saving) setOpen(value);
      }}
    >
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={`Contactar a ${name}`}
          onClick={(event) => event.stopPropagation()}
          className="inline-flex h-9 items-center gap-2 rounded-xl border border-border-soft px-3 text-xs font-semibold text-text-primary transition hover:bg-surface-muted-ui focus-visible:outline-primary"
        >
          <Phone className="h-4 w-4" aria-hidden="true" /> Contactar
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay
          onClick={(event) => event.stopPropagation()}
          className="fixed inset-0 z-50 bg-black/45"
        />
        <Dialog.Content
          onClick={(event) => event.stopPropagation()}
          className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-border-soft bg-card p-5 font-sans text-text-primary shadow-modal"
        >
          <Dialog.Title className="pr-10 text-lg font-bold">Contactar a {name}</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-text-secondary">
            Comunícate y registra lo conversado en el historial del cliente.
          </Dialog.Description>
          <Dialog.Close
            disabled={saving}
            aria-label="Cerrar contacto"
            className="absolute right-4 top-4 rounded-xl p-2 hover:bg-surface-subtle disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </Dialog.Close>
          {phone ? (
            <div className="my-5 flex flex-wrap gap-3">
              <a
                href={`tel:+${phone}`}
                onClick={() => setChannel('CALL')}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-text-primary px-4 text-sm font-semibold text-text-inverse"
              >
                <Phone className="h-4 w-4" /> Llamar
              </a>
              <a
                href={`https://wa.me/${phone}?text=${encodeURIComponent(greeting)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setChannel('WHATSAPP')}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-primary-border bg-primary-soft px-4 text-sm font-semibold text-primary"
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
            </div>
          ) : (
            <p className="my-5 rounded-xl bg-surface-subtle p-3 text-sm text-text-secondary">
              Sin teléfono registrado.{' '}
              <a
                className="font-semibold text-primary underline"
                href={`/clientes/${client.id}/editar`}
              >
                Agregar teléfono
              </a>
            </p>
          )}
          <form onSubmit={save} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <label className="text-xs font-semibold">
                Canal
                <select
                  className={inputClass}
                  value={channel}
                  onChange={(event) => setChannel(event.target.value as CollectionChannel)}
                >
                  <option value="CALL">Llamada</option>
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="VISIT">Visita</option>
                  <option value="OTHER">Otro</option>
                </select>
              </label>
              <label className="text-xs font-semibold">
                Resultado
                <select
                  className={inputClass}
                  value={result}
                  onChange={(event) => setResult(event.target.value as CollectionResult)}
                >
                  <option value="CONTACTED">Contactado</option>
                  <option value="NO_ANSWER">No respondió</option>
                  <option value="WRONG_NUMBER">Número incorrecto</option>
                  <option value="EXTENSION_REQUEST">Solicita prórroga</option>
                  <option value="DISPUTE">Disputa el monto</option>
                  <option value="REFUSED">Se niega a pagar</option>
                  <option value="OTHER">Otro</option>
                </select>
              </label>
            </div>
            <label className="block text-xs font-semibold">
              Notas de la gestión
              <textarea
                required
                maxLength={2000}
                rows={4}
                className={inputClass}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Información proporcionada por el cliente…"
              />
            </label>
            {error && (
              <p
                role="alert"
                className="rounded-xl bg-state-danger-bg p-3 text-sm text-state-danger"
              >
                {error}
              </p>
            )}
            <button
              disabled={saving}
              className="h-11 w-full rounded-xl bg-text-primary text-sm font-semibold text-text-inverse transition hover:opacity-90 disabled:opacity-50"
              type="submit"
            >
              {saving ? 'Guardando…' : 'Guardar gestión'}
            </button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
