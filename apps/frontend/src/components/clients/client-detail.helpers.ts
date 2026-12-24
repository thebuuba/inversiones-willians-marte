import type { ClientDetail } from '@inversiones/shared';
import { formatClientNotesPreview } from './client-notes';

const DAY_MS = 86_400_000;

export function sortClientLoansChronologically<
  T extends { id: string; loanNumber: number; startDate?: string | null },
>(loans: readonly T[]): T[] {
  return [...loans].sort((a, b) => {
    const loanNumberOrder = a.loanNumber - b.loanNumber;
    if (loanNumberOrder !== 0) return loanNumberOrder;

    const startDateOrder = (a.startDate ?? '').localeCompare(b.startDate ?? '');
    if (startDateOrder !== 0) return startDateOrder;

    return a.id.localeCompare(b.id);
  });
}

export function isSettledClientLoan(loan: { status: string }): boolean {
  return loan.status === 'PAID';
}

export function partitionClientLoans<
  T extends { id: string; loanNumber: number; status: string; startDate?: string | null },
>(loans: readonly T[]): { activeLoans: T[]; settledLoans: T[] } {
  const sortedLoans = sortClientLoansChronologically(loans);
  return {
    activeLoans: sortedLoans.filter((loan) => !isSettledClientLoan(loan)),
    settledLoans: sortedLoans.filter(isSettledClientLoan),
  };
}

export interface LoanInstallmentsDisplay {
  paid: number;
  totalLabel: string;
  label: string;
  isIndefinite: boolean;
  overdueCount: number;
}

function parseUtcDay(iso: string): number | null {
  const day = iso.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const date = Number(match[3]);
  const timestamp = Date.UTC(year, month, date);
  const parsed = new Date(timestamp);

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month ||
    parsed.getUTCDate() !== date
  ) {
    return null;
  }

  return timestamp;
}

function countElapsedCalendarCycles(
  oldestUnpaid: number,
  todayStart: number,
  monthStep: number,
): number {
  const oldest = new Date(oldestUnpaid);
  const anchorMonth = oldest.getUTCFullYear() * 12 + oldest.getUTCMonth();
  const anchorDay = oldest.getUTCDate();
  let elapsedCycles = 0;

  for (let monthOffset = 0; ; monthOffset += monthStep) {
    const absoluteMonth = anchorMonth + monthOffset;
    const year = Math.floor(absoluteMonth / 12);
    const month = absoluteMonth % 12;
    const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const cycleStart = Date.UTC(year, month, Math.min(anchorDay, lastDayOfMonth));

    if (cycleStart >= todayStart) return elapsedCycles;
    elapsedCycles += 1;
  }
}

export function getLoanInstallmentsDisplay(
  loan: {
    interestType: string;
    term: number;
    status: string;
    balance: number;
    paymentFreq?: string | null;
    schedule?: Array<{ dueDate: string; status: string }>;
  },
  now = new Date(),
): LoanInstallmentsDisplay {
  const schedule = loan.schedule ?? [];
  const paid = schedule.filter((row) => row.status === 'PAID').length;
  const isIndefinite = loan.interestType === 'INDEFINITE';
  const totalLabel = isIndefinite ? 'x' : String(loan.term);
  const label = `${paid}/${totalLabel}`;
  const isClosed =
    loan.status === 'PAID' ||
    loan.status === 'CANCELLED' ||
    loan.status === 'CLOSED' ||
    loan.status === 'RESTRUCTURED' ||
    loan.status === 'WRITTEN_OFF' ||
    Number(loan.balance) <= 0;

  if (isClosed) {
    return { paid, totalLabel, label, isIndefinite, overdueCount: 0 };
  }

  const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const unpaidRows = schedule.filter(
    (row) => row.status !== 'PAID' && row.status !== 'CANCELLED',
  );
  const overdueRows = unpaidRows.filter((row) => {
    if (row.status === 'OVERDUE') return true;
    const dueDay = parseUtcDay(row.dueDate);
    return dueDay !== null && dueDay < todayStart;
  });

  if (!isIndefinite) {
    return { paid, totalLabel, label, isIndefinite, overdueCount: overdueRows.length };
  }

  const unpaidDueDays = unpaidRows
    .map((row) => parseUtcDay(row.dueDate))
    .filter((dueDay): dueDay is number => dueDay !== null);
  const oldestUnpaid = unpaidDueDays.length > 0 ? Math.min(...unpaidDueDays) : null;

  if (oldestUnpaid === null || oldestUnpaid >= todayStart) {
    return { paid, totalLabel, label, isIndefinite, overdueCount: overdueRows.length };
  }

  let elapsedCycles: number;
  switch (loan.paymentFreq) {
    case 'MONTHLY':
      elapsedCycles = countElapsedCalendarCycles(oldestUnpaid, todayStart, 1);
      break;
    case 'QUARTERLY':
      elapsedCycles = countElapsedCalendarCycles(oldestUnpaid, todayStart, 3);
      break;
    case 'BIWEEKLY':
    case 'FORTNIGHTLY':
      elapsedCycles = Math.ceil((todayStart - oldestUnpaid) / (15 * DAY_MS));
      break;
    case 'WEEKLY':
      elapsedCycles = Math.ceil((todayStart - oldestUnpaid) / (7 * DAY_MS));
      break;
    case 'DAILY':
      elapsedCycles = Math.ceil((todayStart - oldestUnpaid) / DAY_MS);
      break;
    default:
      elapsedCycles = 1;
  }

  return {
    paid,
    totalLabel,
    label,
    isIndefinite,
    overdueCount: Math.max(overdueRows.length, elapsedCycles),
  };
}

export function formatClientCedula(value?: string | null): string {
  const trimmed = value?.trim();
  if (!trimmed) return '—';
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 10)}-${digits.slice(10)}`;
  }
  return trimmed || '—';
}

export function formatClientPhone(value?: string | null): string {
  const trimmed = value?.trim();
  if (!trimmed) return '—';
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return trimmed || '—';
}

export function formatFileSizeCompact(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function getLoanBalanceSubtitle(loan: {
  principal: number | string;
  totalAmount: number | string;
  balance: number | string;
}): { label: string; referenceAmount: number } {
  const principal = Number(loan.principal || 0);
  const totalAmount = Number(loan.totalAmount || 0);
  const balance = Number(loan.balance || 0);

  if (totalAmount >= balance && totalAmount > 0) {
    return { label: 'Saldo de', referenceAmount: totalAmount };
  }
  if (principal > 0) {
    return { label: 'Capital', referenceAmount: principal };
  }
  return { label: 'Saldo actual', referenceAmount: balance };
}

export function getLoanBalanceCaption(loan: {
  principal: number | string;
  totalAmount: number | string;
  balance: number | string;
}): { label: string; referenceAmount: number } | null {
  const principal = Number(loan.principal || 0);
  const totalAmount = Number(loan.totalAmount || 0);
  const balance = Number(loan.balance || 0);

  if (totalAmount > balance && totalAmount > 0) {
    return { label: 'de', referenceAmount: totalAmount };
  }
  if (principal > 0 && Math.abs(principal - balance) > 0.01) {
    return { label: 'Capital', referenceAmount: principal };
  }
  return null;
}

export function isRenewalEligible(params: {
  isOpen: boolean;
  isLate: boolean;
  progressPct: number;
  punctualityScore: number | null;
}): boolean {
  return (
    params.isOpen &&
    !params.isLate &&
    params.progressPct >= 40 &&
    (params.punctualityScore ?? 0) >= 80
  );
}

export interface LoanPortfolioVisual {
  key: string;
  name: string;
  accentHex: string | null;
  isGeneral: boolean;
}

export interface LoanPortfolioBarColors {
  backgroundColor: string;
  borderColor: string;
  accentColor: string;
}

const PORTFOLIO_FALLBACK_COLORS = [
  '#1D4ED8',
  '#7C3AED',
  '#B45309',
  '#BE123C',
  '#0D7A58',
  '#0B756B',
] as const;

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;

function expandHex(hex: string): string {
  const clean = hex.trim();
  if (clean.length === 4) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`.toUpperCase();
  }
  return clean.toUpperCase();
}

export function getLoanPortfolioBarColors(
  visual: LoanPortfolioVisual,
): LoanPortfolioBarColors | null {
  if (!visual.accentHex || !HEX_COLOR_RE.test(visual.accentHex)) return null;

  const hex = expandHex(visual.accentHex);
  return {
    backgroundColor: `${hex}1A`,
    borderColor: `${hex}4D`,
    accentColor: hex,
  };
}

export function getLoanPortfolioVisual(
  portfolio?: { id?: string | null; name?: string | null; color?: string | null } | null,
): LoanPortfolioVisual {
  const name = portfolio?.name?.trim() || 'General';
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (!portfolio?.id && normalized === 'general') {
    return { key: 'general', name: 'General', accentHex: null, isGeneral: true };
  }

  const savedColor = portfolio?.color?.trim();
  if (savedColor && HEX_COLOR_RE.test(savedColor)) {
    return {
      key: portfolio?.id || normalized,
      name,
      accentHex: expandHex(savedColor),
      isGeneral: false,
    };
  }

  if (normalized.includes('regalia') || normalized.includes('navidad')) {
    return { key: portfolio?.id || normalized, name, accentHex: '#B45309', isGeneral: false };
  }
  if (normalized.includes('sueldo') || normalized.includes('bono')) {
    return { key: portfolio?.id || normalized, name, accentHex: '#7C3AED', isGeneral: false };
  }

  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  const fallbackHex = PORTFOLIO_FALLBACK_COLORS[hash % PORTFOLIO_FALLBACK_COLORS.length];
  return {
    key: portfolio?.id || normalized,
    name,
    accentHex: fallbackHex,
    isGeneral: false,
  };
}

export function getClientPrimaryPortfolio(
  loans: Array<{
    status: string;
    balance: number | string;
    portfolio?: { name?: string | null } | null;
  }>,
): string {
  const openLoan = loans.find(
    (loan) =>
      (loan.status === 'ACTIVE' || loan.status === 'OVERDUE') &&
      Number(loan.balance) > 0 &&
      Boolean(loan.portfolio?.name?.trim()),
  );
  if (openLoan?.portfolio?.name?.trim()) {
    return openLoan.portfolio.name.trim();
  }

  const anyLoan = loans.find((loan) => Boolean(loan.portfolio?.name?.trim()));
  if (anyLoan?.portfolio?.name?.trim()) {
    return anyLoan.portfolio.name.trim();
  }

  return 'General';
}

export interface ClientProfileGroup {
  title: string;
  items: Array<{ label: string; value: string }>;
}

function textOrDash(value?: string | null): string {
  const trimmed = value?.trim();
  return trimmed || '—';
}

function fmtLongDate(value?: string | null): string {
  const trimmed = value?.trim();
  if (!trimmed) return '—';
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T12:00:00Z` : trimmed;
  const date = new Date(normalized);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleDateString('es-DO', { dateStyle: 'long', timeZone: 'UTC' });
}

function formatMonthlyIncome(value?: number | null): string {
  if (value == null) return '—';
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  return `RD$ ${amount.toLocaleString('es-DO', { maximumFractionDigits: 2 })}`;
}

function hasValue(value?: string | number | null): boolean {
  if (value == null) return false;
  if (typeof value === 'number') return Number.isFinite(value);
  return value.trim().length > 0;
}

export function buildClientProfileGroups(clientData: ClientDetail): ClientProfileGroup[] {
  const groups: ClientProfileGroup[] = [
    {
      title: 'Identificación y contacto',
      items: [
        { label: 'Cédula', value: formatClientCedula(clientData.identification) },
        { label: 'Teléfono', value: formatClientPhone(clientData.phone) },
        { label: 'Tel. alternativo', value: formatClientPhone(clientData.altPhone) },
        { label: 'Correo electrónico', value: textOrDash(clientData.email) },
        { label: 'Dirección', value: textOrDash(clientData.address) },
        { label: 'Ciudad / Provincia', value: textOrDash(clientData.city) },
        { label: 'Cliente desde', value: fmtLongDate(clientData.createdAt) },
      ],
    },
    {
      title: 'Datos personales',
      items: [
        { label: 'Género', value: textOrDash(clientData.gender) },
        { label: 'Estado civil', value: textOrDash(clientData.maritalStatus) },
        { label: 'Nacionalidad', value: textOrDash(clientData.nationality) },
        { label: 'Fecha de nacimiento', value: fmtLongDate(clientData.birthDate) },
        {
          label: 'Dependientes',
          value: clientData.dependents != null ? String(clientData.dependents) : '—',
        },
        { label: 'Notas', value: formatClientNotesPreview(clientData.notes) },
      ],
    },
  ];

  if (
    hasValue(clientData.incomeType) ||
    hasValue(clientData.occupation) ||
    hasValue(clientData.workplace) ||
    hasValue(clientData.monthlyIncome) ||
    hasValue(clientData.workTenure)
  ) {
    groups.push({
      title: 'Información laboral',
      items: [
        { label: 'Tipo de ingreso', value: textOrDash(clientData.incomeType) },
        { label: 'Ocupación', value: textOrDash(clientData.occupation) },
        { label: 'Lugar de trabajo', value: textOrDash(clientData.workplace) },
        { label: 'Ingreso mensual', value: formatMonthlyIncome(clientData.monthlyIncome) },
        { label: 'Antigüedad', value: textOrDash(clientData.workTenure) },
      ],
    });
  }

  if (
    hasValue(clientData.guarantorName) ||
    hasValue(clientData.guarantorRelation) ||
    hasValue(clientData.guarantorPhone) ||
    hasValue(clientData.guarantorIdentification) ||
    hasValue(clientData.referenceName) ||
    hasValue(clientData.referencePhone)
  ) {
    groups.push({
      title: 'Garante y referencia',
      items: [
        { label: 'Garante', value: textOrDash(clientData.guarantorName) },
        { label: 'Parentesco', value: textOrDash(clientData.guarantorRelation) },
        { label: 'Teléfono garante', value: formatClientPhone(clientData.guarantorPhone) },
        {
          label: 'Cédula garante',
          value: formatClientCedula(clientData.guarantorIdentification),
        },
        { label: 'Referencia personal', value: textOrDash(clientData.referenceName) },
        { label: 'Teléfono referencia', value: formatClientPhone(clientData.referencePhone) },
      ],
    });
  }

  if (hasValue(clientData.creditLimit) || Boolean(clientData.blacklisted)) {
    groups.push({
      title: 'Control de crédito',
      items: [
        {
          label: 'Límite de crédito',
          value: formatMonthlyIncome(clientData.creditLimit),
        },
        {
          label: 'Lista negra',
          value: clientData.blacklisted ? 'Bloqueado en lista negra' : 'Sin restricciones',
        },
        {
          label: 'Motivo de bloqueo',
          value: clientData.blacklisted ? textOrDash(clientData.blacklistReason) : '—',
        },
      ],
    });
  }

  return groups;
}
