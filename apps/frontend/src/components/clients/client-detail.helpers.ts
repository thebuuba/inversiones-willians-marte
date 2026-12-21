import type { ClientDetail } from '@inversiones/shared';
import { formatClientNotesPreview } from './client-notes';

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

  return groups;
}
