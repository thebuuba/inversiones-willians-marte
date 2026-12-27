import type { PayrollEntryItem, PayrollQueueClient, PayrollRunSummary } from '@inversiones/shared';
import { escapeHtml } from '@/lib/utils';

export type PayrollStatusFilter =
  | 'ALL'
  | 'PENDING_COLLECTION'
  | 'PENDING_CHANGE'
  | 'COMPLETED'
  | 'SKIPPED';

export interface PayrollQueueFilters {
  query?: string;
  statusFilter?: PayrollStatusFilter;
  bankFilter?: string;
  pendingFirst?: boolean;
}

export interface PayrollQueuePreview {
  withdrawn: number;
  appliedTotal: number;
  changeAmount: number;
  exceedsWithdrawn: boolean;
  hasValidPayment: boolean;
}

export const PAYROLL_BANKS = [
  'Banreservas',
  'Popular',
  'BHD',
  'APAP',
  'Scotiabank',
  'Banesco',
  'Otro',
] as const;

export const PAYROLL_DAY_OPTIONS = [
  { value: '', label: 'Sin asignar' },
  { value: '15', label: 'Día 15' },
  { value: '25', label: 'Día 25' },
  { value: '30', label: 'Día 30' },
  { value: '15_30', label: '15 y 30' },
] as const;

export const PAYROLL_STATUS_FILTERS: ReadonlyArray<{
  value: PayrollStatusFilter;
  label: string;
}> = [
  { value: 'ALL', label: 'Todos' },
  { value: 'PENDING_COLLECTION', label: 'Pendientes' },
  { value: 'PENDING_CHANGE', label: 'Sobrante pendiente' },
  { value: 'COMPLETED', label: 'Completados' },
  { value: 'SKIPPED', label: 'No pagaron' },
];

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

export function formatCardLabel(bank?: string | null, last4?: string | null): string {
  const safeBank = bank?.trim() || 'Tarjeta';
  const safeLast4 = digitsOnly(last4 ?? '').slice(-4);
  return safeLast4 ? `${safeBank} · •••• ${safeLast4}` : `${safeBank} · ••••`;
}

export function formatPayrollDay(value?: string | null): string {
  return PAYROLL_DAY_OPTIONS.find((option) => option.value === (value ?? ''))?.label ?? 'Sin asignar';
}

export function sortPayrollQueueAlphabetically<
  T extends Pick<PayrollQueueClient, 'firstName' | 'lastName'>,
>(queue: T[]): T[] {
  return [...queue].sort((left, right) =>
    `${left.firstName} ${left.lastName}`
      .trim()
      .localeCompare(`${right.firstName} ${right.lastName}`.trim(), 'es', {
        sensitivity: 'base',
      }),
  );
}

const PAYROLL_STATUS_PRIORITY: Record<PayrollQueueClient['rowStatus'], number> = {
  PENDING_COLLECTION: 0,
  PENDING_CHANGE: 1,
  COMPLETED: 2,
  SKIPPED: 3,
};

export function sortPayrollQueuePendingFirst<
  T extends Pick<PayrollQueueClient, 'firstName' | 'lastName' | 'rowStatus'>,
>(queue: T[]): T[] {
  return [...queue].sort((left, right) => {
    const priorityDiff =
      (PAYROLL_STATUS_PRIORITY[left.rowStatus] ?? 99) -
      (PAYROLL_STATUS_PRIORITY[right.rowStatus] ?? 99);
    if (priorityDiff !== 0) return priorityDiff;
    return `${left.firstName} ${left.lastName}`
      .trim()
      .localeCompare(`${right.firstName} ${right.lastName}`.trim(), 'es', {
        sensitivity: 'base',
      });
  });
}

export function filterPayrollQueue(
  queue: PayrollQueueClient[],
  filters: PayrollQueueFilters = {},
): PayrollQueueClient[] {
  const statusFilter = filters.statusFilter ?? 'ALL';
  const bankFilter = filters.bankFilter ?? 'ALL';
  const rawQuery = (filters.query ?? '').trim();
  const textQuery = normalizeText(rawQuery);
  const digitQuery = digitsOnly(rawQuery);
  const loanQuery = digitQuery || textQuery;
  const bankQuery = normalizeText(bankFilter);
  const sortQueue = filters.pendingFirst
    ? sortPayrollQueuePendingFirst
    : sortPayrollQueueAlphabetically;

  return sortQueue(
    queue.filter((client) => {
      if (statusFilter !== 'ALL' && client.rowStatus !== statusFilter) return false;

      if (bankFilter !== 'ALL') {
        const hasBank = client.cards.some(
          (card) => normalizeText(card.bank) === bankQuery && card.active !== false,
        );
        if (!hasBank) return false;
      }

      if (!rawQuery) return true;

      const fullName = normalizeText(`${client.firstName} ${client.lastName}`);
      if (fullName.includes(textQuery)) return true;

      if (client.identification && normalizeText(client.identification).includes(textQuery)) {
        return true;
      }

      for (const loan of client.activeLoans) {
        if (String(loan.loanNumber).includes(loanQuery)) return true;
      }

      for (const card of client.cards) {
        if (card.active === false) continue;
        if (digitQuery && digitsOnly(card.last4).includes(digitQuery)) return true;
        if (normalizeText(card.bank).includes(textQuery)) return true;
        if (card.label && normalizeText(card.label).includes(textQuery)) return true;
        const normalizedCard = normalizeText(`${card.bank} ${card.last4}`.replace(/[•*]/g, ''));
        if (normalizedCard.includes(textQuery)) return true;
      }

      return false;
    }),
  );
}

function toCents(value: number): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  return Math.round(numeric * 100);
}

export function computeWithdrawalPreview(
  withdrawnAmount: number,
  loanAmounts: Record<string, number>,
): PayrollQueuePreview {
  const withdrawnCents = toCents(withdrawnAmount);
  const appliedCents = Object.values(loanAmounts).reduce((total, amount) => total + toCents(amount), 0);
  const exceedsWithdrawn = appliedCents > withdrawnCents;
  const changeCents = Math.max(0, withdrawnCents - appliedCents);

  return {
    withdrawn: withdrawnCents / 100,
    appliedTotal: appliedCents / 100,
    changeAmount: changeCents / 100,
    exceedsWithdrawn,
    hasValidPayment: appliedCents > 0 && !exceedsWithdrawn,
  };
}

export function allocatePartialPayrollWithdrawal(
  withdrawnAmount: number,
  loans: Array<{ id: string; dueAmount: number }>,
): Array<{ loanId: string; amount: number }> {
  let remainingCents = toCents(withdrawnAmount);
  const allocations: Array<{ loanId: string; amount: number }> = [];
  if (remainingCents <= 0) return allocations;

  for (const loan of loans) {
    if (remainingCents <= 0) break;
    const dueCents = toCents(loan.dueAmount);
    if (dueCents <= 0) continue;
    const appliedCents = Math.min(remainingCents, dueCents);
    if (appliedCents <= 0) continue;
    allocations.push({ loanId: loan.id, amount: appliedCents / 100 });
    remainingCents -= appliedCents;
  }

  return allocations;
}

export interface PayrollReconciliation {
  expectedTotal: number;
  coveredTotal: number;
  extraTotal: number;
  appliedTotal: number;
  externalTotal: number;
  withdrawnTotal: number;
  pendingChangeTotal: number;
  deliveredChangeTotal: number;
  cashOnHand: number;
  progressPct: number;
  totalClientsCount: number;
  processedClientsCount: number;
  skippedClientsCount: number;
  pendingClientsCount: number;
  pendingChangeClientsCount: number;
  missingCardsCount: number;
  readyToClose: boolean;
}

export function computePayrollReconciliation(
  queue: PayrollQueueClient[],
  summary?: {
    totalWithdrawn?: number;
    totalApplied?: number;
    totalChangePending?: number;
    totalChangeDelivered?: number;
  } | null,
): PayrollReconciliation {
  let expectedCents = 0;
  let coveredCents = 0;
  let extraCents = 0;
  let appliedCents = 0;
  let externalCents = 0;
  let withdrawnCents = 0;
  let pendingChangeCents = 0;
  let deliveredChangeCents = 0;

  if (queue.length > 0) {
    for (const client of queue) {
      const clientApplied = toCents(client.appliedInRun);
      appliedCents += clientApplied;
      externalCents += toCents(client.externalAppliedInRun);
      withdrawnCents += toCents(client.withdrawnInRun);
      pendingChangeCents += toCents(client.pendingChangeInRun);
      deliveredChangeCents += toCents(client.deliveredChangeInRun);

      if (client.rowStatus === 'SKIPPED') continue;

      const clientExpected = toCents(client.expectedTotal);
      expectedCents += clientExpected;
      coveredCents += Math.min(clientApplied, clientExpected);
      extraCents += Math.max(clientApplied - clientExpected, 0);
    }
  } else if (summary) {
    withdrawnCents = toCents(summary.totalWithdrawn ?? 0);
    appliedCents = toCents(summary.totalApplied ?? 0);
    pendingChangeCents = toCents(summary.totalChangePending ?? 0);
    deliveredChangeCents = toCents(summary.totalChangeDelivered ?? 0);
  }

  const expectedTotal = expectedCents / 100;
  const coveredTotal = coveredCents / 100;
  const extraTotal = extraCents / 100;
  const appliedTotal = appliedCents / 100;
  const externalTotal = externalCents / 100;
  const withdrawnTotal = withdrawnCents / 100;
  const pendingChangeTotal = pendingChangeCents / 100;
  const deliveredChangeTotal = deliveredChangeCents / 100;
  const cashOnHand = Math.max(0, Math.round(withdrawnCents - deliveredChangeCents)) / 100;
  const progressPct = expectedCents > 0 ? Math.floor((coveredCents / expectedCents) * 100) : 0;
  const totalClientsCount = queue.length;
  const pendingClientsCount = queue.filter(
    (client) => client.rowStatus === 'PENDING_COLLECTION',
  ).length;
  const pendingChangeClientsCount = queue.filter(
    (client) => client.rowStatus === 'PENDING_CHANGE',
  ).length;
  const processedClientsCount = queue.filter(
    (client) => client.rowStatus === 'COMPLETED' || client.rowStatus === 'PENDING_CHANGE',
  ).length;
  const skippedClientsCount = queue.filter((client) => client.rowStatus === 'SKIPPED').length;
  const missingCardsCount = queue.filter(
    (client) =>
      client.rowStatus !== 'SKIPPED' &&
      client.cards.filter((card) => card.active !== false).length === 0,
  ).length;
  const readyToClose = pendingClientsCount === 0 && pendingChangeClientsCount === 0;

  return {
    expectedTotal,
    coveredTotal,
    extraTotal,
    appliedTotal,
    externalTotal,
    withdrawnTotal,
    pendingChangeTotal,
    deliveredChangeTotal,
    cashOnHand,
    progressPct,
    totalClientsCount,
    processedClientsCount,
    skippedClientsCount,
    pendingClientsCount,
    pendingChangeClientsCount,
    missingCardsCount,
    readyToClose,
  };
}

function formatReceiptMoney(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `RD$ ${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatReceiptDate(value?: string | null): string {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function receiptShell(title: string, companyName: string, body: string): string {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #ffffff;
    color: #000000;
    font-family: "Courier New", ui-monospace, monospace;
    font-size: 12px;
    line-height: 1.45;
  }
  .receipt { width: 300px; margin: 0 auto; padding: 18px 16px 22px; }
  .center { text-align: center; }
  .company { font-size: 15px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
  .muted { color: #000000; opacity: 0.7; font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; }
  h1 { margin: 8px 0 2px; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; }
  .rule { border-top: 1px dashed #000000; margin: 12px 0; }
  .row { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; }
  .row .label { opacity: 0.75; }
  .row .value { font-weight: 700; text-align: right; word-break: break-word; }
  .total { font-size: 14px; }
  .footer { margin-top: 14px; font-size: 10px; text-align: center; opacity: 0.8; }
</style>
</head>
<body>
  <main class="receipt">
    <div class="center">
      <div class="company">${escapeHtml(companyName)}</div>
      <div class="muted">Comprobante de caja</div>
    </div>
    ${body}
  </main>
</body>
</html>`;
}

export function buildPayrollHandoverPrintHtml(
  entry: PayrollEntryItem,
  companyName = 'Inversiones Willians Marte',
): string {
  const card = formatCardLabel(entry.bankSnapshot, entry.cardLast4Snapshot);
  const body = `
    <h1 class="center">Comprobante de Retiro y Sobrante</h1>
    <div class="rule"></div>
    <div class="row"><span class="label">Cliente</span><span class="value">${escapeHtml(entry.clientName)}</span></div>
    <div class="row"><span class="label">Tarjeta</span><span class="value">${escapeHtml(card)}</span></div>
    <div class="row"><span class="label">Retirado del cajero</span><span class="value">${escapeHtml(formatReceiptMoney(entry.withdrawnAmount))}</span></div>
    <div class="row"><span class="label">Aplicado a préstamos</span><span class="value">${escapeHtml(formatReceiptMoney(entry.appliedTotal))}</span></div>
    <div class="row total"><span class="label">Sobrante entregado</span><span class="value">${escapeHtml(formatReceiptMoney(entry.changeAmount))}</span></div>
    <div class="rule"></div>
    <div class="row"><span class="label">Fecha / Hora</span><span class="value">${escapeHtml(formatReceiptDate(entry.deliveredAt ?? entry.withdrawnDate))}</span></div>
    <div class="row"><span class="label">Entregado por</span><span class="value">${escapeHtml(entry.deliveredByName?.trim() || '—')}</span></div>
    <div class="footer">Salida de caja registrada · Gracias por su preferencia</div>`;
  return receiptShell('Comprobante de Retiro y Sobrante', companyName, body);
}

export function buildPayrollSheetPrintHtml(
  run: PayrollRunSummary,
  queue: PayrollQueueClient[],
  companyName = 'Inversiones Willians Marte',
): string {
  const rows = sortPayrollQueueAlphabetically(queue)
    .map((client, index) => {
      const skipped = client.rowStatus === 'SKIPPED';
      const card = client.cards.length
        ? formatCardLabel(client.cards[0].bank, client.cards[0].last4)
        : 'Sin tarjeta';
      const rowStyle = skipped ? ' style="text-decoration: line-through; opacity: 0.65;"' : '';
      const amountCell = skipped
        ? '<td style="text-align:right; padding:4px 2px;">No pagó</td>'
        : '';
      return `<tr${rowStyle}>
        <td style="padding:4px 2px; font-weight:700;">${index + 1}</td>
        <td>${escapeHtml(`${client.firstName} ${client.lastName}`)}</td>
        <td>${escapeHtml(card)}</td>
        ${
          skipped
            ? `${amountCell}${amountCell}${amountCell}`
            : `<td style="text-align:right; padding:4px 2px;">${escapeHtml(
                formatReceiptMoney(client.withdrawnInRun),
              )}</td>
        <td style="text-align:right; padding:4px 2px;">${escapeHtml(
          formatReceiptMoney(client.appliedInRun),
        )}</td>
        <td style="text-align:right; padding:4px 2px;">${escapeHtml(
          formatReceiptMoney(client.pendingChangeInRun),
        )}</td>`
        }
      </tr>`;
    })
    .join('');
  const body = `
    <h1 class="center">${escapeHtml(run.title)}</h1>
    <div class="row"><span class="label">Jornada</span><span class="value">${escapeHtml(run.status === 'OPEN' ? 'Abierta' : 'Cerrada')}</span></div>
    <div class="row"><span class="label">Retirado</span><span class="value">${escapeHtml(formatReceiptMoney(run.totalWithdrawn))}</span></div>
    <div class="row"><span class="label">Cobrado</span><span class="value">${escapeHtml(formatReceiptMoney(run.totalApplied))}</span></div>
    <div class="row"><span class="label">Sobrantes pendientes</span><span class="value">${escapeHtml(formatReceiptMoney(run.pendingChangeTotal))}</span></div>
    <div class="rule"></div>
    <table style="width:100%; border-collapse:collapse; font-size:10px;">
      <thead>
        <tr>
          <th style="text-align:left; border-bottom:1px solid #000; padding:4px 2px;">#</th>
          <th style="text-align:left; border-bottom:1px solid #000; padding:4px 2px;">Cliente</th>
          <th style="text-align:left; border-bottom:1px solid #000; padding:4px 2px;">Tarjeta</th>
          <th style="text-align:right; border-bottom:1px solid #000; padding:4px 2px;">Retirado</th>
          <th style="text-align:right; border-bottom:1px solid #000; padding:4px 2px;">Cobrado</th>
          <th style="text-align:right; border-bottom:1px solid #000; padding:4px 2px;">Sobrante</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="footer">Hoja de jornada de nómina · ${escapeHtml(formatReceiptDate(new Date().toISOString()))}</div>`;
  return receiptShell(run.title, companyName, body);
}
