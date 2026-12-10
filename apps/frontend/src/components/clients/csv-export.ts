type CsvValue = string | number | null | undefined;

// Quoting preserves commas, line breaks and quotes. Neutralize spreadsheet formulas
// only in text cells so numeric financial values retain their numeric meaning.
export function buildCsv(headers: string[], rows: CsvValue[][]): string {
  const escape = (value: CsvValue) => {
    const text = String(value ?? '');
    const safe = typeof value === 'string' && /^[\s]*[=+@-]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return '\ufeff' + [headers, ...rows].map((row) => row.map(escape).join(',')).join('\r\n');
}
