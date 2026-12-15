const ISO_DATE_PREFIX = /^(\d{4})-(\d{2})-(\d{2})/;
const UTC_MIDNIGHT = /^\d{4}-\d{2}-\d{2}T00:00:00/;

export function formatReceiptDate(value?: string, options?: { dateOnly?: boolean }): string {
  if (!value) return '—';

  const match = ISO_DATE_PREFIX.exec(value);
  if (match && (options?.dateOnly || value.length === 10 || UTC_MIDNIGHT.test(value))) {
    const [, year, month, day] = match;
    return `${day}/${month}/${year}`;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';

  return parsed.toLocaleDateString('es-DO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Santo_Domingo',
  });
}

export function formatReceiptCedula(value?: string | null): string {
  if (!value) return '—';

  const digits = value.replace(/\D/g, '');
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 10)}-${digits.slice(10)}`;
  }

  return value.trim() || '—';
}

const TERM_LABELS: Record<string, string> = {
  '6m': '6 meses',
  '12m': '12 meses',
  '18m': '18 meses',
  '24m': '24 meses',
  indefinido: 'Indefinido',
};

export function formatReceiptTerm(term?: string | null): string {
  if (!term || !term.trim()) return 'Indefinido';

  const normalized = term.trim();
  const mapped = TERM_LABELS[normalized.toLowerCase()];
  if (mapped) return mapped;

  const match = /^(\d+)m$/i.exec(normalized);
  if (match) {
    const months = Number(match[1]);
    return `${months} ${months === 1 ? 'mes' : 'meses'}`;
  }

  return normalized;
}

export function buildInvestmentReceiptWhatsAppUrl(params: {
  phone?: string | null;
  investorName: string;
  investmentCode: string;
  capitalFormatted: string;
  rate: number;
  monthlyReturnFormatted: string;
  startDateLabel: string;
  termLabel: string;
}): string | null {
  const digits = params.phone?.replace(/\D/g, '') ?? '';
  if (digits.length < 10) return null;

  const waNumber = digits.length === 10 ? `1${digits}` : digits;
  const text = [
    `Saludos, ${params.investorName}.`,
    `Le compartimos el resumen del recibo de su inversión ${params.investmentCode} en Inversiones Willians Marte.`,
    `Capital recibido: ${params.capitalFormatted}.`,
    `Tasa mensual: ${params.rate}%.`,
    `Retorno mensual: ${params.monthlyReturnFormatted}.`,
    `Fecha de inicio: ${params.startDateLabel}.`,
    `Plazo: ${params.termLabel}.`,
    'Gracias por su confianza.',
  ].join('\n');

  return `https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`;
}
