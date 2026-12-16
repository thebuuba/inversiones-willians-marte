import type { Client, CreateClientDto, LoanRequestItem } from '@inversiones/shared';

export function normalizeDigits(value?: string | null): string {
  return (value ?? '').replace(/\D/g, '');
}

export function normalizeText(value?: string | null): string {
  return (value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function splitApplicantName(
  firstName?: string | null,
  lastName?: string | null,
): { firstName: string; lastName: string } {
  const first = firstName?.trim() ?? '';
  const last = lastName?.trim() ?? '';
  if (first.length >= 2 && last.length >= 2) return { firstName: first, lastName: last };

  const tokens = [first, last].join(' ').trim().split(/\s+/).filter(Boolean);
  const givenName = tokens[0] ?? 'Cliente';
  const familyName = tokens.length > 1
    ? tokens.slice(1).join(' ')
    : tokens.length ? 'Cliente' : 'Solicitud';
  return {
    firstName: givenName.length >= 2 ? givenName : `${givenName}.`,
    lastName: familyName.length >= 2 ? familyName : `${familyName}.`,
  };
}

export function findMatchingClient(
  clients: Client[],
  request: Pick<LoanRequestItem, 'firstName' | 'lastName' | 'identification' | 'phone'>,
): Client | undefined {
  const identification = normalizeDigits(request.identification);
  if (identification.length >= 5) {
    const match = clients.find((client) => normalizeDigits(client.identification) === identification);
    if (match) return match;
  }

  const name = normalizeText([request.firstName, request.lastName].filter(Boolean).join(' '));
  if (!name) return undefined;
  const matches = clients.filter((client) => {
    const clientIdentification = normalizeDigits(client.identification);
    return (
      normalizeText([client.firstName, client.lastName].filter(Boolean).join(' ')) === name &&
      !(identification && clientIdentification && identification !== clientIdentification)
    );
  });
  const phone = normalizeDigits(request.phone);
  if (phone.length >= 7) {
    const match = matches.find((client) => normalizeDigits(client.phone) === phone);
    if (match) return match;
  }
  return matches[0];
}

export function buildClientPayloadFromRequest(request: LoanRequestItem): CreateClientDto {
  return {
    ...splitApplicantName(request.firstName, request.lastName),
    ...(request.identification?.trim() ? { identification: request.identification.trim() } : {}),
    ...(request.phone?.trim() ? { phone: request.phone.trim() } : {}),
    ...(request.reference?.trim() ? { referenceName: request.reference.trim() } : {}),
    ...(request.description?.trim() ? { notes: request.description.trim() } : {}),
  };
}

export function sanitizeInitialLoanAmount(raw?: string | null): string {
  const value = (raw ?? '').replace(/[,\s]/g, '');
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return '';
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? value : '';
}

export function buildNewLoanHrefFromRequest(
  clientId: number,
  request: Pick<LoanRequestItem, 'id' | 'amount' | 'description'>,
): string {
  const params = new URLSearchParams({ cliente: String(clientId), solicitud: request.id });
  const amount = Number(request.amount);
  if (Number.isFinite(amount) && amount > 0) params.set('monto', String(amount));
  const purpose = request.description?.trim().slice(0, 240);
  if (purpose) params.set('proposito', purpose);
  return `/prestamos/nuevo?${params.toString()}`;
}
