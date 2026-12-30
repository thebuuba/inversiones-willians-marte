import type { CashLedgerDay, CashLedgerMovement } from '@/lib/api/cash';
import { formatDop } from '@/lib/currency';
import { escapeHtml } from '@/lib/utils';
import { formatOfficeDate, toSentenceCase } from './cash-utils';

export type CashMovementFilter = 'all' | 'in' | 'out' | 'external';

export function filterCashMovements(
  movements: CashLedgerMovement[],
  filter: CashMovementFilter,
  search: string,
  category: string,
) {
  const normalizedSearch = search.trim().toLowerCase();

  return movements.filter((movement) => {
    if (filter === 'in' && (movement.type !== 'IN' || !movement.affectsBalance)) return false;
    if (filter === 'out' && (movement.type !== 'OUT' || !movement.affectsBalance)) return false;
    if (filter === 'external' && movement.affectsBalance) return false;
    if (category && movement.category !== category) return false;
    if (!normalizedSearch) return true;

    return [movement.person, movement.description, movement.code].some((value) =>
      value.toLowerCase().includes(normalizedSearch),
    );
  });
}

export interface CashMethodSummary {
  method: string;
  income: number;
  expense: number;
  net: number;
  count: number;
}

export function summarizeCashByMethod(movements: CashLedgerMovement[]): CashMethodSummary[] {
  const byMethod = new Map<string, CashMethodSummary>();

  for (const movement of movements) {
    if (!movement.affectsBalance) continue;

    const method = movement.paymentMethod?.trim() || 'Efectivo';
    const summary = byMethod.get(method) ?? { method, income: 0, expense: 0, net: 0, count: 0 };

    summary.count += 1;
    if (movement.type === 'IN') {
      summary.income += movement.amount;
    } else {
      summary.expense += movement.amount;
    }
    summary.net = summary.income - summary.expense;
    byMethod.set(method, summary);
  }

  return Array.from(byMethod.values()).sort((a, b) => {
    if (a.method === 'Efectivo' && b.method !== 'Efectivo') return -1;
    if (a.method !== 'Efectivo' && b.method === 'Efectivo') return 1;
    return Math.abs(b.net) - Math.abs(a.net) || a.method.localeCompare(b.method, 'es');
  });
}

export function summarizeFilteredCashMovements(movements: CashLedgerMovement[]): {
  count: number;
  income: number;
  expense: number;
  net: number;
  externalCount: number;
} {
  let income = 0;
  let expense = 0;
  let externalCount = 0;

  for (const movement of movements) {
    if (!movement.affectsBalance) {
      externalCount += 1;
      continue;
    }

    if (movement.type === 'IN') {
      income += movement.amount;
    } else {
      expense += movement.amount;
    }
  }

  return {
    count: movements.length,
    income,
    expense,
    net: income - expense,
    externalCount,
  };
}

export function buildManualCashMovementDate(date: string, now = new Date()) {
  const localToday = now.toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
  if (date === localToday) return now.toISOString();
  return new Date(`${date}T12:00:00-04:00`).toISOString();
}

export function shiftCashLedgerDate(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function getCashWeekDates(date: string) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const monday = shiftCashLedgerDate(date, -((weekday + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => shiftCashLedgerDate(monday, index));
}

export interface CashClosingPrintReconciliation {
  expectedBalance: number;
  countedBalance: number;
  difference: number;
  denominations?: Record<string, number> | null;
  notes?: string | null;
}

export function buildCashClosingPrintDocument(
  ledger: CashLedgerDay,
  companyName: string,
  reconciliation?: CashClosingPrintReconciliation | null,
) {
  const dateLabel = toSentenceCase(formatOfficeDate(ledger.date));
  const sorted = [...ledger.movements].sort(
    (a, b) => new Date(a.movementDate).getTime() - new Date(b.movementDate).getTime(),
  );
  const available = ledger.totals.openingBalance + ledger.totals.income - ledger.totals.expense;
  const totalCuadrado = reconciliation ? reconciliation.countedBalance : available;
  const money = (amount: number) => {
    const decimals = Math.abs(amount % 1) > 0.0001 ? 2 : 0;
    const formatted = formatDop(Math.abs(amount), { decimals });
    return escapeHtml(`${amount < 0 ? '−' : ''}${formatted}`);
  };
  const status = reconciliation
    ? reconciliation.difference < 0
      ? 'Faltante'
      : reconciliation.difference > 0
        ? 'Sobrante'
        : 'Cuadrada'
    : '';
  const statusClass = reconciliation
    ? reconciliation.difference < 0
      ? 'expense'
      : reconciliation.difference > 0
        ? 'warning'
        : 'income'
    : '';
  const statusPill = status ? `<span class="pill ${statusClass}">${status}</span>` : '';
  const statusPillOnDark = status
    ? `<span class="pill on-dark ${statusClass}">${status}</span>`
    : '';

  const rows = sorted
    .map((movement, index) => {
      const inflow = movement.type === 'IN';
      const externalBadge = !movement.affectsBalance
        ? '<span class="pill warning external-tag">Externo</span>'
        : '';
      const rawDescription = movement.description.trim();
      const showDescription =
        rawDescription !== '' &&
        rawDescription.toLocaleLowerCase('es') !== 'movimiento manual de caja';
      const description = showDescription
        ? `<small class="description">${escapeHtml(toSentenceCase(rawDescription))}</small>`
        : '';
      const formattedAmount = money(movement.amount);
      const amountClass = !movement.affectsBalance
        ? 'muted'
        : inflow
          ? 'income'
          : 'expense';
      const rowNumber = String(index + 1).padStart(2, '0');
      return `<tr class="${!movement.affectsBalance ? 'external-row' : ''}">
        <td class="num-cell">${rowNumber}</td>
        <td class="concept-cell"><div class="concept-title"><strong>${escapeHtml(toSentenceCase(movement.person))}</strong>${externalBadge}</div>${description}</td>
        <td class="amount col-in ${inflow ? amountClass : 'empty-col'}">${inflow ? formattedAmount : '—'}</td>
        <td class="amount col-out ${!inflow ? amountClass : 'empty-col'}">${!inflow ? formattedAmount : '—'}</td>
      </tr>`;
    })
    .join('');

  const denominations = Object.entries(reconciliation?.denominations ?? {})
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => Number(b) - Number(a))
    .map(([denomination, count]) => {
      const numericValue = Number(denomination);
      const label = Number.isFinite(numericValue)
        ? money(numericValue)
        : escapeHtml(denomination);
      const subtotal = Number.isFinite(numericValue) ? money(numericValue * count) : money(0);
      return `<tr><td>${label}</td><td>${escapeHtml(String(count))}</td><td class="amount">${subtotal}</td></tr>`;
    })
    .join('');

  const totalTone =
    totalCuadrado < 0 || (reconciliation && reconciliation.difference < 0)
      ? 'expense'
      : 'income';

  const reconciliationDetails = reconciliation
    ? `<section class="reconciliation-details">
        <div class="closing-meta">
          <span>Cierre (sistema): <strong>${money(reconciliation.expectedBalance)}</strong></span>
          <span>Hay (contado): <strong>${money(reconciliation.countedBalance)}</strong></span>
          <span>Diferencia: <strong class="${statusClass}">${money(reconciliation.difference)}</strong></span>
        </div>
        ${denominations ? `<table class="denominations"><thead><tr><th scope="col">Billete</th><th scope="col">Cant.</th><th scope="col">Subtotal</th></tr></thead><tbody>${denominations}</tbody></table>` : ''}
        ${reconciliation.notes?.trim() ? `<p class="notes"><strong>Observaciones:</strong> ${escapeHtml(reconciliation.notes.trim())}</p>` : ''}
      </section>`
    : '';

  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
    <title>Cuadre de caja - ${escapeHtml(ledger.date)}</title>
    <style>
      @page { size: letter portrait; margin: 12mm; }
      * { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      body { margin: 0; color: #201f36; background: #ffffff; font: 12px/1.45 'Plus Jakarta Sans', system-ui, sans-serif; font-variant-numeric: tabular-nums; }
      .top-accent { height: 4px; border-radius: 999px; background: linear-gradient(90deg, #0b8250 0%, #10b981 60%, #5b4ee6 100%); margin-bottom: 18px; }
      header { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding-bottom: 16px; }
      .brand { display: flex; align-items: center; gap: 13px; min-width: 0; }
      .monogram { display: flex; align-items: center; justify-content: center; flex: 0 0 44px; height: 44px; border-radius: 14px; background: linear-gradient(135deg, #0b8250 0%, #10b981 100%); color: #ffffff; font-size: 16px; font-weight: 800; letter-spacing: -0.02em; }
      h1 { margin: 0; font-size: 18px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.2; overflow-wrap: anywhere; }
      p { margin: 3px 0 0; }
      .muted, .brand p { color: #706e88; font-size: 11.5px; }
      .document-heading { text-align: right; flex-shrink: 0; }
      .doc-kicker { display: inline-block; padding: 3px 10px; border-radius: 999px; background: #ebfbf3; color: #0b8250; font-size: 10px; font-weight: 800; letter-spacing: 0.08em; }
      .date { margin-top: 6px; font-size: 12px; font-weight: 600; color: #53516c; }
      .opening-strip { display: flex; justify-content: space-between; align-items: center; margin: 4px 0 14px; padding: 10px 16px; border-radius: 14px; background: #f6f6fb; border: 1px solid #ecebf5; }
      .opening-left { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; color: #53516c; }
      .opening-dot { width: 8px; height: 8px; border-radius: 50%; background: #5b4ee6; }
      .opening-strip strong { font-size: 15px; font-weight: 800; color: #201f36; white-space: nowrap; }
      .income { color: #0b8250; }
      .expense { color: #be123c; }
      .warning { color: #9a5508; }
      .pill { display: inline-block; border-radius: 999px; padding: 2px 8px; font-size: 9.5px; font-weight: 700; white-space: nowrap; }
      .pill.income { background: #ebfbf3; color: #0b8250; }
      .pill.expense { background: #feecef; color: #be123c; }
      .pill.warning { background: #fef4e4; color: #9a5508; }
      .pill.on-dark { background: rgba(255, 255, 255, 0.2); color: #ffffff; }
      .external-tag { margin-left: 7px; }
      .external-row td { opacity: 0.7; }
      .ledger-shell { border: 1px solid #e7e6f2; border-radius: 16px; overflow: hidden; }
      .ledger-table { width: 100%; border-collapse: collapse; }
      .ledger-table thead { display: table-header-group; }
      .ledger-table th, .ledger-table td { padding: 9px 12px; border-bottom: 1px solid #f0eff7; text-align: left; vertical-align: middle; }
      .ledger-table tbody tr:last-child td { border-bottom: 0; }
      .ledger-table th { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; background: #f8f8fc; color: #706e88; border-bottom: 1px solid #e7e6f2; }
      .ledger-table th.col-in { text-align: right; background: #eefbf4; color: #0b8250; border-left: 1px solid #e7e6f2; width: 136px; }
      .ledger-table th.col-out { text-align: right; background: #fef0f3; color: #be123c; border-left: 1px solid #e7e6f2; width: 136px; }
      .th-dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; }
      .th-dot.in { background: #10b981; }
      .th-dot.out { background: #f43f5e; }
      .ledger-table td.col-in { border-left: 1px solid #efeff6; background: rgba(235, 251, 243, 0.28); }
      .ledger-table td.col-out { border-left: 1px solid #efeff6; background: rgba(254, 236, 239, 0.28); }
      .num-cell { width: 42px; text-align: center !important; font-size: 10.5px; font-weight: 700; color: #9492aa; }
      .concept-cell { overflow-wrap: anywhere; }
      .concept-title { display: flex; align-items: center; flex-wrap: wrap; }
      .concept-title strong { font-size: 12.5px; font-weight: 700; color: #201f36; }
      .description { display: block; margin-top: 2px; color: #706e88; font-size: 10.5px; }
      .amount { text-align: right !important; white-space: nowrap; font-weight: 800; font-size: 12.5px; }
      .empty-col { color: #d5d4e3; font-weight: 500; }
      .ledger-table tfoot td { padding: 10px 12px; font-size: 12px; font-weight: 800; color: #53516c; background: #f8f8fc; border-top: 1.5px solid #e4e3f0; border-bottom: 0; }
      .ledger-table tfoot td.col-in { background: #ebfbf3; color: #0b8250; }
      .ledger-table tfoot td.col-out { background: #feecef; color: #be123c; }
      tr { break-inside: avoid; }
      .empty { color: #706e88; padding: 22px 12px; text-align: center !important; }
      .closing-total { margin-top: 16px; padding: 16px 20px; border-radius: 16px; background: linear-gradient(135deg, #0b8250 0%, #0d9460 100%); color: #ffffff; break-inside: avoid; }
      .closing-total.expense { background: linear-gradient(135deg, #be123c 0%, #e11d48 100%); }
      .closing-total-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
      .closing-total-label { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; letter-spacing: 0.02em; color: rgba(255, 255, 255, 0.92); }
      .closing-total-amount { font-size: 24px; font-weight: 800; letter-spacing: -0.03em; color: #ffffff; white-space: nowrap; }
      .reconciliation-details { margin-top: 12px; padding: 12px 16px; border-radius: 14px; border: 1px solid #ecebf5; background: #f8f8fc; break-inside: avoid; }
      .closing-meta { display: flex; flex-wrap: wrap; gap: 18px; font-size: 11px; color: #53516c; }
      .denominations { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 11px; background: #ffffff; border-radius: 10px; overflow: hidden; border: 1px solid #ecebf5; }
      .denominations th { background: #f4f4fa; color: #706e88; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; text-align: left; }
      .denominations th:last-child { text-align: right; }
      .denominations td, .denominations th { padding: 6px 10px; border-bottom: 1px solid #f0eff7; }
      .denominations tbody tr:last-child td { border-bottom: 0; }
      .notes { margin-top: 10px; font-size: 11px; color: #53516c; overflow-wrap: anywhere; white-space: pre-wrap; }
      footer { display: grid; grid-template-columns: 1fr 1fr; gap: 64px; margin-top: 48px; text-align: center; break-inside: avoid; }
      footer div { border-top: 1px solid #c5c4d6; padding-top: 8px; font-size: 10.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #706e88; }
      @media print { .ledger-shell { overflow: visible; border-radius: 0; } }
    </style></head><body>
      <div class="top-accent"></div>
      <header>
        <div class="brand">
          <div class="monogram">IW</div>
          <div>
            <h1>${escapeHtml(companyName || 'Inversiones Willians Marte')}</h1>
            <p>Libro diario de caja</p>
          </div>
        </div>
        <div class="document-heading">
          <span class="doc-kicker">CUADRE DEL DÍA</span>
          <p class="date">${escapeHtml(dateLabel)}</p>
          ${statusPill}
        </div>
      </header>
      <section class="opening-strip">
        <span class="opening-left"><span class="opening-dot"></span>Apertura</span>
        <strong>${money(ledger.totals.openingBalance)}</strong>
      </section>
      <section class="movements">
        <div class="ledger-shell">
          <table class="ledger-table">
            <thead>
              <tr>
                <th scope="col" class="num-cell">#</th>
                <th scope="col">Persona o concepto</th>
                <th scope="col" class="col-in"><span class="th-dot in"></span>Entradas</th>
                <th scope="col" class="col-out"><span class="th-dot out"></span>Salidas</th>
              </tr>
            </thead>
            <tbody>
              ${rows || '<tr><td colspan="4" class="empty">Sin movimientos registrados.</td></tr>'}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="2">Totales del día</td>
                <td class="amount col-in income">${money(ledger.totals.income)}</td>
                <td class="amount col-out expense">${money(ledger.totals.expense)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
      <section class="closing-total ${totalTone}">
        <div class="closing-total-row">
          <span class="closing-total-label">Total cuadrado ${statusPillOnDark}</span>
          <strong class="closing-total-amount ${totalTone}">${money(totalCuadrado)}</strong>
        </div>
      </section>
      ${reconciliationDetails}
      <footer><div>Preparado por</div><div>Revisado por</div></footer>
    </body></html>`;
}
