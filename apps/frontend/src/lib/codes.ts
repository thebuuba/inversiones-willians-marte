export function buildReceiptPdfFilename(
  prefix: string,
  personName: string | null | undefined,
  code: string,
): string {
  const sanitize = (value: string): string => value
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  const safeName = sanitize(personName ?? '');
  const safeCode = sanitize(code) || '0';
  return safeName ? `${prefix}_${safeName}_${safeCode}.pdf` : `${prefix}_${safeCode}.pdf`;
}

function toPositiveInt(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const numeric = typeof value === 'string' ? Number(value.replace(/\D/g, '')) : Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return Math.trunc(numeric);
}

function shortNumericFallback(id?: string | null): string {
  if (!id) return '1';
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) % 9999;
  }
  return String(Math.max(1, hash));
}

/**
 * Simple sequential loan number without dashes or padding: `1`, `48`, `1250`.
 */
export function formatLoanCode(loanNumber: number | string | null | undefined): string {
  const numeric = toPositiveInt(loanNumber);
  return numeric ? String(numeric) : '0';
}

/**
 * Simple sequential disbursement receipt number: `1`, `48`.
 */
export function formatLoanDisbursementReceiptCode(receiptNumber: number | string | null | undefined): string {
  const numeric = toPositiveInt(receiptNumber);
  return numeric ? String(numeric) : '0';
}

/**
 * Computes the 1-based chronological sequence number of a payment within its loan.
 */
export function getLoanPaymentSequence(
  payments: ReadonlyArray<{ id: string; paymentDate: string }>,
  paymentId: string,
): number | undefined {
  if (!payments.length) return undefined;
  const ordered = [...payments].sort((a, b) => {
    const byDate = a.paymentDate.localeCompare(b.paymentDate);
    if (byDate !== 0) return byDate;
    return a.id.localeCompare(b.id);
  });
  const index = ordered.findIndex((item) => item.id === paymentId);
  return index >= 0 ? index + 1 : undefined;
}

/**
 * Simple sequential loan payment receipt number without dashes: `1`, `2`, `12`.
 * Never exposes a raw UUID.
 */
export function formatLoanPaymentReceiptCode(
  _loanNumber: number | string | null | undefined,
  paymentSequence?: number | null,
  fallbackId?: string | null,
): string {
  const seq = toPositiveInt(paymentSequence);
  if (seq) return String(seq);
  return shortNumericFallback(fallbackId);
}

/**
 * Simple sequential investor number without dashes: `INV-0006` -> `6`, `INV-0122` -> `122`.
 */
export function formatInvestorCode(code?: string | null): string {
  const raw = code?.trim() ?? '';
  if (!raw) return '—';
  const match = raw.match(/^INV-0*(\d+)$/i);
  if (match) return String(Number(match[1]));
  const numeric = toPositiveInt(raw);
  return numeric ? String(numeric) : raw;
}

/**
 * Simple sequential investment number without dashes: `INV-0122-01` -> `1`, `INV-0006-02` -> `2`.
 */
export function formatInvestmentCode(code?: string | null): string {
  const raw = code?.trim() ?? '';
  if (!raw) return '—';
  const investmentMatch = raw.match(/^INV-0*(\d+)-0*(\d+)$/i);
  if (investmentMatch) return String(Math.max(1, Number(investmentMatch[2])));
  return formatInvestorCode(raw);
}

/**
 * Simple sequential investor payment receipt number without dashes: `1`, `45`, `1200`.
 */
export function formatInvestorReceiptCode(receiptNumber: number | string | null | undefined): string {
  const numeric = toPositiveInt(receiptNumber);
  return numeric ? String(numeric) : '0';
}
