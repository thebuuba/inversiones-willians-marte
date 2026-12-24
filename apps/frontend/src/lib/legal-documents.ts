import { formatDop } from './currency.ts';

// ---------------------------------------------------------------------------
// Shared legal document helpers
// ---------------------------------------------------------------------------

const MONTHS_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export const DEFAULT_COMPANY_NAME = 'Inversiones Willians Marte';

export interface LegalCompanyInfo {
  name?: string | null;
  taxId?: string | null;
  rnc?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface LegalParty {
  name: string;
  identification?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface LegalGuarantor extends LegalParty {
  relation?: string | null;
}

export interface LegalCollateralInput {
  type?: string | null;
  description: string;
  serialOrPlate?: string | null;
  identifier?: string | null;
  estimatedValue?: number | null;
  notes?: string | null;
}

/** Escapes every dynamic value before it is interpolated into generated HTML. */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function textOrDash(value: unknown, fallback = '—'): string {
  if (value === null || value === undefined) return fallback;
  const text = String(value).trim();
  return text ? escapeHtml(text) : fallback;
}

function formatMoney(value?: number | null): string {
  return formatDop(Number.isFinite(Number(value)) ? Number(value) : 0, {
    decimals: 2,
    space: true,
  });
}

function normalizeDateParts(value?: string | Date | null): { y: number; m: number; d: number } | null {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return { y: value.getUTCFullYear(), m: value.getUTCMonth() + 1, d: value.getUTCDate() };
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return { y, m, d };
  }
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return {
      y: parsed.getUTCFullYear(),
      m: parsed.getUTCMonth() + 1,
      d: parsed.getUTCDate(),
    };
  }
  return null;
}

export function formatLegalDate(value?: string | Date | null, fallback = '____'): string {
  const parts = normalizeDateParts(value);
  if (!parts) return fallback;
  return `${String(parts.d).padStart(2, '0')} de ${MONTHS_ES[parts.m - 1]} de ${parts.y}`;
}

function formatShortLegalDate(value?: string | Date | null, fallback = '—'): string {
  const parts = normalizeDateParts(value);
  if (!parts) return fallback;
  return `${String(parts.d).padStart(2, '0')}/${String(parts.m).padStart(2, '0')}/${parts.y}`;
}

function formatFrequency(value?: string | null): string {
  const normalized = String(value ?? '').trim().toUpperCase();
  const labels: Record<string, string> = {
    DAILY: 'Diario',
    WEEKLY: 'Semanal',
    BIWEEKLY: 'Quincenal',
    MONTHLY: 'Mensual',
    QUARTERLY: 'Trimestral',
    ANNUAL: 'Anual',
  };
  return labels[normalized] ?? (value ? String(value) : '—');
}

function formatInterestType(value?: string | null): string {
  const normalized = String(value ?? '').trim().toUpperCase();
  const labels: Record<string, string> = {
    FLAT: 'Interés fijo (flat)',
    REDUCING: 'Saldo insoluto (reducing)',
    COMPOUND: 'Interés compuesto',
    FIXED: 'Cuota fija',
    INDEFINITE: 'Plazo indefinido',
  };
  return labels[normalized] ?? (value ? String(value) : '—');
}

function formatCollateralType(value?: string | null): string {
  const normalized = String(value ?? '').trim().toUpperCase();
  const labels: Record<string, string> = {
    VEHICLE: 'Vehículo',
    PROPERTY: 'Inmueble',
    APPLIANCE: 'Electrodoméstico',
    JEWELRY: 'Joyería',
    SALARY: 'Nómina / Salario',
    OTHER: 'Otra garantía',
  };
  return labels[normalized] ?? (value ? String(value) : 'Otra garantía');
}

function companyOrDefault(company?: LegalCompanyInfo | null): Required<Pick<LegalCompanyInfo, 'name'>> &
  LegalCompanyInfo {
  return {
    name: company?.name?.trim() || DEFAULT_COMPANY_NAME,
    taxId: company?.taxId ?? company?.rnc ?? null,
    address: company?.address ?? null,
    phone: company?.phone ?? null,
    email: company?.email ?? null,
  };
}

function renderCompanyHeader(company?: LegalCompanyInfo | null): string {
  const info = companyOrDefault(company);
  const details = [
    info.taxId ? `RNC: ${escapeHtml(info.taxId)}` : '',
    info.address ? escapeHtml(info.address) : '',
    info.phone ? `Tel.: ${escapeHtml(info.phone)}` : '',
    info.email ? escapeHtml(info.email) : '',
  ].filter(Boolean);
  return `
    <header class="doc-header">
      <div class="company-name">${escapeHtml(info.name)}</div>
      ${details.length ? `<div class="company-meta">${details.join(' &nbsp;·&nbsp; ')}</div>` : ''}
    </header>
  `;
}

const DOCUMENT_STYLES = `
  @page {
    size: letter;
    margin: 0.55in 0.6in;
  }
  * {
    box-sizing: border-box;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #111827;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 10.5pt;
    line-height: 1.5;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .doc {
    width: 100%;
  }
  .doc-header {
    border-bottom: 2px solid #111827;
    padding-bottom: 8px;
    margin-bottom: 16px;
  }
  .company-name {
    font-size: 16pt;
    font-weight: 700;
    letter-spacing: 0.3px;
  }
  .company-meta {
    margin-top: 2px;
    font-size: 8.5pt;
    color: #374151;
  }
  .doc-title {
    text-align: center;
    font-size: 13pt;
    font-weight: 700;
    letter-spacing: 0.8px;
    text-transform: uppercase;
    margin: 14px 0 4px;
  }
  .doc-subtitle {
    text-align: center;
    font-size: 9pt;
    color: #4b5563;
    margin-bottom: 14px;
  }
  h2 {
    font-size: 10.5pt;
    text-transform: uppercase;
    letter-spacing: 0.4px;
    border-bottom: 1px solid #d1d5db;
    padding-bottom: 3px;
    margin: 16px 0 8px;
  }
  p {
    margin: 0 0 8px;
    text-align: justify;
  }
  .muted {
    color: #4b5563;
  }
  .strong {
    font-weight: 700;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 6px 0 12px;
    font-size: 9.5pt;
  }
  th, td {
    border: 1px solid #cbd5e1;
    padding: 5px 7px;
    text-align: left;
    vertical-align: top;
  }
  th {
    background: #f1f5f9;
    font-weight: 700;
    font-size: 8.5pt;
    text-transform: uppercase;
    letter-spacing: 0.3px;
  }
  td.num, th.num {
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .info-grid {
    width: 100%;
    border-collapse: collapse;
    margin: 4px 0 10px;
  }
  .info-grid td {
    border: none;
    padding: 2px 0;
  }
  .info-grid td.label {
    width: 34%;
    color: #4b5563;
    font-weight: 700;
    font-size: 9pt;
  }
  .summary-grid {
    display: flex;
    gap: 8px;
    margin: 10px 0 14px;
  }
  .summary-card {
    flex: 1;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 8px 10px;
  }
  .summary-card .label {
    font-size: 8pt;
    text-transform: uppercase;
    letter-spacing: 0.4px;
    color: #4b5563;
  }
  .summary-card .value {
    font-size: 12pt;
    font-weight: 700;
    margin-top: 2px;
    font-variant-numeric: tabular-nums;
  }
  .clauses {
    margin: 8px 0 0;
    padding-left: 20px;
  }
  .clauses li {
    margin-bottom: 6px;
    text-align: justify;
  }
  .signatures {
    display: table;
    width: 100%;
    margin-top: 42px;
    page-break-inside: avoid;
  }
  .signature-row {
    display: table-row;
  }
  .signature {
    display: table-cell;
    width: 33.33%;
    padding: 0 12px;
    text-align: center;
    vertical-align: bottom;
  }
  .signature-line {
    border-top: 1px solid #111827;
    margin-top: 46px;
    padding-top: 5px;
    font-size: 9pt;
  }
  .signature-name {
    font-weight: 700;
    margin-top: 2px;
    font-size: 9pt;
  }
  .signature-role {
    font-size: 8.5pt;
    color: #4b5563;
  }
  .note-box {
    border: 1px solid #cbd5e1;
    background: #f8fafc;
    padding: 8px 10px;
    margin: 10px 0;
    font-size: 9pt;
  }
  .footer-note {
    margin-top: 22px;
    padding-top: 6px;
    border-top: 1px solid #e5e7eb;
    font-size: 8pt;
    color: #6b7280;
    text-align: center;
  }
  .page-break {
    page-break-before: always;
  }
  tr {
    page-break-inside: avoid;
  }
`;

function wrapDocument(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>${DOCUMENT_STYLES}</style>
</head>
<body>
  <main class="doc">
${body}
  </main>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Amount in Spanish words (Dominican pesos)
// ---------------------------------------------------------------------------

const SPANISH_UNITS = [
  '',
  'uno',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
  'diecisiete',
  'dieciocho',
  'diecinueve',
  'veinte',
  'veintiuno',
  'veintidós',
  'veintitrés',
  'veinticuatro',
  'veinticinco',
  'veintiséis',
  'veintisiete',
  'veintiocho',
  'veintinueve',
];

const SPANISH_TENS = [
  '',
  '',
  '',
  'treinta',
  'cuarenta',
  'cincuenta',
  'sesenta',
  'setenta',
  'ochenta',
  'noventa',
];

const SPANISH_HUNDREDS = [
  '',
  'ciento',
  'doscientos',
  'trescientos',
  'cuatrocientos',
  'quinientos',
  'seiscientos',
  'setecientos',
  'ochocientos',
  'novecientos',
];

function underThousandToWords(value: number): string {
  if (value === 100) return 'cien';
  const hundreds = Math.floor(value / 100);
  const remainder = value % 100;
  const parts: string[] = [];
  if (hundreds) parts.push(SPANISH_HUNDREDS[hundreds]);
  if (remainder < 30) {
    if (remainder) parts.push(SPANISH_UNITS[remainder]);
  } else {
    const tens = Math.floor(remainder / 10);
    const units = remainder % 10;
    parts.push(`${SPANISH_TENS[tens]}${units ? ` y ${SPANISH_UNITS[units]}` : ''}`);
  }
  return parts.join(' ');
}

function apocopateSpanish(value: string): string {
  return value
    .replace(/veintiuno$/, 'veintiún')
    .replace(/ y uno$/, ' y un')
    .replace(/uno$/, 'un');
}

function integerToSpanishWords(value: number): string {
  if (value === 0) return 'cero';
  if (value < 1000) return underThousandToWords(value);
  if (value < 1_000_000) {
    const thousands = Math.floor(value / 1000);
    const remainder = value % 1000;
    const thousandsWords = thousands === 1 ? 'mil' : `${apocopateSpanish(underThousandToWords(thousands))} mil`;
    return remainder ? `${thousandsWords} ${underThousandToWords(remainder)}` : thousandsWords;
  }
  if (value < 1_000_000_000_000) {
    const millions = Math.floor(value / 1_000_000);
    const remainder = value % 1_000_000;
    const millionsWords =
      millions === 1 ? 'un millón' : `${apocopateSpanish(integerToSpanishWords(millions))} millones`;
    if (!remainder) return millionsWords;
    const remainderWords = integerToSpanishWords(remainder);
    return `${millionsWords} ${remainderWords}`;
  }
  const billions = Math.floor(value / 1_000_000_000_000);
  const remainder = value % 1_000_000_000_000;
  const billionsWords =
    billions === 1 ? 'un billón' : `${apocopateSpanish(integerToSpanishWords(billions))} billones`;
  if (!remainder) return billionsWords;
  return `${billionsWords} ${integerToSpanishWords(remainder)}`;
}

/**
 * Converts a peso amount to uppercase Spanish words with cents as `NN/100`.
 * Example: 15500.5 -> `QUINCE MIL QUINIENTOS PESOS DOMINICANOS CON 50/100`.
 */
export function amountToSpanishWords(amount: number): string {
  const numeric = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  const negative = numeric < 0;
  const centsTotal = Math.round(Math.abs(numeric) * 100);
  const pesos = Math.floor(centsTotal / 100);
  const cents = centsTotal % 100;
  const integerWords = apocopateSpanish(integerToSpanishWords(pesos));
  const currency =
    pesos === 1 ? 'PESO DOMINICANO' : 'PESOS DOMINICANOS';
  return `${negative ? 'MENOS ' : ''}${integerWords} ${currency} CON ${String(cents).padStart(2, '0')}/100`.toUpperCase();
}

// ---------------------------------------------------------------------------
// 1. Contrato de Préstamo
// ---------------------------------------------------------------------------

export interface LoanContractInput {
  company?: LegalCompanyInfo | null;
  loanNumber: number | string;
  date?: string | Date | null;
  city?: string | null;
  borrower: LegalParty;
  guarantor?: LegalGuarantor | null;
  collaterals?: LegalCollateralInput[] | null;
  principal: number;
  closingFeeAmount?: number | null;
  netDisbursedAmount?: number | null;
  interestRate: number;
  interestType?: string | null;
  paymentFrequency?: string | null;
  term: number;
  installmentAmount: number;
  firstDueDate?: string | Date | null;
  totalAmount?: number | null;
  notes?: string | null;
  representativeName?: string | null;
  representativeIdentification?: string | null;
}

function renderPartyRows(party: LegalParty, includeAddress = true): string {
  const rows = [
    `<tr><td class="label">Nombre completo</td><td><strong>${textOrDash(party.name)}</strong></td></tr>`,
    `<tr><td class="label">Cédula / Identificación</td><td>${textOrDash(party.identification)}</td></tr>`,
  ];
  if (includeAddress) {
    rows.push(`<tr><td class="label">Domicilio</td><td>${textOrDash(party.address)}</td></tr>`);
  }
  rows.push(`<tr><td class="label">Teléfono</td><td>${textOrDash(party.phone)}</td></tr>`);
  if (party.email) {
    rows.push(`<tr><td class="label">Correo electrónico</td><td>${escapeHtml(party.email)}</td></tr>`);
  }
  return `<table class="info-grid">${rows.join('')}</table>`;
}

export function buildLoanContractHtml(input: LoanContractInput): string {
  const company = companyOrDefault(input.company);
  const principal = Number(input.principal) || 0;
  const closingFee = Math.max(0, Number(input.closingFeeAmount) || 0);
  const netDisbursed =
    input.netDisbursedAmount != null && Number.isFinite(Number(input.netDisbursedAmount))
      ? Number(input.netDisbursedAmount)
      : Math.max(0, principal - closingFee);
  const interestRate = Number(input.interestRate) || 0;
  const term = Number(input.term) || 0;
  const installmentAmount = Number(input.installmentAmount) || 0;
  const totalAmount = input.totalAmount != null ? Number(input.totalAmount) : null;
  const frequencyLabel = formatFrequency(input.paymentFrequency);
  const interestTypeLabel = formatInterestType(input.interestType);
  const dateLabel = formatLegalDate(input.date ?? new Date());
  const firstDueLabel = formatLegalDate(input.firstDueDate);
  const cityLabel = input.city?.trim() || 'Santo Domingo';
  const borrowerName = input.borrower?.name?.trim() || '';
  const guarantor = input.guarantor && input.guarantor.name?.trim() ? input.guarantor : null;
  const collaterals = (input.collaterals ?? []).filter((item) => item && item.description?.trim());

  const financialRows = [
    `<tr><td class="label">Número de préstamo</td><td class="strong">#${escapeHtml(input.loanNumber)}</td></tr>`,
    `<tr><td class="label">Monto principal</td><td class="strong">${formatMoney(principal)}</td></tr>`,
    `<tr><td class="label">Monto en letras</td><td class="strong">${escapeHtml(amountToSpanishWords(principal))}</td></tr>`,
    `<tr><td class="label">Tasa de interés</td><td>${escapeHtml(interestRate)}% ${input.interestType ? `— ${escapeHtml(interestTypeLabel)}` : ''}</td></tr>`,
    `<tr><td class="label">Frecuencia de pago</td><td>${escapeHtml(frequencyLabel)}</td></tr>`,
    `<tr><td class="label">Plazo</td><td>${escapeHtml(term)} ${term === 1 ? 'cuota / período' : 'cuotas / períodos'}</td></tr>`,
    `<tr><td class="label">Monto de la cuota</td><td class="strong">${formatMoney(installmentAmount)}</td></tr>`,
    `<tr><td class="label">Primer vencimiento</td><td>${escapeHtml(firstDueLabel)}</td></tr>`,
  ];
  if (totalAmount != null && Number.isFinite(totalAmount)) {
    financialRows.push(
      `<tr><td class="label">Total a pagar</td><td>${formatMoney(totalAmount)}</td></tr>`,
    );
  }
  if (closingFee > 0) {
    financialRows.push(
      `<tr><td class="label">Comisión de cierre</td><td>${formatMoney(closingFee)}</td></tr>`,
      `<tr><td class="label">Monto neto desembolsado</td><td class="strong">${formatMoney(netDisbursed)}</td></tr>`,
    );
  }

  const collateralSection = collaterals.length
    ? `
      <h2>Garantías y Colaterales</h2>
      <table>
        <thead>
          <tr>
            <th>Tipo</th>
            <th>Descripción</th>
            <th>Serie / Placa</th>
            <th class="num">Valor estimado</th>
          </tr>
        </thead>
        <tbody>
          ${collaterals
            .map(
              (item) => `<tr>
                <td>${escapeHtml(formatCollateralType(item.type))}</td>
                <td>${textOrDash(item.description)}${item.notes ? `<br/><span class="muted">${escapeHtml(item.notes)}</span>` : ''}</td>
                <td>${textOrDash(item.serialOrPlate ?? item.identifier)}</td>
                <td class="num">${item.estimatedValue != null ? formatMoney(item.estimatedValue) : '—'}</td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    `
    : '';

  const guarantorSection = guarantor
    ? `
      <h2>Garante Solidario</h2>
      ${renderPartyRows(guarantor)}
      <table class="info-grid">
        <tr><td class="label">Relación con el deudor</td><td>${textOrDash(guarantor.relation)}</td></tr>
      </table>
    `
    : '';

  const clauses = [
    `<strong>PRIMERO — OBJETO.</strong> ${escapeHtml(company.name)} (en lo adelante "EL PRESTAMISTA") entrega en calidad de préstamo a ${textOrDash(borrowerName)} (en lo adelante "EL DEUDOR") la suma de ${formatMoney(principal)} (${escapeHtml(amountToSpanishWords(principal))}), obligándose EL DEUDOR a devolverla junto con los intereses pactados en la forma y plazos establecidos en el presente contrato.`,
    `<strong>SEGUNDO — PLAZO Y FORMA DE PAGO.</strong> EL DEUDOR pagará el préstamo en ${escapeHtml(term)} cuotas por un monto de ${formatMoney(installmentAmount)} con frecuencia ${escapeHtml(frequencyLabel.toLowerCase())}, siendo la primera cuota exigible el ${escapeHtml(firstDueLabel)} y las siguientes en igual fecha de cada período subsiguiente.`,
    `<strong>TERCERO — INTERESES Y MORA.</strong> El préstamo devengará una tasa de interés de ${escapeHtml(interestRate)}% bajo la modalidad ${escapeHtml(interestTypeLabel.toLowerCase())}. El retraso en el pago de cualquier cuota facultará a EL PRESTAMISTA a aplicar los recargos por mora conforme a las condiciones pactadas y a la legislación dominicana vigente.`,
    `<strong>CUARTO — GARANTÍAS.</strong> ${guarantor ? `El señor(a) ${textOrDash(guarantor.name)}, portador(a) de la cédula No. ${textOrDash(guarantor.identification)}, se constituye en garante solidario de todas las obligaciones asumidas por EL DEUDOR, renunciando expresamente al beneficio de excusión y división.` : 'EL DEUDOR responde con todos sus bienes presentes y futuros por el cumplimiento de las obligaciones derivadas del presente contrato.'}${collaterals.length ? ' Las garantías y colaterales descritos en este contrato quedan afectados en garantía del pago puntual de la obligación.' : ''}`,
    `<strong>QUINTO — INCUMPLIMIENTO Y VENCIMIENTO ANTICIPADO.</strong> El incumplimiento de cualquiera de las obligaciones aquí pactadas facultará a EL PRESTAMISTA para declarar vencida de pleno derecho la totalidad de la deuda y exigir su pago inmediato, sin necesidad de requerimiento previo, así como iniciar las acciones judiciales correspondientes.`,
    `<strong>SEXTO — DOMICILIO Y JURISDICCIÓN.</strong> Las partes eligen como domicilio legal la ciudad de ${escapeHtml(cityLabel)}, República Dominicana, y se someten a la jurisdicción de los tribunales competentes de dicha jurisdicción para resolver cualquier controversia derivada de la interpretación o ejecución del presente contrato.`,
  ];

  const notesSection = input.notes?.trim()
    ? `<div class="note-box"><strong>Observaciones:</strong> ${escapeHtml(input.notes)}</div>`
    : '';

  const body = `
    ${renderCompanyHeader(company)}
    <div class="doc-title">Contrato de Préstamo</div>
    <div class="doc-subtitle">${escapeHtml(cityLabel)}, República Dominicana · ${escapeHtml(dateLabel)}</div>

    <p>Entre <strong>${escapeHtml(company.name)}</strong>, sociedad legalmente constituida${company.taxId ? `, con RNC No. ${escapeHtml(company.taxId)}` : ''}, con domicilio en ${textOrDash(company.address)}, teléfono ${textOrDash(company.phone)}, representada en este acto por su representante legal (en lo adelante "EL PRESTAMISTA"); y por la otra parte, <strong>${textOrDash(borrowerName)}</strong> (en lo adelante "EL DEUDOR"), quienes han convenido celebrar el presente Contrato de Préstamo, sujeto a las siguientes cláusulas y condiciones:</p>

    <h2>Datos del Prestatario y del Préstamo</h2>
    <table class="info-grid">
      ${financialRows.join('')}
    </table>

    <h2>Datos del Deudor</h2>
    ${renderPartyRows(input.borrower)}

    ${guarantorSection}
    ${collateralSection}

    <h2>Cláusulas</h2>
    <ol class="clauses">
      ${clauses.map((clause) => `<li>${clause}</li>`).join('')}
    </ol>
    ${notesSection}

    <div class="signatures">
      <div class="signature-row">
        <div class="signature">
          <div class="signature-line">
            <div class="signature-name">${textOrDash(borrowerName, '&nbsp;')}</div>
            <div class="signature-role">EL DEUDOR</div>
            <div class="signature-role">Cédula: ${textOrDash(input.borrower?.identification, '____________')}</div>
          </div>
        </div>
        <div class="signature">
          <div class="signature-line">
            <div class="signature-name">${guarantor ? textOrDash(guarantor.name, '&nbsp;') : '&nbsp;'}</div>
            <div class="signature-role">EL GARANTE</div>
            <div class="signature-role">Cédula: ${guarantor ? textOrDash(guarantor.identification, '____________') : '____________'}</div>
          </div>
        </div>
        <div class="signature">
          <div class="signature-line">
            <div class="signature-name">${textOrDash(input.representativeName ?? company.name, '&nbsp;')}</div>
            <div class="signature-role">REPRESENTANTE LEGAL</div>
            <div class="signature-role">${input.representativeIdentification ? `Cédula: ${escapeHtml(input.representativeIdentification)}` : escapeHtml(company.name)}</div>
          </div>
        </div>
      </div>
    </div>
    <div class="footer-note">Documento generado por ${escapeHtml(company.name)} · Préstamo #${escapeHtml(input.loanNumber)} · ${escapeHtml(dateLabel)}</div>
  `;

  return wrapDocument(`Contrato de Préstamo #${input.loanNumber}`, body);
}

// ---------------------------------------------------------------------------
// 2. Pagaré Notarial / Simple
// ---------------------------------------------------------------------------

export interface PromissoryNoteInput {
  company?: LegalCompanyInfo | null;
  loanNumber: number | string;
  date?: string | Date | null;
  city?: string | null;
  domicile?: string | null;
  amount: number;
  borrower: LegalParty;
  guarantor?: LegalGuarantor | null;
  maturityDate?: string | Date | null;
  firstDueDate?: string | Date | null;
  installments?: number | null;
  term?: number | null;
  installmentAmount?: number | null;
  interestRate?: number | null;
  paymentFrequency?: string | null;
  notes?: string | null;
}

export function buildPromissoryNoteHtml(input: PromissoryNoteInput): string {
  const company = companyOrDefault(input.company);
  const amount = Number(input.amount) || 0;
  const amountWords = amountToSpanishWords(amount);
  const dateLabel = formatLegalDate(input.date ?? new Date());
  const cityLabel = input.city?.trim() || 'Santo Domingo';
  const borrowerName = input.borrower?.name?.trim() || '';
  const guarantor = input.guarantor && input.guarantor.name?.trim() ? input.guarantor : null;
  const maturityLabel = input.maturityDate ? formatLegalDate(input.maturityDate) : null;
  const firstDueLabel = input.firstDueDate ? formatLegalDate(input.firstDueDate) : null;
  const installments = input.installments ?? input.term ?? null;
  const frequencyLabel = input.paymentFrequency ? formatFrequency(input.paymentFrequency) : null;
  const installmentAmount =
    input.installmentAmount != null && Number.isFinite(Number(input.installmentAmount))
      ? Number(input.installmentAmount)
      : null;
  const interestRate =
    input.interestRate != null && Number.isFinite(Number(input.interestRate))
      ? Number(input.interestRate)
      : null;
  const domicile = input.domicile?.trim() || input.borrower?.address?.trim() || cityLabel;

  const conditions: string[] = [];
  if (installments && installments > 0) {
    conditions.push(
      `en ${escapeHtml(installments)} ${installments === 1 ? 'cuota' : 'cuotas'}${frequencyLabel ? ` con frecuencia ${escapeHtml(frequencyLabel.toLowerCase())}` : ''}${installmentAmount != null ? ` por la suma de ${formatMoney(installmentAmount)} cada una` : ''}`,
    );
  }
  if (firstDueLabel) conditions.push(`siendo la primera cuota exigible el ${escapeHtml(firstDueLabel)}`);
  if (maturityLabel) conditions.push(`con vencimiento final el ${escapeHtml(maturityLabel)}`);
  if (interestRate != null) {
    conditions.push(`devengando un interés del ${escapeHtml(interestRate)}% ${frequencyLabel ? 'conforme a la frecuencia pactada' : 'pactado'}`);
  }
  const conditionsText = conditions.length ? `, ${conditions.join(', ')}` : '';

  const borrowerClause = `Yo, <strong>${textOrDash(borrowerName)}</strong>, dominicano(a), mayor de edad, portador(a) de la cédula de identidad y electoral No. <strong>${textOrDash(input.borrower?.identification, '____________')}</strong>, con domicilio en ${textOrDash(input.borrower?.address ?? domicile)}, teléfono ${textOrDash(input.borrower?.phone)}, por medio del presente <strong>PAGARÉ</strong> me obligo de manera incondicional e irrevocable a pagar a la orden de <strong>${escapeHtml(company.name)}</strong>${company.taxId ? `, RNC No. ${escapeHtml(company.taxId)}` : ''}, la suma de <strong>${formatMoney(amount)}</strong> (<strong>${escapeHtml(amountWords)}</strong>), en la ciudad de ${escapeHtml(cityLabel)}, ${escapeHtml(dateLabel)}${escapeHtml(conditionsText)}.`;

  const guarantorClause = guarantor
    ? `<h2>Obligación Solidaria del Garante</h2>
      <p>Y yo, <strong>${textOrDash(guarantor.name)}</strong>, portador(a) de la cédula de identidad y electoral No. <strong>${textOrDash(guarantor.identification, '____________')}</strong>, con domicilio en ${textOrDash(guarantor.address)}, teléfono ${textOrDash(guarantor.phone)}${guarantor.relation ? `, en calidad de ${escapeHtml(guarantor.relation)} del deudor` : ''}, me constituyo en <strong>fiador solidario</strong> de la obligación contenida en este pagaré, obligándome solidariamente al pago total de la misma y renunciando expresamente a los beneficios de excusión y división, así como a cualquier notificación previa en caso de incumplimiento.</p>`
    : '';

  const body = `
    ${renderCompanyHeader(company)}
    <div class="doc-title">Pagaré Notarial / Simple</div>
    <div class="doc-subtitle">Documento ejecutivo · Préstamo #${escapeHtml(input.loanNumber)}</div>

    <table class="info-grid">
      <tr><td class="label">Número de pagaré / préstamo</td><td class="strong">#${escapeHtml(input.loanNumber)}</td></tr>
      <tr><td class="label">Monto</td><td class="strong">${formatMoney(amount)}</td></tr>
      <tr><td class="label">Monto en letras</td><td class="strong">${escapeHtml(amountWords)}</td></tr>
      <tr><td class="label">Fecha de emisión</td><td>${escapeHtml(dateLabel)}</td></tr>
      ${firstDueLabel ? `<tr><td class="label">Primer vencimiento</td><td>${escapeHtml(firstDueLabel)}</td></tr>` : ''}
      ${maturityLabel ? `<tr><td class="label">Vencimiento final</td><td>${escapeHtml(maturityLabel)}</td></tr>` : ''}
      <tr><td class="label">Domicilio legal</td><td>${escapeHtml(domicile)}</td></tr>
    </table>

    <h2>Declaración del Deudor</h2>
    <p>${borrowerClause}</p>
    <p>El presente pagaré constituye título ejecutivo y goza de las garantías y prerrogativas que le confieren las leyes de la República Dominicana. En caso de falta de pago a su vencimiento, EL ACREEDOR podrá exigir el pago de la totalidad de la suma adeudada, incluidos capital, intereses y costas, mediante el procedimiento correspondiente.</p>

    ${guarantorClause}

    <h2>Domicilio y Ley Aplicable</h2>
    <p>Para todos los efectos legales derivados de este documento, las partes fijan su domicilio legal en ${escapeHtml(domicile)}, República Dominicana, y lo someten a las leyes y a los tribunales competentes de la República Dominicana.</p>

    <div class="signatures">
      <div class="signature-row">
        <div class="signature">
          <div class="signature-line">
            <div class="signature-name">${textOrDash(borrowerName, '&nbsp;')}</div>
            <div class="signature-role">EL DEUDOR</div>
            <div class="signature-role">Cédula: ${textOrDash(input.borrower?.identification, '____________')}</div>
          </div>
        </div>
        ${guarantor ? `<div class="signature">
          <div class="signature-line">
            <div class="signature-name">${textOrDash(guarantor.name, '&nbsp;')}</div>
            <div class="signature-role">EL GARANTE SOLIDARIO</div>
            <div class="signature-role">Cédula: ${textOrDash(guarantor.identification, '____________')}</div>
          </div>
        </div>` : ''}
        <div class="signature">
          <div class="signature-line">
            <div class="signature-name">${escapeHtml(company.name)}</div>
            <div class="signature-role">EL ACREEDOR</div>
            <div class="signature-role">${company.taxId ? `RNC: ${escapeHtml(company.taxId)}` : 'Representante autorizado'}</div>
          </div>
        </div>
      </div>
    </div>
    ${input.notes?.trim() ? `<div class="note-box"><strong>Observaciones:</strong> ${escapeHtml(input.notes)}</div>` : ''}
    <div class="footer-note">Pagaré emitido el ${escapeHtml(dateLabel)} · Préstamo #${escapeHtml(input.loanNumber)}</div>
  `;

  return wrapDocument(`Pagaré #${input.loanNumber}`, body);
}

// ---------------------------------------------------------------------------
// 3. Carta de Saldo / Finiquito
// ---------------------------------------------------------------------------

export interface PayoffLetterInput {
  company?: LegalCompanyInfo | null;
  loanNumber: number | string;
  clientName: string;
  clientIdentification?: string | null;
  settlementDate?: string | Date | null;
  date?: string | Date | null;
  originalPrincipal: number;
  totalPaid: number;
  remainingBalance?: number;
  lastPaymentDate?: string | Date | null;
  concept?: string | null;
  issuedBy?: string | null;
  city?: string | null;
}

export function buildPayoffLetterHtml(input: PayoffLetterInput): string {
  const company = companyOrDefault(input.company);
  const settlementDate = input.settlementDate ?? input.date ?? new Date();
  const settlementLabel = formatLegalDate(settlementDate);
  const originalPrincipal = Number(input.originalPrincipal) || 0;
  const totalPaid = Number(input.totalPaid) || 0;
  const remainingBalance = 0;
  const cityLabel = input.city?.trim() || 'Santo Domingo';
  const financialRows = [
    `<tr><td class="label">Préstamo No.</td><td class="strong">#${escapeHtml(input.loanNumber)}</td></tr>`,
    `<tr><td class="label">Cliente</td><td>${textOrDash(input.clientName)}</td></tr>`,
    `<tr><td class="label">Cédula / Identificación</td><td>${textOrDash(input.clientIdentification)}</td></tr>`,
    `<tr><td class="label">Capital original</td><td>${formatMoney(originalPrincipal)}</td></tr>`,
    `<tr><td class="label">Total pagado</td><td>${formatMoney(totalPaid)}</td></tr>`,
    `<tr><td class="label">Saldo pendiente</td><td class="strong">${formatMoney(remainingBalance)}</td></tr>`,
    `<tr><td class="label">Fecha de liquidación</td><td>${escapeHtml(settlementLabel)}</td></tr>`,
  ];
  if (input.lastPaymentDate) {
    financialRows.push(
      `<tr><td class="label">Último pago registrado</td><td>${escapeHtml(formatShortLegalDate(input.lastPaymentDate))}</td></tr>`,
    );
  }

  const body = `
    ${renderCompanyHeader(company)}
    <div class="doc-title">Carta de Saldo / Finiquito</div>
    <div class="doc-subtitle">${escapeHtml(cityLabel)}, República Dominicana · ${escapeHtml(settlementLabel)}</div>

    <p>A quien pueda interesar:</p>
    <p>Por medio de la presente, <strong>${escapeHtml(company.name)}</strong>${company.taxId ? `, RNC No. ${escapeHtml(company.taxId)}` : ''}, hace constar de manera formal que el préstamo No. <strong>#${escapeHtml(input.loanNumber)}</strong>, otorgado a <strong>${textOrDash(input.clientName)}</strong>${input.clientIdentification ? `, portador(a) de la cédula de identidad No. ${escapeHtml(input.clientIdentification)}` : ''}, se encuentra <strong>totalmente liquidado y saldado</strong> en la fecha indicada, presentando un saldo pendiente de <strong>${formatMoney(remainingBalance)}</strong> (CERO PESOS DOMINICANOS CON 00/100).</p>

    <table class="info-grid">
      ${financialRows.join('')}
    </table>

    <p>${escapeHtml(input.concept?.trim() || 'El cliente ha cumplido con la totalidad de las obligaciones derivadas del préstamo antes mencionado. En consecuencia, no existe suma alguna pendiente por concepto de capital, intereses, moras ni cargos adicionales.')} La presente carta de saldo se expide a los fines que el interesado estime pertinentes, liberando al deudor de toda obligación derivada del referido préstamo.</p>

    <div class="note-box">
      <strong>Certificación:</strong> ${escapeHtml(company.name)} certifica que el préstamo #${escapeHtml(input.loanNumber)} fue recibido en su totalidad y que el saldo final es <strong>RD$ 0.00</strong>.
    </div>

    <div class="signatures">
      <div class="signature-row">
        <div class="signature">
          <div class="signature-line">
            <div class="signature-name">${textOrDash(input.issuedBy ?? company.name, '&nbsp;')}</div>
            <div class="signature-role">Representante Autorizado</div>
            <div class="signature-role">${escapeHtml(company.name)}</div>
          </div>
        </div>
        <div class="signature">
          <div class="signature-line">
            <div class="signature-name">${textOrDash(input.clientName, '&nbsp;')}</div>
            <div class="signature-role">Cliente / Recibido</div>
            <div class="signature-role">Cédula: ${textOrDash(input.clientIdentification, '____________')}</div>
          </div>
        </div>
      </div>
    </div>
    <div class="footer-note">Expedida el ${escapeHtml(settlementLabel)} · ${escapeHtml(company.name)}${company.phone ? ` · Tel.: ${escapeHtml(company.phone)}` : ''}</div>
  `;

  return wrapDocument(`Carta de Saldo #${input.loanNumber}`, body);
}

// ---------------------------------------------------------------------------
// 4. Estado de Cuenta del Préstamo
// ---------------------------------------------------------------------------

export interface StatementLoanSummaryInput {
  principal: number;
  balance: number;
  interestRate: number;
  interestType?: string | null;
  paymentFrequency?: string | null;
  term: number;
  totalAmount?: number | null;
  startDate?: string | Date | null;
  endDate?: string | Date | null;
  status?: string | null;
  paidAmount?: number | null;
  overdueAmount?: number | null;
  pendingAmount?: number | null;
  nextDueDate?: string | Date | null;
}

export interface StatementInstallmentInput {
  dueDate: string | Date;
  amount: number;
  principalPart?: number | null;
  interestPart?: number | null;
  paidAmount?: number | null;
  status?: string | null;
  paidDate?: string | Date | null;
}

export interface StatementPaymentInput {
  receiptNumber?: number | string | null;
  id?: string | null;
  paymentDate: string | Date;
  amount: number;
  discountAmount?: number | null;
  paymentMethod?: string | null;
  reference?: string | null;
  notes?: string | null;
  receivedBy?: string | { name?: string | null } | null;
}

export interface AccountStatementInput {
  company?: LegalCompanyInfo | null;
  loanNumber: number | string;
  clientName: string;
  clientIdentification?: string | null;
  date?: string | Date | null;
  generatedAt?: string | Date | null;
  loan: StatementLoanSummaryInput;
  schedule?: StatementInstallmentInput[] | null;
  payments?: StatementPaymentInput[] | null;
}

function statementStatusLabel(status?: string | null): string {
  const normalized = String(status ?? '').trim().toUpperCase();
  const labels: Record<string, string> = {
    PAID: 'Pagada',
    PENDING: 'Pendiente',
    PARTIAL: 'Parcial',
    OVERDUE: 'Atrasada',
    CANCELLED: 'Cancelada',
    ACTIVE: 'Activo',
    WRITTEN_OFF: 'Castigado',
    RESTRUCTURED: 'Reestructurado',
  };
  return labels[normalized] ?? (status ? String(status) : '—');
}

export function buildAccountStatementHtml(input: AccountStatementInput): string {
  const company = companyOrDefault(input.company);
  const generatedDate = input.generatedAt ?? input.date ?? new Date();
  const generatedLabel = formatLegalDate(generatedDate);
  const loan = input.loan;
  const schedule = input.schedule ?? [];
  const payments = input.payments ?? [];
  const principal = Number(loan.principal) || 0;
  const balance = Number(loan.balance) || 0;
  const interestRate = Number(loan.interestRate) || 0;
  const term = Number(loan.term) || 0;

  let paidTotal = loan.paidAmount != null ? Number(loan.paidAmount) || 0 : 0;
  let overdueTotal = loan.overdueAmount != null ? Number(loan.overdueAmount) || 0 : 0;
  let pendingTotal = loan.pendingAmount != null ? Number(loan.pendingAmount) || 0 : 0;

  if (loan.paidAmount == null) {
    paidTotal = schedule.reduce((sum, row) => {
      const amount = Number(row.amount) || 0;
      const paid = row.paidAmount != null ? Number(row.paidAmount) || 0 : String(row.status ?? '').toUpperCase() === 'PAID' ? amount : 0;
      return sum + paid;
    }, 0);
  }
  if (loan.overdueAmount == null) {
    overdueTotal = schedule.reduce((sum, row) => {
      if (String(row.status ?? '').toUpperCase() !== 'OVERDUE') return sum;
      const amount = Number(row.amount) || 0;
      const paid = row.paidAmount != null ? Number(row.paidAmount) || 0 : 0;
      return sum + Math.max(0, amount - paid);
    }, 0);
  }
  if (loan.pendingAmount == null) {
    pendingTotal = schedule.reduce((sum, row) => {
      const status = String(row.status ?? '').toUpperCase();
      if (status === 'PAID' || status === 'CANCELLED') return sum;
      const amount = Number(row.amount) || 0;
      const paid = row.paidAmount != null ? Number(row.paidAmount) || 0 : 0;
      return sum + Math.max(0, amount - paid);
    }, 0);
  }
  if (loan.paidAmount == null && payments.length > 0 && paidTotal === 0) {
    paidTotal = payments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  }

  const summaryRows = [
    `<tr><td class="label">Préstamo No.</td><td class="strong">#${escapeHtml(input.loanNumber)}</td></tr>`,
    `<tr><td class="label">Cliente</td><td>${textOrDash(input.clientName)}</td></tr>`,
    `<tr><td class="label">Cédula / Identificación</td><td>${textOrDash(input.clientIdentification)}</td></tr>`,
    `<tr><td class="label">Capital original</td><td>${formatMoney(principal)}</td></tr>`,
    `<tr><td class="label">Tasa de interés</td><td>${escapeHtml(interestRate)}%${loan.interestType ? ` — ${escapeHtml(formatInterestType(loan.interestType))}` : ''}</td></tr>`,
    `<tr><td class="label">Frecuencia de pago</td><td>${escapeHtml(formatFrequency(loan.paymentFrequency))}</td></tr>`,
    `<tr><td class="label">Plazo</td><td>${escapeHtml(term)} cuotas</td></tr>`,
    `<tr><td class="label">Fecha de inicio</td><td>${escapeHtml(formatShortLegalDate(loan.startDate))}</td></tr>`,
    `<tr><td class="label">Estado del préstamo</td><td>${escapeHtml(statementStatusLabel(loan.status))}</td></tr>`,
    `<tr><td class="label">Próximo vencimiento</td><td>${escapeHtml(formatShortLegalDate(loan.nextDueDate))}</td></tr>`,
  ];
  if (loan.totalAmount != null && Number.isFinite(Number(loan.totalAmount))) {
    summaryRows.push(
      `<tr><td class="label">Total contractual</td><td>${formatMoney(loan.totalAmount)}</td></tr>`,
    );
  }
  if (loan.endDate) {
    summaryRows.push(
      `<tr><td class="label">Fecha de vencimiento</td><td>${escapeHtml(formatShortLegalDate(loan.endDate))}</td></tr>`,
    );
  }

  const scheduleRows = schedule.length
    ? schedule
        .map((row, index) => {
          const amount = Number(row.amount) || 0;
          const paid = row.paidAmount != null ? Number(row.paidAmount) : null;
          return `<tr>
            <td>${index + 1}</td>
            <td>${escapeHtml(formatShortLegalDate(row.dueDate))}</td>
            <td class="num">${formatMoney(amount)}</td>
            <td class="num">${row.principalPart != null ? formatMoney(row.principalPart) : '—'}</td>
            <td class="num">${row.interestPart != null ? formatMoney(row.interestPart) : '—'}</td>
            <td class="num">${paid != null ? formatMoney(paid) : String(row.status ?? '').toUpperCase() === 'PAID' ? formatMoney(amount) : '—'}</td>
            <td>${escapeHtml(statementStatusLabel(row.status))}</td>
            <td>${row.paidDate ? escapeHtml(formatShortLegalDate(row.paidDate)) : '—'}</td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="8" class="muted">No hay cuotas registradas para este préstamo.</td></tr>`;

  const paymentRows = payments.length
    ? payments
        .map((payment) => {
          const receipt =
            payment.receiptNumber != null
              ? `#${escapeHtml(payment.receiptNumber)}`
              : payment.id
                ? escapeHtml(payment.id)
                : '—';
          const receiver =
            typeof payment.receivedBy === 'string'
              ? payment.receivedBy
              : payment.receivedBy?.name ?? null;
          const extras = [
            payment.reference ? `Ref.: ${escapeHtml(payment.reference)}` : '',
            payment.notes ? escapeHtml(payment.notes) : '',
            receiver ? `Recibió: ${escapeHtml(receiver)}` : '',
          ]
            .filter(Boolean)
            .join(' · ');
          return `<tr>
            <td>${receipt}</td>
            <td>${escapeHtml(formatShortLegalDate(payment.paymentDate))}</td>
            <td class="num">${formatMoney(payment.amount)}</td>
            <td class="num">${payment.discountAmount ? formatMoney(payment.discountAmount) : '—'}</td>
            <td>${textOrDash(payment.paymentMethod)}</td>
            <td>${extras || '—'}</td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="6" class="muted">No se registran pagos para este préstamo.</td></tr>`;

  const body = `
    ${renderCompanyHeader(company)}
    <div class="doc-title">Estado de Cuenta del Préstamo</div>
    <div class="doc-subtitle">Préstamo #${escapeHtml(input.loanNumber)} · Emitido el ${escapeHtml(generatedLabel)}</div>

    <table class="info-grid">
      ${summaryRows.join('')}
    </table>

    <div class="summary-grid">
      <div class="summary-card">
        <div class="label">Saldo actual</div>
        <div class="value">${formatMoney(balance)}</div>
      </div>
      <div class="summary-card">
        <div class="label">Pagado</div>
        <div class="value">${formatMoney(paidTotal)}</div>
      </div>
      <div class="summary-card">
        <div class="label">Atrasado</div>
        <div class="value">${formatMoney(overdueTotal)}</div>
      </div>
      <div class="summary-card">
        <div class="label">Pendiente</div>
        <div class="value">${formatMoney(pendingTotal)}</div>
      </div>
    </div>

    <h2>Calendario de Cuotas</h2>
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Vencimiento</th>
          <th class="num">Cuota</th>
          <th class="num">Capital</th>
          <th class="num">Interés</th>
          <th class="num">Pagado</th>
          <th>Estado</th>
          <th>Fecha de pago</th>
        </tr>
      </thead>
      <tbody>
        ${scheduleRows}
      </tbody>
    </table>

    <h2>Historial de Pagos</h2>
    <table>
      <thead>
        <tr>
          <th>Recibo</th>
          <th>Fecha</th>
          <th class="num">Monto</th>
          <th class="num">Descuento</th>
          <th>Método</th>
          <th>Detalle</th>
        </tr>
      </thead>
      <tbody>
        ${paymentRows}
      </tbody>
    </table>

    <div class="footer-note">Estado de cuenta generado por ${escapeHtml(company.name)} · ${escapeHtml(generatedLabel)} · Préstamo #${escapeHtml(input.loanNumber)}</div>
  `;

  return wrapDocument(`Estado de Cuenta #${input.loanNumber}`, body);
}
