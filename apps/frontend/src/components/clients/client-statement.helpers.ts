import type { ClientDetail } from '@inversiones/shared';
import type { Payment } from '@/lib/api/payments';
import { formatDop } from '@/lib/currency';
import { escapeHtml } from '@/lib/utils';
import { getLoanFrequencyLabel, getLoanTypeLabel } from '@/lib/loan-type';
import {
  formatClientCedula,
  formatClientPhone,
  getLoanInstallmentsDisplay,
  isSettledClientLoan,
  sortClientLoansChronologically,
} from './client-detail.helpers';

export interface ClientStatementCompany {
  name: string;
  taxId?: string | null;
  phone?: string | null;
  address?: string | null;
}

export interface ClientStatementOptions {
  includeSettled?: boolean;
  includePayments?: boolean;
  issuedAt?: Date;
}

export interface ClientStatementData {
  client: ClientDetail;
  payments: Payment[];
  company: ClientStatementCompany;
  options?: ClientStatementOptions;
}

export interface ClientStatementSummary {
  includedLoansCount: number;
  activeLoansCount: number;
  settledLoansCount: number;
  totalPrincipal: number;
  totalContract: number;
  totalPaid: number;
  totalBalance: number;
  recoveryPct: number;
  overdueInstallmentsCount: number;
  overdueAmount: number;
  nextDueDate: string | null;
  nextDueAmount: number;
  includedPaymentsCount: number;
  includedPaymentsTotal: number;
  overallStatus: 'AL_DIA' | 'CON_ATRASO' | 'SALDADO' | 'SIN_PRESTAMOS';
}

type Loan = ClientDetail['loans'][number];
type ScheduleRow = NonNullable<Loan['schedule']>[number];
interface PendingInstallment {
  loan: Loan;
  row: ScheduleRow;
  remaining: number;
  overdue: boolean;
}

const TIME_ZONE = 'America/Santo_Domingo';
const DAY_MS = 86_400_000;
const STATUS_LABELS: Record<ClientStatementSummary['overallStatus'], string> = {
  AL_DIA: 'Al día',
  CON_ATRASO: 'Con atraso',
  SALDADO: 'Saldado',
  SIN_PRESTAMOS: 'Sin préstamos',
};
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const money = (value: number) =>
  escapeHtml(`${value < 0 ? '−' : ''}${formatDop(Math.abs(value), { decimals: 2 })}`);
const text = (value?: string | number | null) => escapeHtml(String(value ?? '—'));

// Schedule dates are calendar dates; converting their midnight UTC to local time
// would incorrectly move a Dominican installment to the previous day.
function calendarDay(value: string): string {
  return value.slice(0, 10);
}

function localDay(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function displayDate(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(`${calendarDay(value)}T12:00:00-04:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('es-DO', {
    timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric',
  });
}

function issuedTimestamp(date: Date): string {
  return date.toLocaleString('es-DO', {
    timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
}

function daysUntil(value: string, today: string): number {
  return (Date.parse(calendarDay(value)) - Date.parse(today)) / DAY_MS;
}

function paymentMethod(value?: string): string {
  switch (value?.trim().toUpperCase()) {
    case 'TRANSFER': case 'BANK_TRANSFER': return 'Transferencia';
    case 'CARD': return 'Tarjeta';
    case 'CHEQUE': return 'Cheque';
    default: return 'Efectivo';
  }
}

function prepareStatement(data: ClientStatementData) {
  const issuedAt = data.options?.issuedAt ?? new Date();
  const today = localDay(issuedAt);
  const hasActive = data.client.loans.some((loan) => !isSettledClientLoan(loan));
  const includeSettled = typeof data.options?.includeSettled === 'boolean'
    ? data.options.includeSettled : !hasActive;
  const loans = sortClientLoansChronologically(data.client.loans)
    .filter((loan) => includeSettled || !isSettledClientLoan(loan));
  const loanById = new Map(loans.map((loan) => [loan.id, loan]));
  const payments = data.payments.filter((payment) => loanById.has(payment.loanId))
    .sort((a, b) => Date.parse(b.paymentDate) - Date.parse(a.paymentDate));
  const pending: PendingInstallment[] = loans.filter((loan) => !isSettledClientLoan(loan))
    .flatMap((loan) => (loan.schedule ?? [])
      .filter((row) => row.status !== 'PAID' && row.status !== 'CANCELLED')
      .map((row) => ({
        loan, row, remaining: roundMoney(Math.max(0, row.amount - (row.paidAmount ?? 0))),
        overdue: row.status === 'OVERDUE' || calendarDay(row.dueDate) < today,
      })))
    .sort((a, b) => Number(b.overdue) - Number(a.overdue)
      || calendarDay(a.row.dueDate).localeCompare(calendarDay(b.row.dueDate))
      || a.loan.loanNumber - b.loan.loanNumber);
  const overdue = pending.filter((item) => item.overdue);
  const upcoming = pending.filter((item) => !item.overdue);
  const sumLoans = (get: (loan: Loan) => number) => roundMoney(loans.reduce((sum, loan) => sum + get(loan), 0));
  const totalPrincipal = sumLoans((loan) => loan.principal);
  const totalContract = sumLoans((loan) => loan.totalAmount);
  const totalPaid = sumLoans((loan) => Math.max(0, loan.totalAmount - loan.balance));
  const totalBalance = sumLoans((loan) => loan.balance);
  const settledLoansCount = loans.filter(isSettledClientLoan).length;
  const summary: ClientStatementSummary = {
    includedLoansCount: loans.length,
    activeLoansCount: loans.length - settledLoansCount,
    settledLoansCount,
    totalPrincipal, totalContract, totalPaid, totalBalance,
    recoveryPct: totalContract > 0 ? roundMoney(totalPaid / totalContract * 100) : 0,
    overdueInstallmentsCount: overdue.length,
    overdueAmount: roundMoney(overdue.reduce((sum, item) => sum + item.remaining, 0)),
    nextDueDate: upcoming[0]?.row.dueDate ?? null,
    nextDueAmount: upcoming[0]?.remaining ?? 0,
    includedPaymentsCount: payments.length,
    includedPaymentsTotal: roundMoney(payments.reduce((sum, payment) => sum + payment.amount, 0)),
    overallStatus: loans.length === 0 ? 'SIN_PRESTAMOS' : overdue.length > 0 ? 'CON_ATRASO'
      : settledLoansCount === loans.length || totalBalance <= 0 ? 'SALDADO' : 'AL_DIA',
  };
  return { loans, payments, loanById, pending, overdue, upcoming, summary, today, issuedAt,
    includePayments: data.options?.includePayments !== false };
}

type Statement = ReturnType<typeof prepareStatement>;

function loanStatus(loan: Loan, statement: Statement): string {
  if (isSettledClientLoan(loan) || loan.balance <= 0) return 'Saldado';
  if (loan.interestType !== 'INDEFINITE' && loan.endDate && calendarDay(loan.endDate) < statement.today) return 'Vencido';
  const rows = statement.pending.filter((item) => item.loan.id === loan.id);
  if (rows.some((item) => item.overdue) || loan.status === 'OVERDUE') return 'Atrasado';
  if (rows.some((item) => daysUntil(item.row.dueDate, statement.today) <= 5)) return 'Próximo';
  return 'A tiempo';
}

function installmentStatus(item: PendingInstallment, today: string): string {
  if (item.overdue) return 'Vencida';
  if (item.row.status === 'PARTIAL' || (item.row.paidAmount ?? 0) > 0) return 'Parcial';
  return daysUntil(item.row.dueDate, today) <= 5 ? 'Próxima' : 'Pendiente';
}

function badge(label: string): string {
  const tone = ['Vencido', 'Vencida', 'Con atraso'].includes(label) ? 'danger'
    : label === 'Atrasado' ? 'warning' : ['Saldado', 'Sin préstamos'].includes(label) ? 'neutral' : 'success';
  return `<span class="badge ${tone}">${text(label)}</span>`;
}

function companyMeta(company: ClientStatementCompany): string {
  return [company.taxId ? `RNC: ${company.taxId}` : null, company.phone, company.address]
    .filter(Boolean).map((value) => text(value)).join(' · ');
}

function clientName(client: ClientDetail): string {
  return `${client.firstName} ${client.lastName}`.trim();
}

function installmentsLabel(loan: Loan, statement: Statement): string {
  // This helper only needs a calendar day for its display calculation.
  return getLoanInstallmentsDisplay(loan, new Date(`${statement.today}T12:00:00Z`)).label;
}

function paid(loan: Loan): number {
  return roundMoney(Math.max(0, loan.totalAmount - loan.balance));
}

export function summarizeClientStatement(data: ClientStatementData): ClientStatementSummary {
  return prepareStatement(data).summary;
}

const LETTER_CSS = `
@page { size: letter portrait; margin: 12mm; }
* { box-sizing: border-box; }
body { margin: 0; background: #ffffff; color: #201f36; font: 11px/1.5 'Plus Jakarta Sans', Arial, sans-serif; font-variant-numeric: tabular-nums; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
:root { --iwm-radius-card: 1.925rem; --shadow-card: 0 1px 2px rgba(42,38,72,.04), 0 8px 24px -12px rgba(42,38,72,.12); }
.document { width: 100%; }
.accent-bar { height: 4px; background: linear-gradient(90deg, #0b8250 0%, #10b981 60%, #5b4ee6 100%); margin-bottom: 22px; }
.header, .brand { display: flex; align-items: center; gap: 12px; }
.header { justify-content: space-between; margin-bottom: 22px; }
.monogram { border-radius: 14px; background: #0b8250; color: #fff; font-size: 22px; font-weight: 800; padding: 12px; }
h1 { font-size: 20px; line-height: 1.2; margin: 0 0 5px; }
h2 { font-size: 14px; margin: 22px 0 10px; }
p { margin: 4px 0; }
.meta, small { color: #686681; font-size: 10px; }
.header-right { text-align: right; flex-shrink: 0; }
.document-label { color: #086c43; background: #ebfbf3; border-radius: 99px; padding: 5px 10px; font-weight: 800; letter-spacing: .08em; display: inline-block; }
.client-card { display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 12px; background: #f6f6fb; padding: 18px; border-radius: var(--iwm-radius-card); }
.client-card .wide { grid-column: span 2; }
.field-label, .kpi-label { display: block; color: #686681; font-size: 9px; text-transform: uppercase; letter-spacing: .06em; }
.kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin: 18px 0; }
.kpi { padding: 15px 12px; border-radius: var(--iwm-radius-card); background: #fff; box-shadow: var(--shadow-card); border: 1px solid #e6e5f0; }
.kpi-value { display: block; font-size: 18px; font-weight: 800; white-space: nowrap; margin: 6px 0; }
.hero { background: linear-gradient(135deg, #086c43, #0b8250); color: #fff; border: 0; }
.hero.overdue { background: linear-gradient(135deg, #9f1239, #be123c); }
.hero .kpi-label, .hero small { color: #fff; }
.overdue-tint { background: #feecef; color: #be123c; }
.table-shell { border: 1px solid #e6e5f0; border-radius: var(--iwm-radius-card); overflow: hidden; }
table { width: 100%; border-collapse: collapse; font-size: 10px; }
th { background: #f6f6fb; color: #53516c; font-size: 9px; text-align: left; }
th, td { padding: 10px 7px; border-bottom: 1px solid #e6e5f0; vertical-align: top; }
td, .client-card, .brand { overflow-wrap: anywhere; }
.amount { text-align: right; white-space: nowrap; }
tfoot td { background: #f6f6fb; font-weight: 800; border: 0; }
.badge { display: inline-block; padding: 3px 7px; border-radius: 99px; white-space: nowrap; font-size: 9px; font-weight: 700; }
.success { color: #086c43; background: #ebfbf3; }
.danger { color: #be123c; background: #feecef; }
.warning { color: #9a5508; background: #fef4e4; }
.neutral { color: #201f36; background: #eae8f5; }
.payment-amount { color: #086c43; font-weight: 700; }
.empty { padding: 20px; text-align: center; color: #686681; }
.footer { margin-top: 24px; color: #686681; font-size: 9px; }
.signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 70px; margin: 40px 25px 0; text-align: center; }
.signature { border-top: 1px solid #686681; padding-top: 6px; }
@media print {
  .table-shell { overflow: visible; }
  thead { display: table-header-group; }
  tfoot { display: table-row-group; }
  tr, .client-card, .kpi, .header, .signatures { break-inside: avoid; }
  h2 { break-after: avoid; }
  .kpi { box-shadow: none; }
}
`;

function documentHtml(title: string, css: string, body: string): string {
  return `<!DOCTYPE html><html lang="es-DO"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${text(title)}</title><style>${css}</style></head><body>${body}</body></html>`;
}

export function buildClientStatementLetterHtml(data: ClientStatementData): string {
  const statement = prepareStatement(data);
  const { summary: s, loans, payments } = statement;
  const client = data.client;
  const kpi4 = s.overdueInstallmentsCount > 0
    ? `<div class="kpi overdue-tint"><span class="kpi-label">Atraso vencido</span><strong class="kpi-value">${money(s.overdueAmount)}</strong><small>${text(s.overdueInstallmentsCount)} cuotas vencidas</small></div>`
    : `<div class="kpi"><span class="kpi-label">Próximo vencimiento</span><strong class="kpi-value">${money(s.nextDueAmount)}</strong><small>${text(s.nextDueDate ? displayDate(s.nextDueDate) : 'Sin cuotas próximas')}</small></div>`;
  const loanRows = loans.map((loan) => `<tr>
    <td><strong>#${text(loan.loanNumber)}</strong>${loan.notes ? `<p class="meta">${text(loan.notes)}</p>` : ''}</td>
    <td>${text(displayDate(loan.startDate))}</td>
    <td>${text(loan.interestRate)}% · ${text(getLoanFrequencyLabel(loan.paymentFreq))}<br>${text(getLoanTypeLabel(loan.interestType, loan.interestRate))}</td>
    <td>${badge(loanStatus(loan, statement))}</td><td>${text(installmentsLabel(loan, statement))}</td>
    <td class="amount">${money(loan.principal)}</td><td class="amount">${money(paid(loan))}</td><td class="amount"><strong>${money(loan.balance)}</strong></td>
  </tr>`).join('');
  // Never discard overdue installments; only future rows are abbreviated.
  const shownUpcoming = statement.upcoming.slice(0, Math.max(0, 16 - statement.overdue.length));
  const shownPending = [...statement.overdue, ...shownUpcoming];
  const pendingSection = shownPending.length ? `<section><h2>Cuotas pendientes y vencidas</h2><div class="table-shell"><table>
    <thead><tr><th>#Préstamo</th><th>Vencimiento</th><th>Estado</th><th class="amount">Cuota</th><th class="amount">Abonado</th><th class="amount">Pendiente</th></tr></thead>
    <tbody>${shownPending.map((item) => `<tr><td>#${text(item.loan.loanNumber)}</td><td>${text(displayDate(item.row.dueDate))}</td><td>${badge(installmentStatus(item, statement.today))}</td><td class="amount">${money(item.row.amount)}</td><td class="amount">${money(item.row.paidAmount ?? 0)}</td><td class="amount">${money(item.remaining)}</td></tr>`).join('')}</tbody>
    ${statement.upcoming.length > shownUpcoming.length ? `<tfoot><tr><td colspan="6">...y ${text(statement.upcoming.length - shownUpcoming.length)} cuotas futuras adicionales</td></tr></tfoot>` : ''}
    </table></div></section>` : '';
  const paymentsSection = statement.includePayments ? `<section><h2>Historial de pagos</h2><p class="meta">Más recientes primero</p><div class="table-shell">${payments.length ? `<table>
    <thead><tr><th>Fecha</th><th>Préstamo</th><th>Método</th><th>Referencia / Nota</th><th class="amount">Monto</th></tr></thead>
    <tbody>${payments.map((payment) => `<tr><td>${text(displayDate(payment.paymentDate))}</td><td>#${text(statement.loanById.get(payment.loanId)?.loanNumber)}</td><td>${text(paymentMethod(payment.paymentMethod))}</td><td>${text([payment.reference, payment.notes].filter(Boolean).join(' · ') || '—')}</td><td class="amount payment-amount">${payment.amount >= 0 ? '+' : ''}${money(payment.amount)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="4">Total pagado</td><td class="amount">${money(s.includedPaymentsTotal)}</td></tr></tfoot></table>` : '<p class="empty">Sin pagos registrados.</p>'}</div></section>` : '';
  return documentHtml(`Estado de cuenta — ${clientName(client)}`, LETTER_CSS, `<main class="document">
    <div class="accent-bar"></div><header class="header"><div class="brand"><div class="monogram">IW</div><div><h1>${text(data.company.name)}</h1><p class="meta">${companyMeta(data.company)}</p></div></div>
    <div class="header-right"><span class="document-label">ESTADO DE CUENTA</span><p class="meta">${text(issuedTimestamp(statement.issuedAt))}</p>${badge(STATUS_LABELS[s.overallStatus])}</div></header>
    <section class="client-card"><div><span class="field-label">Nombre completo</span><strong>${text(clientName(client))}</strong><p class="meta">Cliente #${text(client.id)}</p></div>
    <div><span class="field-label">Cédula</span>${text(formatClientCedula(client.identification))}</div><div><span class="field-label">Teléfono</span>${text(formatClientPhone(client.phone))}</div>
    <div class="wide"><span class="field-label">Dirección / Ciudad</span>${text([client.address, client.city].filter(Boolean).join(', ') || '—')}</div><div><span class="field-label">Cliente desde</span>${text(displayDate(client.createdAt))}</div></section>
    <section class="kpis" aria-label="Resumen de cuenta"><div class="kpi hero${s.overallStatus === 'CON_ATRASO' ? ' overdue' : ''}"><span class="kpi-label">Saldo pendiente</span><strong class="kpi-value">${money(s.totalBalance)}</strong><small>${text(STATUS_LABELS[s.overallStatus])}</small></div>
    <div class="kpi"><span class="kpi-label">Capital prestado</span><strong class="kpi-value">${money(s.totalPrincipal)}</strong><small>${text(s.activeLoansCount)} activos · ${text(s.settledLoansCount)} saldados</small></div>
    <div class="kpi"><span class="kpi-label">Total pagado</span><strong class="kpi-value">${money(s.totalPaid)}</strong><small>${text(s.recoveryPct)}% recuperado</small></div>${kpi4}</section>
    <section><h2>Detalle de préstamos</h2><div class="table-shell"><table><thead><tr><th>#Préstamo</th><th>Fecha</th><th>Condiciones</th><th>Estado</th><th>Cuotas</th><th class="amount">Capital</th><th class="amount">Pagado</th><th class="amount">Saldo</th></tr></thead>
    <tbody>${loanRows || '<tr><td colspan="8" class="empty">Sin préstamos incluidos.</td></tr>'}</tbody><tfoot><tr><td colspan="5">Totales</td><td class="amount">${money(s.totalPrincipal)}</td><td class="amount">${money(s.totalPaid)}</td><td class="amount">${money(s.totalBalance)}</td></tr></tfoot></table></div></section>
    ${pendingSection}${paymentsSection}<footer class="footer"><p><em>Estado de cuenta emitido a la fecha indicada. Los saldos reflejan pagos registrados hasta el momento de emisión.</em></p>
    <div class="signatures"><div class="signature">Emitido por</div><div class="signature">Recibido conforme</div></div></footer></main>`);
}

const RECEIPT_CSS = `
@page { size: 80mm auto; margin: 0; }
* { box-sizing: border-box; }
body { width: 80mm; margin: 0; background: #ffffff; color: #000000; font: 11px/1.4 Arial, sans-serif; font-variant-numeric: tabular-nums; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.receipt { width: 72mm; margin: 0 auto; padding: 4mm 0; overflow-wrap: anywhere; }
h1 { font-size: 16px; margin: 0 0 4px; }
h2 { font-size: 13px; margin: 7px 0; }
p { margin: 3px 0; }
.center { text-align: center; }
.block { border-top: 1px dashed #000; padding: 8px 0; }
.solid { border-top: 1.5px solid #000; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin: 3px 0; }
.money { font-family: 'Courier New', monospace; font-weight: 700; white-space: nowrap; }
.balance { font-size: 15px; font-weight: 800; border-top: 1.5px solid #000; border-bottom: 1.5px solid #000; padding: 9px 0; }
.overdue-box { border: 1.5px solid #000; padding: 8px; margin: 8px 0; font-weight: 800; }
.loan, .payment, .installment { break-inside: avoid; }
.signature { margin: 30px 10px 12px; border-top: 1px solid #000; padding-top: 4px; text-align: center; }
`;

export function buildClientStatementReceiptHtml(data: ClientStatementData): string {
  const statement = prepareStatement(data);
  const { summary: s, loans, payments, pending } = statement;
  const client = data.client;
  const row = (label: string, value: string) => `<div class="row"><span>${text(label)}</span><span class="money">${value}</span></div>`;
  const loanBlocks = loans.map((loan) => {
    const rows = pending.filter((item) => item.loan.id === loan.id);
    const overdue = rows.filter((item) => item.overdue);
    const next = rows.find((item) => !item.overdue);
    return `<section class="block loan"><strong>Préstamo #${text(loan.loanNumber)} [${text(loanStatus(loan, statement))}]</strong>
      ${row('Capital', money(loan.principal))}${row('Tasa', `${text(loan.interestRate)}%`)}
      <p>${text(getLoanFrequencyLabel(loan.paymentFreq))} · ${text(getLoanTypeLabel(loan.interestType, loan.interestRate))}</p>
      ${row('Cuotas', text(installmentsLabel(loan, statement)))}${row('Pagado', money(paid(loan)))}${row('Saldo', money(loan.balance))}
      ${overdue.length ? row(`Atraso (${overdue.length})`, money(roundMoney(overdue.reduce((sum, item) => sum + item.remaining, 0)))) : next ? `<p>Próxima cuota: ${text(displayDate(next.row.dueDate))}</p>${row('Pendiente', money(next.remaining))}` : ''}
      ${loan.notes ? `<p>${text(loan.notes)}</p>` : ''}</section>`;
  }).join('');
  const pendingSection = pending.length ? `<section class="block"><h2>Cuotas pendientes y vencidas</h2>${pending.slice(0, 8).map((item) => `<div class="installment">${row(`${displayDate(item.row.dueDate)} · #${item.loan.loanNumber}`, money(item.remaining))}${item.overdue ? '<strong>*VENCIDA</strong>' : text(installmentStatus(item, statement.today))}</div>`).join('')}${pending.length > 8 ? `<p>...y ${text(pending.length - 8)} cuotas adicionales</p>` : ''}</section>` : '';
  const paymentSection = statement.includePayments ? `<section class="block"><h2>Historial de pagos</h2><p>Más recientes primero</p>${payments.length ? payments.slice(0, 15).map((payment) => `<div class="payment"><p>${text(displayDate(payment.paymentDate))} · #${text(statement.loanById.get(payment.loanId)?.loanNumber)} · ${text(paymentMethod(payment.paymentMethod))}</p><p class="money">${payment.amount >= 0 ? '+' : ''}${money(payment.amount)}</p>${payment.reference ? `<p>${text(payment.reference)}</p>` : ''}${payment.notes ? `<p>${text(payment.notes)}</p>` : ''}</div>`).join('') : '<p>Sin pagos registrados.</p>'}${row('Total pagado', money(s.includedPaymentsTotal))}${payments.length > 15 ? `<p>...y ${text(payments.length - 15)} pagos adicionales incluidos en el total</p>` : ''}</section>` : '';
  return documentHtml(`Estado de cuenta — ${clientName(client)}`, RECEIPT_CSS, `<main class="receipt">
    <header class="center"><h1>${text(data.company.name)}</h1>${data.company.taxId ? `<p>RNC: ${text(data.company.taxId)}</p>` : ''}${data.company.phone ? `<p>${text(data.company.phone)}</p>` : ''}${data.company.address ? `<p>${text(data.company.address)}</p>` : ''}<h2>ESTADO DE CUENTA</h2><p>${text(issuedTimestamp(statement.issuedAt))}</p></header>
    <section class="block"><p><strong>Nombre:</strong> ${text(clientName(client))}</p><p>Cliente #${text(client.id)}</p><p>Cédula: ${text(formatClientCedula(client.identification))}</p><p>Teléfono: ${text(formatClientPhone(client.phone))}</p><p>Dirección / Ciudad: ${text([client.address, client.city].filter(Boolean).join(', ') || '—')}</p><p>Estado general: <strong>${text(STATUS_LABELS[s.overallStatus].toLocaleUpperCase('es-DO'))}</strong></p></section>
    <section class="block solid">${row('Préstamos incluidos', text(s.includedLoansCount))}${row('Capital prestado', money(s.totalPrincipal))}${row('Total pagado', money(s.totalPaid))}
    ${s.overdueInstallmentsCount > 0 ? `<div class="overdue-box">${row('TOTAL VENCIDO', money(s.overdueAmount))}<p>${text(s.overdueInstallmentsCount)} cuotas vencidas</p></div>` : ''}${row('SALDO PENDIENTE', money(s.totalBalance)).replace('class="row"', 'class="row balance"')}</section>
    ${loanBlocks || '<p>Sin préstamos incluidos.</p>'}${pendingSection}${paymentSection}
    <footer class="block center"><p>Documento informativo al corte</p><div class="signature">Firma del cliente</div><p>Gracias por su preferencia</p></footer></main>`);
}
