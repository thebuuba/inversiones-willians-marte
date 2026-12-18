import type { ClientCard } from '@inversiones/database';
import type { ClientCardSummary } from '@inversiones/shared';

/** Public card fields only: ciphertext must never cross the API boundary. */
export function serializeClientCard(card: ClientCard): ClientCardSummary {
  return {
    id: card.id,
    clientId: card.clientId,
    bank: card.bank,
    last4: card.last4,
    label: card.label,
    storageLocation: card.storageLocation ?? null,
    hasPin: Boolean(card.encryptedPin),
    inCustody: card.inCustody,
    active: card.active,
    createdAt: card.createdAt.toISOString(),
  };
}
