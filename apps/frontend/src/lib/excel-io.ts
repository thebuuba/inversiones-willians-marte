import {
  validateDominicanCedula,
  type ImportClientRowDto,
} from '@inversiones/shared';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type ExcelColumnType = 'string' | 'number' | 'currency' | 'date';

export interface ExcelColumn {
  header: string;
  key: string;
  type?: ExcelColumnType;
  width?: number;
}

export interface ExcelSheet {
  name: string;
  columns: ExcelColumn[];
  rows: Array<Record<string, unknown>>;
}

export interface ParsedSpreadsheet {
  headers: string[];
  rows: Record<string, string>[];
}

export interface MappedImportClientRow {
  rowNumber: number;
  data: ImportClientRowDto;
  cedulaWarning?: string;
  error?: string;
}

export interface SpreadsheetFileLike {
  name?: string;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

// ---------------------------------------------------------------------------
// Byte helpers
// ---------------------------------------------------------------------------

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

function encodeUtf8(value: string): Uint8Array {
  return textEncoder.encode(value);
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.byteLength;
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function writeU16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value & 0xffff, true);
}

function writeU32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value >>> 0, true);
}

function readU16(bytes: Uint8Array, offset: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset + offset, 2).getUint16(0, true);
}

function readU32(bytes: Uint8Array, offset: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, true);
}

// ---------------------------------------------------------------------------
// CRC-32 (IEEE)
// ---------------------------------------------------------------------------

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// ---------------------------------------------------------------------------
// XML escaping & sanitization
// ---------------------------------------------------------------------------

function stripInvalidXmlChars(value: string): string {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}

export function escapeXml(value: unknown): string {
  const text = stripInvalidXmlChars(value === null || value === undefined ? '' : String(value));
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function excelColumnName(index: number): string {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const remainder = (n - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function columnIndexFromLetters(letters: string): number {
  let index = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i += 1) {
    index = index * 26 + (upper.charCodeAt(i) - 64);
  }
  return Math.max(0, index - 1);
}

function excelSerialDate(date: Date): number {
  const utc = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const epoch = Date.UTC(1899, 11, 30);
  return Math.round((utc - epoch) / 86_400_000);
}

function parseDateValue(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Already an Excel serial date.
    return new Date(Date.UTC(1899, 11, 30) + Math.round(value * 86_400_000));
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed);
    if (match) {
      return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    }
    if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(trimmed)) {
      const [d, m, y] = trimmed.split('/').map(Number);
      return new Date(Date.UTC(y, m - 1, d));
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function sanitizeSheetNames(sheets: ExcelSheet[]): string[] {
  const used = new Set<string>();
  return sheets.map((sheet, index) => {
    let base = stripInvalidXmlChars(String(sheet.name ?? ''))
      .replace(/[\\/?*[\]:]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!base) base = `Hoja${index + 1}`;
    base = base.slice(0, 31);
    let candidate = base;
    let counter = 2;
    while (used.has(candidate.toLowerCase())) {
      const suffix = ` (${counter})`;
      candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
      counter += 1;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

// ---------------------------------------------------------------------------
// ZIP writer (uncompressed / store method 0)
// ---------------------------------------------------------------------------

interface ZipFileInput {
  name: string;
  data: Uint8Array;
}

const DOS_TIME = 0; // 00:00:00
const DOS_DATE = (2024 - 1980) << 9 | (1 << 5) | 1; // 2024-01-01

function buildZipStore(files: ZipFileInput[]): Uint8Array {
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encodeUtf8(file.name);
    const checksum = crc32(file.data);
    const size = file.data.byteLength;

    const localHeader = new Uint8Array(30);
    const localView = new DataView(localHeader.buffer);
    writeU32(localView, 0, 0x04034b50);
    writeU16(localView, 4, 20);
    writeU16(localView, 6, 0x0800);
    writeU16(localView, 8, 0); // stored
    writeU16(localView, 10, DOS_TIME);
    writeU16(localView, 12, DOS_DATE);
    writeU32(localView, 14, checksum);
    writeU32(localView, 18, size);
    writeU32(localView, 22, size);
    writeU16(localView, 26, nameBytes.byteLength);
    writeU16(localView, 28, 0);

    localChunks.push(localHeader, nameBytes, file.data);

    const centralHeader = new Uint8Array(46);
    const centralView = new DataView(centralHeader.buffer);
    writeU32(centralView, 0, 0x02014b50);
    writeU16(centralView, 4, 20);
    writeU16(centralView, 6, 20);
    writeU16(centralView, 8, 0x0800);
    writeU16(centralView, 10, 0);
    writeU16(centralView, 12, DOS_TIME);
    writeU16(centralView, 14, DOS_DATE);
    writeU32(centralView, 16, checksum);
    writeU32(centralView, 20, size);
    writeU32(centralView, 24, size);
    writeU16(centralView, 28, nameBytes.byteLength);
    writeU16(centralView, 30, 0);
    writeU16(centralView, 32, 0);
    writeU16(centralView, 34, 0);
    writeU16(centralView, 36, 0);
    writeU32(centralView, 38, 0);
    writeU32(centralView, 42, offset);

    centralChunks.push(centralHeader, nameBytes);
    offset += localHeader.byteLength + nameBytes.byteLength + size;
  }

  const centralDirectory = concatBytes(centralChunks);
  const centralOffset = offset;
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  writeU32(eocdView, 0, 0x06054b50);
  writeU16(eocdView, 4, 0);
  writeU16(eocdView, 6, 0);
  writeU16(eocdView, 8, files.length);
  writeU16(eocdView, 10, files.length);
  writeU32(eocdView, 12, centralDirectory.byteLength);
  writeU32(eocdView, 16, centralOffset);
  writeU16(eocdView, 20, 0);

  return concatBytes([...localChunks, centralDirectory, eocd]);
}

// ---------------------------------------------------------------------------
// XLSX writer
// ---------------------------------------------------------------------------

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="&quot;RD$&quot;#,##0.00"/>
    <numFmt numFmtId="165" formatCode="dd/mm/yyyy"/>
  </numFmts>
  <fonts count="2">
    <font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>
    <font><b/><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE6F6F3"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left/><right/><top/><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="5">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center"/>
    </xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
  <dxfs count="0"/>
  <tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>
</styleSheet>`;

function estimateCellDisplayLength(value: unknown, type?: ExcelColumnType): number {
  if (value === null || value === undefined) return 0;
  if (type === 'currency') {
    const n = Number(value);
    return Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).length + 4 : String(value).length;
  }
  if (type === 'date' || value instanceof Date) return 10;
  if (type === 'number') {
    const n = Number(value);
    return Number.isFinite(n) ? String(n).length : String(value).length;
  }
  return String(value).length;
}

export function buildXlsxBytes(sheets: ExcelSheet[]): Uint8Array {
  const safeSheets = sheets.length ? sheets : [{ name: 'Hoja1', columns: [], rows: [] }];
  const sheetNames = sanitizeSheetNames(safeSheets);

  const sharedStrings: string[] = [];
  const sharedStringIndex = new Map<string, number>();
  let sharedStringCount = 0;

  const getSharedString = (value: string): number => {
    sharedStringCount += 1;
    const existing = sharedStringIndex.get(value);
    if (existing !== undefined) return existing;
    const index = sharedStrings.length;
    sharedStrings.push(value);
    sharedStringIndex.set(value, index);
    return index;
  };

  const sheetXmls: string[] = [];

  safeSheets.forEach((sheet) => {
    const columns = sheet.columns ?? [];
    const rows = sheet.rows ?? [];
    const widths = columns.map((column) => {
      let maxLength = String(column.header ?? '').length;
      for (const row of rows) {
        const length = estimateCellDisplayLength(row?.[column.key], column.type);
        if (length > maxLength) maxLength = length;
      }
      const autoWidth = Math.min(60, Math.max(10, maxLength + 2));
      return column.width && column.width > 0 ? Math.max(autoWidth, column.width) : autoWidth;
    });

    const colsXml = columns.length
      ? `<cols>${columns
          .map(
            (_, idx) =>
              `<col min="${idx + 1}" max="${idx + 1}" width="${widths[idx]}" customWidth="1"/>`,
          )
          .join('')}</cols>`
      : '';

    const rowXmls: string[] = [];

    // Header row (frozen).
    if (columns.length) {
      const headerCells = columns
        .map((column, colIndex) => {
          const ref = `${excelColumnName(colIndex)}1`;
          const sstIndex = getSharedString(String(column.header ?? ''));
          return `<c r="${ref}" s="1" t="s"><v>${sstIndex}</v></c>`;
        })
        .join('');
      rowXmls.push(`<row r="1" spans="1:${columns.length}" ht="18" customHeight="1">${headerCells}</row>`);
    }

    rows.forEach((row, rowIndex) => {
      const excelRow = rowIndex + 2;
      const cells: string[] = [];
      columns.forEach((column, colIndex) => {
        const ref = `${excelColumnName(colIndex)}${excelRow}`;
        const value = row?.[column.key];
        if (value === null || value === undefined || value === '') return;
        const type = column.type ?? 'string';

        if (type === 'date') {
          const parsed = parseDateValue(value);
          if (parsed) {
            cells.push(`<c r="${ref}" s="4"><v>${excelSerialDate(parsed)}</v></c>`);
            return;
          }
          const idx = getSharedString(String(value));
          cells.push(`<c r="${ref}" t="s"><v>${idx}</v></c>`);
          return;
        }

        if (type === 'currency' || type === 'number') {
          const numeric = typeof value === 'number' ? value : Number(String(value).replace(/[^\d.,-]/g, '').replace(/,/g, ''));
          if (Number.isFinite(numeric) && String(value).trim() !== '') {
            const style = type === 'currency' ? 2 : 3;
            cells.push(`<c r="${ref}" s="${style}"><v>${numeric}</v></c>`);
            return;
          }
          if (type === 'number' || type === 'currency') {
            // Non-numeric values are preserved as text rather than silently dropped.
            const idx = getSharedString(String(value));
            cells.push(`<c r="${ref}" t="s"><v>${idx}</v></c>`);
            return;
          }
        }

        if (typeof value === 'boolean') {
          cells.push(`<c r="${ref}" t="b"><v>${value ? 1 : 0}</v></c>`);
          return;
        }

        const idx = getSharedString(String(value));
        cells.push(`<c r="${ref}" t="s"><v>${idx}</v></c>`);
      });
      if (cells.length) {
        rowXmls.push(`<row r="${excelRow}">${cells.join('')}</row>`);
      }
    });

    const dimension = columns.length
      ? `A1:${excelColumnName(columns.length - 1)}${Math.max(1, rows.length + 1)}`
      : 'A1';

    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="${dimension}"/>
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
      <selection pane="bottomLeft" activeCell="A2" sqref="A2"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="15"/>
  ${colsXml}
  <sheetData>${rowXmls.join('')}</sheetData>
  <pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>
</worksheet>`;
    sheetXmls.push(xml);
  });

  const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStringCount}" uniqueCount="${sharedStrings.length}">
  ${sharedStrings
    .map((value) => `<si><t xml:space="preserve">${escapeXml(value)}</t></si>`)
    .join('')}
</sst>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews>
  <sheets>
    ${sheetNames
      .map(
        (name, index) =>
          `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
      )
      .join('')}
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${safeSheets
    .map(
      (_, index) =>
        `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
    )
    .join('')}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId${safeSheets.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
  ${safeSheets
    .map(
      (_, index) =>
        `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('')}
</Types>`;

  const files: ZipFileInput[] = [
    { name: '[Content_Types].xml', data: encodeUtf8(contentTypesXml) },
    { name: '_rels/.rels', data: encodeUtf8(rootRelsXml) },
    { name: 'xl/workbook.xml', data: encodeUtf8(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: encodeUtf8(workbookRelsXml) },
    { name: 'xl/styles.xml', data: encodeUtf8(STYLES_XML) },
    { name: 'xl/sharedStrings.xml', data: encodeUtf8(sharedStringsXml) },
    ...sheetXmls.map((xml, index) => ({
      name: `xl/worksheets/sheet${index + 1}.xml`,
      data: encodeUtf8(xml),
    })),
  ];

  return buildZipStore(files);
}

export function downloadWorkbookXlsx(filename: string, sheets: ExcelSheet[]): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('La descarga de Excel requiere un navegador.');
  }
  const bytes = buildXlsxBytes(sheets);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const name = /\.xlsx$/i.test(filename) ? filename : `${filename}.xlsx`;
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------------------
// ZIP reader (store method 0 + deflate method 8)
// ---------------------------------------------------------------------------

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  const minimum = Math.max(0, bytes.length - 65557);
  for (let offset = bytes.length - 22; offset >= minimum; offset -= 1) {
    if (readU32(bytes, offset) === 0x06054b50) return offset;
  }
  return -1;
}

function readZipEntries(bytes: Uint8Array): Map<string, ZipEntry> {
  const entries = new Map<string, ZipEntry>();
  if (bytes.length < 22) throw new Error('El archivo no es un libro .xlsx válido.');
  const eocdOffset = findEndOfCentralDirectory(bytes);
  if (eocdOffset < 0) throw new Error('El archivo ZIP está incompleto o dañado.');

  const totalEntries = readU16(bytes, eocdOffset + 10);
  const centralOffset = readU32(bytes, eocdOffset + 16);

  let cursor = centralOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > bytes.length || readU32(bytes, cursor) !== 0x02014b50) break;
    const method = readU16(bytes, cursor + 10);
    const compressedSize = readU32(bytes, cursor + 20);
    const uncompressedSize = readU32(bytes, cursor + 24);
    const nameLength = readU16(bytes, cursor + 28);
    const extraLength = readU16(bytes, cursor + 30);
    const commentLength = readU16(bytes, cursor + 32);
    const localHeaderOffset = readU32(bytes, cursor + 42);
    const name = textDecoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    entries.set(name, { name, method, compressedSize, uncompressedSize, localHeaderOffset });
    cursor += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

async function inflateRawBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Este entorno no soporta la descompresión DEFLATE integrada.');
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const stream = new Blob([copy])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>);
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

async function readZipEntryBytes(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  const offset = entry.localHeaderOffset;
  if (offset + 30 > bytes.length || readU32(bytes, offset) !== 0x04034b50) {
    throw new Error('Encabezado local ZIP inválido.');
  }
  const nameLength = readU16(bytes, offset + 26);
  const extraLength = readU16(bytes, offset + 28);
  const dataStart = offset + 30 + nameLength + extraLength;
  const compressed = bytes.subarray(dataStart, dataStart + entry.compressedSize);
  if (entry.method === 0) return compressed;
  if (entry.method === 8) return inflateRawBytes(compressed);
  throw new Error(`Método de compresión ZIP no soportado (${entry.method}).`);
}

// ---------------------------------------------------------------------------
// XLSX reader
// ---------------------------------------------------------------------------

function parseSharedStringsXml(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g;
  let match: RegExpExecArray | null;
  while ((match = siRegex.exec(xml)) !== null) {
    if (match[0].endsWith('/>')) {
      strings.push('');
      continue;
    }
    const inner = match[1] ?? '';
    let combined = '';
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      if (tMatch[0].endsWith('/>')) continue;
      combined += decodeXmlEntities(tMatch[1] ?? '');
    }
    strings.push(combined);
  }
  return strings;
}

function extractInlineText(inner: string): string {
  let text = '';
  const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g;
  let match: RegExpExecArray | null;
  while ((match = tRegex.exec(inner)) !== null) {
    if (match[0].endsWith('/>')) continue;
    text += decodeXmlEntities(match[1] ?? '');
  }
  return text;
}

function parseWorksheetRows(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRegex = /<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const inner = rowMatch[1] ?? '';
    const row: string[] = [];
    let nextColumn = 0;
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(inner)) !== null) {
      const attrs = cellMatch[1] ?? '';
      const body = cellMatch[2] ?? '';
      const refMatch = /\br\s*=\s*"([^"]+)"/.exec(attrs);
      const columnLetters = refMatch ? /^([A-Za-z]+)/.exec(refMatch[1])?.[1] : null;
      const columnIndex = columnLetters ? columnIndexFromLetters(columnLetters) : nextColumn;
      nextColumn = columnIndex + 1;
      const typeMatch = /\bt\s*=\s*"([^"]+)"/.exec(attrs);
      const type = typeMatch?.[1] ?? 'n';
      let value = '';

      if (type === 'inlineStr') {
        value = extractInlineText(body);
      } else {
        const valueMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
        const raw = valueMatch ? decodeXmlEntities(valueMatch[1] ?? '') : '';
        if (type === 's') {
          const idx = Number.parseInt(raw, 10);
          value = Number.isFinite(idx) ? sharedStrings[idx] ?? '' : '';
        } else if (type === 'b') {
          value = raw === '1' ? 'TRUE' : raw === '0' ? 'FALSE' : raw;
        } else {
          value = raw;
        }
      }
      while (row.length < columnIndex) row.push('');
      row[columnIndex] = value;
    }
    if (row.length > 0) rows.push(row);
  }
  return rows;
}

function buildHeadersFromRow(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((cell, index) => {
    const base = String(cell ?? '').trim() || `Columna ${index + 1}`;
    const key = base.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

function rowsToRecords(headers: string[], matrix: string[][]): ParsedSpreadsheet {
  const rows = matrix
    .filter((cells) => cells.some((cell) => String(cell ?? '').trim() !== ''))
    .map((cells) => {
      const record: Record<string, string> = {};
      headers.forEach((header, index) => {
        record[header] = String(cells[index] ?? '').trim();
      });
      return record;
    });
  return { headers, rows };
}

export async function parseXlsxBytes(
  bytes: Uint8Array | ArrayBuffer,
): Promise<ParsedSpreadsheet> {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const entries = readZipEntries(data);

  const findEntry = (predicate: (name: string) => boolean): ZipEntry | undefined => {
    for (const entry of entries.values()) {
      if (predicate(entry.name)) return entry;
    }
    return undefined;
  };

  let sharedStrings: string[] = [];
  const sharedEntry = findEntry((name) => /(?:^|\/)sharedStrings\.xml$/i.test(name));
  if (sharedEntry) {
    const sharedBytes = await readZipEntryBytes(data, sharedEntry);
    sharedStrings = parseSharedStringsXml(textDecoder.decode(sharedBytes));
  }

  const sheetEntry =
    findEntry((name) => /(?:^|\/)worksheets\/sheet1\.xml$/i.test(name)) ??
    findEntry((name) => /(?:^|\/)worksheets\/[^/]+\.xml$/i.test(name));
  if (!sheetEntry) throw new Error('El archivo .xlsx no contiene hojas de cálculo.');

  const sheetBytes = await readZipEntryBytes(data, sheetEntry);
  const sheetXml = textDecoder.decode(sheetBytes);
  const matrix = parseWorksheetRows(sheetXml, sharedStrings).filter((cells) =>
    cells.some((cell) => String(cell ?? '').trim() !== ''),
  );
  if (matrix.length === 0) return { headers: [], rows: [] };

  const maxColumns = matrix.reduce((max, cells) => Math.max(max, cells.length), 0);
  const headerCells = [...matrix[0]];
  while (headerCells.length < maxColumns) headerCells.push('');
  const headers = buildHeadersFromRow(headerCells);
  return rowsToRecords(headers, matrix.slice(1));
}

// ---------------------------------------------------------------------------
// CSV reader
// ---------------------------------------------------------------------------

function detectCsvDelimiter(text: string): string {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (ch === '\n' || ch === '\r') break;
      if (ch in counts) counts[ch] += 1;
    }
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] > 0 ? best[0] : ',';
}

export function parseCsvText(text: string): ParsedSpreadsheet {
  const input = String(text ?? '').replace(/^\uFEFF/, '');
  if (!input.trim()) return { headers: [], rows: [] };
  const delimiter = detectCsvDelimiter(input);
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const pushField = () => {
    row.push(field.trim());
    field = '';
  };
  const pushRow = () => {
    pushField();
    if (row.some((cell) => cell !== '')) records.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      pushField();
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i += 1;
      pushRow();
    } else if (ch === '\n') {
      pushRow();
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) pushRow();

  if (records.length === 0) return { headers: [], rows: [] };
  const maxColumns = records.reduce((max, cells) => Math.max(max, cells.length), 0);
  const headerCells = [...records[0]];
  while (headerCells.length < maxColumns) headerCells.push('');
  const headers = buildHeadersFromRow(headerCells);
  return rowsToRecords(headers, records.slice(1));
}

export async function parseSpreadsheetFile(
  file: SpreadsheetFileLike | File,
): Promise<ParsedSpreadsheet> {
  const filename = String(file?.name ?? '').toLowerCase();
  if (filename.endsWith('.csv') || filename.endsWith('.txt')) {
    return parseCsvText(await file.text());
  }
  if (filename.endsWith('.xlsx')) {
    const buffer = await file.arrayBuffer();
    return parseXlsxBytes(new Uint8Array(buffer));
  }
  if (filename.endsWith('.xls')) {
    throw new Error('El formato .xls antiguo no es compatible. Guarde el archivo como .xlsx o .csv.');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return parseXlsxBytes(bytes);
  }
  return parseCsvText(textDecoder.decode(bytes));
}

// ---------------------------------------------------------------------------
// Client import mapping
// ---------------------------------------------------------------------------

export function normalizeHeaderKey(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function parseImportedNumber(value: string): number | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  let cleaned = raw.replace(/RD\$/gi, '').replace(/[^\d.,-]/g, '');
  if (!cleaned) return null;
  const negative = cleaned.startsWith('-');
  cleaned = cleaned.replace(/-/g, '');

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  if (hasComma && hasDot) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma || hasDot) {
    const sep = hasComma ? ',' : '.';
    const parts = cleaned.split(sep);
    if (parts.length > 2) {
      cleaned = parts.join('');
    } else {
      const decimals = parts[1] ?? '';
      if (decimals.length === 3 && parts[0].length >= 1 && parts[0].length <= 3) {
        cleaned = parts.join('');
      } else {
        cleaned = `${parts[0]}.${decimals}`;
      }
    }
  }

  const numeric = Number(cleaned);
  if (!Number.isFinite(numeric)) return null;
  return negative ? -Math.abs(numeric) : numeric;
}

const CLIENT_IMPORT_ALIASES = {
  firstName: ['nombre', 'nombres', 'primer nombre', 'first name', 'firstname', 'name'],
  lastName: ['apellido', 'apellidos', 'segundo apellido', 'last name', 'lastname', 'surname'],
  fullName: ['nombre completo', 'nombres completos', 'full name', 'fullname'],
  identification: [
    'cedula',
    'identificacion',
    'identification',
    'documento',
    'cedula de identidad',
    'no cedula',
    'numero de cedula',
    'ci',
  ],
  phone: [
    'telefono',
    'celular',
    'phone',
    'movil',
    'whatsapp',
    'telefono principal',
    'tel',
  ],
  altPhone: [
    'telefono alternativo',
    'otro telefono',
    'telefono secundario',
    'alt phone',
    'altphone',
    'telefono 2',
  ],
  email: ['correo', 'email', 'correo electronico', 'e mail', 'mail'],
  address: ['direccion', 'address', 'domicilio'],
  city: ['ciudad', 'city', 'municipio'],
  occupation: ['ocupacion', 'trabajo', 'occupation', 'profesion', 'oficio'],
  monthlyIncome: [
    'ingreso',
    'ingresos',
    'ingreso mensual',
    'salario',
    'sueldo',
    'monthly income',
    'monthlyincome',
    'income',
  ],
  creditLimit: [
    'limite de credito',
    'limite credito',
    'credit limit',
    'creditlimit',
    'limite',
  ],
  notes: ['notas', 'notes', 'observaciones', 'comentarios', 'comentario'],
} as const;

type ClientImportField = keyof typeof CLIENT_IMPORT_ALIASES;

function valueOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function mapImportedClientRows(
  headers: string[],
  rows: Record<string, string>[],
): MappedImportClientRow[] {
  const normalizedHeaders = headers.map((header) => ({
    raw: header,
    key: normalizeHeaderKey(header),
  }));
  const aliasSets = Object.fromEntries(
    Object.entries(CLIENT_IMPORT_ALIASES).map(([field, aliases]) => [
      field,
      new Set(aliases.map((alias) => normalizeHeaderKey(alias))),
    ]),
  ) as Record<ClientImportField, Set<string>>;

  const resolveColumn = (field: ClientImportField): string | null => {
    const aliases = aliasSets[field];
    const found = normalizedHeaders.find((header) => aliases.has(header.key));
    return found ? found.raw : null;
  };

  const columnMap = Object.fromEntries(
    (Object.keys(CLIENT_IMPORT_ALIASES) as ClientImportField[]).map((field) => [
      field,
      resolveColumn(field),
    ]),
  ) as Record<ClientImportField, string | null>;

  const mapped: MappedImportClientRow[] = [];

  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const rawValues = Object.values(row ?? {});
    if (rawValues.every((value) => String(value ?? '').trim() === '')) return;

    const read = (field: ClientImportField): string => {
      const column = columnMap[field];
      if (!column) return '';
      return String(row?.[column] ?? '').trim();
    };

    let firstName = read('firstName');
    let lastName = read('lastName');
    if ((!firstName || !lastName) && columnMap.fullName) {
      const fullName = read('fullName');
      if (fullName) {
        const parts = fullName.split(/\s+/).filter(Boolean);
        if (!firstName && parts.length > 0) firstName = parts[0];
        if (!lastName && parts.length > 1) lastName = parts.slice(1).join(' ');
      }
    }

    const identificationRaw = read('identification');
    let identification: string | null = valueOrNull(identificationRaw);
    let cedulaWarning: string | undefined;
    if (identificationRaw) {
      const validation = validateDominicanCedula(identificationRaw);
      if (validation.valid) {
        identification = validation.formatted;
      } else {
        cedulaWarning = validation.reason ?? 'La cédula no es válida.';
      }
    }

    const monthlyIncome = parseImportedNumber(read('monthlyIncome'));
    const creditLimit = parseImportedNumber(read('creditLimit'));

    const data: ImportClientRowDto = {
      firstName,
      lastName,
      identification,
      phone: valueOrNull(read('phone')),
      altPhone: valueOrNull(read('altPhone')),
      email: valueOrNull(read('email')),
      address: valueOrNull(read('address')),
      city: valueOrNull(read('city')),
      occupation: valueOrNull(read('occupation')),
      monthlyIncome,
      creditLimit,
      notes: valueOrNull(read('notes')),
    };

    let error: string | undefined;
    if (!firstName && !lastName) {
      error = 'Nombre y apellido son obligatorios.';
    } else if (!firstName) {
      error = 'El nombre es obligatorio.';
    } else if (!lastName) {
      error = 'El apellido es obligatorio.';
    }

    const result: MappedImportClientRow = { rowNumber, data };
    if (cedulaWarning) result.cedulaWarning = cedulaWarning;
    if (error) result.error = error;
    mapped.push(result);
  });

  return mapped;
}
