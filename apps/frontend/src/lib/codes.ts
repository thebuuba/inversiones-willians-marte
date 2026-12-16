function padSequence(value: number, minDigits = 3): string {
  const safe = Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
  return String(safe).padStart(minDigits, '0');
}

function shortNumericFallback(id?: string | null): string {
  if (!id) return '01';
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) % 9999;
  }
  return String(Math.max(1, hash)).padStart(4, '0');
}

/**
 * Simple loan code: `PR-048` (or `PR-1000` for 4+ digits).
 */
export function formatLoanCode(loanNumber: number | string | null | undefined): string {
  const numeric = typeof loanNumber === 'string' ? Number(loanNumber.replace(/\D/g, '')) : Number(loanNumber);
  if (!Number.isFinite(numeric) || numeric <= 0) return 'PR-000';
  return `PR-${padSequence(numeric, 3)}`;
}

/**
 * Simple loan disbursement receipt code: `RD-048`.
 */
export function formatLoanDisbursementReceiptCode(receiptNumber: number | string | null | undefined): string {
  const numeric =
    typeof receiptNumber === 'string' ? Number(receiptNumber.replace(/\D/g, '')) : Number(receiptNumber);
  if (!Number.isFinite(numeric) || numeric <= 0) return 'RD-000';
  return `RD-${padSequence(numeric, 3)}`;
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
 * Simple loan payment receipt code: `RP-048-01` (loan 48, payment #1).
 * Never exposes a raw UUID.
 */
export function formatLoanPaymentReceiptCode(
  loanNumber: number | string | null | undefined,
  paymentSequence?: number | null,
  fallbackId?: string | null,
): string {
  const numericLoan =
    typeof loanNumber === 'string' ? Number(loanNumber.replace(/\D/g, '')) : Number(loanNumber);
  const loanPart = Number.isFinite(numericLoan) && numericLoan > 0 ? padSequence(numericLoan, 3) : '000';
  if (paymentSequence && Number.isFinite(paymentSequence) && paymentSequence > 0) {
    return `RP-${loanPart}-${padSequence(paymentSequence, 2)}`;
  }
  return `RP-${loanPart}-${shortNumericFallback(fallbackId)}`;
}

/**
 * Simple investor code: `INV-0006` -> `INV-006`, `INV-0122` -> `INV-122`.
 */
export function formatInvestorCode(code?: string | null): string {
  const raw = code?.trim() ?? '';
  if (!raw) return '—';
  const match = raw.match(/^INV-0*(\d+)$/i);
  if (!match) return raw;
  return `INV-${padSequence(Number(match[1]), 3)}`;
}

/**
 * Simple investment code: `INV-0122-01` -> `INV-122-1`, `INV-0006-02` -> `INV-006-2`.
 */
export function formatInvestmentCode(code?: string | null): string {
  const raw = code?.trim() ?? '';
  if (!raw) return '—';
  const investmentMatch = raw.match(/^INV-0*(\d+)-0*(\d+)$/i);
  if (investmentMatch) {
    const investorPart = padSequence(Number(investmentMatch[1]), 3);
    const seqPart = String(Math.max(1, Number(investmentMatch[2])));
    return `INV-${investorPart}-${seqPart}`;
  }
  return formatInvestorCode(raw);
}

/**
 * Simple investor payment receipt code: `RI-001`.
 */
export function formatInvestorReceiptCode(receiptNumber: number | string | null | undefined): string {
  const numeric =
    typeof receiptNumber === 'string' ? Number(receiptNumber.replace(/\D/g, '')) : Number(receiptNumber);
  if (!Number.isFinite(numeric) || numeric <= 0) return 'RI-000';
  return `RI-${padSequence(numeric, 3)}`;
}
