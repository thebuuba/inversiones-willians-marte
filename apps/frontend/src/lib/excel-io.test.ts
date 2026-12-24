import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import {
  buildXlsxBytes,
  crc32,
  mapImportedClientRows,
  parseCsvText,
  parseSpreadsheetFile,
  parseXlsxBytes,
} from './excel-io.ts';

function computeValidCedula(first10: string): string {
  const weights = [1, 2, 1, 2, 1, 2, 1, 2, 1, 2];
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const product = Number(first10[i]) * weights[i];
    sum += product >= 10 ? Math.floor(product / 10) + (product % 10) : product;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${first10}${check}`;
}

function buildDeflatedZip(files: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const raw = encoder.encode(file.content);
    const compressed = new Uint8Array(deflateRawSync(raw));
    const checksum = crc32(raw);

    const local = new Uint8Array(30);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 8, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x21, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, compressed.byteLength, true);
    lv.setUint32(22, raw.byteLength, true);
    lv.setUint16(26, nameBytes.byteLength, true);
    lv.setUint16(28, 0, true);
    localParts.push(local, nameBytes, compressed);

    const central = new Uint8Array(46);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 8, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, compressed.byteLength, true);
    cv.setUint32(24, raw.byteLength, true);
    cv.setUint16(28, nameBytes.byteLength, true);
    cv.setUint32(42, offset, true);
    centralParts.push(central, nameBytes);

    offset += local.byteLength + nameBytes.byteLength + compressed.byteLength;
  }

  const concat = (parts: Uint8Array[]) => {
    const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
    const out = new Uint8Array(total);
    let cursor = 0;
    for (const part of parts) {
      out.set(part, cursor);
      cursor += part.byteLength;
    }
    return out;
  };

  const centralDir = concat(centralParts);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralDir.byteLength, true);
  ev.setUint32(16, offset, true);
  return concat([...localParts, centralDir, eocd]);
}

test('buildXlsxBytes produces a genuine stored ZIP xlsx with styles and frozen header', async () => {
  const bytes = buildXlsxBytes([
    {
      name: 'Clientes',
      columns: [
        { header: 'Nombre', key: 'name', type: 'string' },
        { header: 'Monto', key: 'amount', type: 'currency' },
        { header: 'Cuotas', key: 'term', type: 'number' },
        { header: 'Fecha', key: 'date', type: 'date' },
      ],
      rows: [
        { name: 'Juan <Pérez> & "Cía"', amount: 15500.5, term: 6, date: '2026-12-15' },
        { name: 'Ana', amount: 1000, term: 1, date: new Date(Date.UTC(2027, 0, 5)) },
      ],
    },
    {
      name: 'Resumen',
      columns: [{ header: 'Total', key: 'total', type: 'currency' }],
      rows: [{ total: 16500.5 }],
    },
  ]);

  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);

  const decoded = new TextDecoder().decode(bytes);
  assert.match(decoded, /xl\/workbook\.xml/);
  assert.match(decoded, /xl\/worksheets\/sheet1\.xml/);
  assert.match(decoded, /xl\/worksheets\/sheet2\.xml/);
  assert.match(decoded, /state="frozen"/);
  assert.match(decoded, /&quot;RD\$&quot;#,##0\.00/);
  assert.match(decoded, /dd\/mm\/yyyy/);
  assert.match(decoded, /Clientes/);
  assert.match(decoded, /Resumen/);

  const parsed = await parseXlsxBytes(bytes);
  assert.deepEqual(parsed.headers, ['Nombre', 'Monto', 'Cuotas', 'Fecha']);
  assert.equal(parsed.rows.length, 2);
  assert.deepEqual(parsed.rows[0], {
    Nombre: 'Juan <Pérez> & "Cía"',
    Monto: '15500.5',
    Cuotas: '6',
    Fecha: '46371',
  });
  assert.equal(parsed.rows[1].Nombre, 'Ana');
  assert.equal(parsed.rows[1].Monto, '1000');
});

test('parseXlsxBytes reads deflate-compressed entries with sharedStrings and inlineStr', async () => {
  const zip = buildDeflatedZip([
    {
      name: 'xl/sharedStrings.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?>
        <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="3" uniqueCount="3">
          <si><t>Nombre</t></si>
          <si><t>Cédula</t></si>
          <si><r><t>Juan</t></r><r><t> Pérez</t></r></si>
        </sst>`,
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?>
        <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
          <sheetData>
            <row r="1">
              <c r="A1" t="s"><v>0</v></c>
              <c r="B1" t="inlineStr"><is><t>Cédula</t></is></c>
              <c r="C1" t="s"><v>1</v></c>
            </row>
            <row r="2">
              <c r="A2" t="s"><v>2</v></c>
              <c r="B2" t="inlineStr"><is><t>001-1391820-4</t></is></c>
              <c r="C2"><v>42.5</v></c>
            </row>
          </sheetData>
        </worksheet>`,
    },
  ]);

  const parsed = await parseXlsxBytes(zip);
  assert.deepEqual(parsed.headers, ['Nombre', 'Cédula', 'Cédula (2)']);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0]['Nombre'], 'Juan Pérez');
  assert.equal(parsed.rows[0]['Cédula'], '001-1391820-4');
  assert.equal(parsed.rows[0]['Cédula (2)'], '42.5');
});

test('parseCsvText handles BOM, semicolon delimiter, quoted fields, quotes and newlines', () => {
  const csv = '\uFEFFNombre;Apellido;Notas\r\n"Juan";"Pérez";"Hola; ""mundo""\nlínea 2"\r\nAna;Gómez;\r\n\r\n';
  const parsed = parseCsvText(csv);
  assert.deepEqual(parsed.headers, ['Nombre', 'Apellido', 'Notas']);
  assert.equal(parsed.rows.length, 2);
  assert.deepEqual(parsed.rows[0], {
    Nombre: 'Juan',
    Apellido: 'Pérez',
    Notas: 'Hola; "mundo"\nlínea 2',
  });
  assert.deepEqual(parsed.rows[1], { Nombre: 'Ana', Apellido: 'Gómez', Notas: '' });
});

test('parseCsvText auto-detects comma delimiter and quoted commas', () => {
  const parsed = parseCsvText('Name,Amount,City\n"Doe, John","RD$ 1,500.50","Santo Domingo"\n');
  assert.deepEqual(parsed.headers, ['Name', 'Amount', 'City']);
  assert.deepEqual(parsed.rows[0], {
    Name: 'Doe, John',
    Amount: 'RD$ 1,500.50',
    City: 'Santo Domingo',
  });
});

test('mapImportedClientRows maps Spanish and English columns, validates cedula and parses numbers', () => {
  const validCedula = computeValidCedula('0011391820');
  const headers = [
    'Nombre',
    'Apellidos',
    'Cédula',
    'Teléfono',
    'Dirección',
    'Ciudad',
    'Ocupación',
    'Ingreso',
    'Límite de crédito',
    'Notas',
  ];
  const rows = [
    {
      Nombre: 'Juan',
      Apellidos: 'Pérez',
      Cédula: validCedula,
      Teléfono: '809-555-0101',
      Dirección: 'Calle 1',
      Ciudad: 'Santiago',
      Ocupación: 'Comerciante',
      Ingreso: 'RD$ 15,000.50',
      'Límite de crédito': '25,000',
      Notas: 'Cliente puntual',
    },
    {
      Nombre: 'María',
      Apellidos: 'Gómez',
      Cédula: '001-1234',
      Teléfono: '829-555-0202',
      Dirección: '',
      Ciudad: '',
      Ocupación: '',
      Ingreso: '15000,50',
      'Límite de crédito': '',
      Notas: '',
    },
    {
      Nombre: 'Sin',
      Apellidos: '',
      Cédula: '',
      Teléfono: '',
      Dirección: '',
      Ciudad: '',
      Ocupación: '',
      Ingreso: '',
      'Límite de crédito': '',
      Notas: '',
    },
    {
      Nombre: '',
      Apellidos: '',
      Cédula: '',
      Teléfono: '',
      Dirección: '',
      Ciudad: '',
      Ocupación: '',
      Ingreso: '',
      'Límite de crédito': '',
      Notas: '',
    },
  ];

  const mapped = mapImportedClientRows(headers, rows);
  assert.equal(mapped.length, 3);
  assert.equal(mapped[0].rowNumber, 2);
  assert.equal(mapped[0].error, undefined);
  assert.equal(mapped[0].cedulaWarning, undefined);
  assert.equal(mapped[0].data.firstName, 'Juan');
  assert.equal(mapped[0].data.lastName, 'Pérez');
  assert.equal(mapped[0].data.identification, `${validCedula.slice(0, 3)}-${validCedula.slice(3, 10)}-${validCedula.slice(10)}`);
  assert.equal(mapped[0].data.monthlyIncome, 15000.5);
  assert.equal(mapped[0].data.creditLimit, 25000);
  assert.equal(mapped[0].data.notes, 'Cliente puntual');

  assert.equal(mapped[1].rowNumber, 3);
  assert.ok(mapped[1].cedulaWarning);
  assert.equal(mapped[1].data.identification, '001-1234');
  assert.equal(mapped[1].data.monthlyIncome, 15000.5);

  assert.equal(mapped[2].rowNumber, 4);
  assert.match(mapped[2].error ?? '', /apellido/i);
});

test('mapImportedClientRows supports English headers and full name splitting', () => {
  const mapped = mapImportedClientRows(
    ['Full Name', 'Identification', 'Phone', 'Address', 'Occupation', 'Monthly Income', 'Credit Limit', 'Notes'],
    [
      {
        'Full Name': 'Carlos Andrés Martínez',
        Identification: '',
        Phone: '8095550001',
        Address: 'Av. Principal',
        Occupation: 'Ingeniero',
        'Monthly Income': '1,250.75',
        'Credit Limit': '5000',
        Notes: 'OK',
      },
    ],
  );
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].data.firstName, 'Carlos');
  assert.equal(mapped[0].data.lastName, 'Andrés Martínez');
  assert.equal(mapped[0].data.monthlyIncome, 1250.75);
  assert.equal(mapped[0].data.creditLimit, 5000);
});

test('parseSpreadsheetFile detects CSV and XLSX content', async () => {
  const csvResult = await parseSpreadsheetFile({
    name: 'clientes.csv',
    text: async () => 'Nombres;Apellidos\nJuan;Pérez\n',
    arrayBuffer: async () => new ArrayBuffer(0),
  });
  assert.deepEqual(csvResult.headers, ['Nombres', 'Apellidos']);
  assert.equal(csvResult.rows[0].Nombres, 'Juan');

  const xlsx = buildXlsxBytes([
    {
      name: 'Hoja1',
      columns: [{ header: 'Nombre', key: 'name' }],
      rows: [{ name: 'Ana' }],
    },
  ]);
  const xlsxCopy = new Uint8Array(xlsx.length);
  xlsxCopy.set(xlsx);
  const xlsxResult = await parseSpreadsheetFile({
    name: 'clientes.xlsx',
    text: async () => '',
    arrayBuffer: async () => xlsxCopy.buffer,
  });
  assert.deepEqual(xlsxResult.headers, ['Nombre']);
  assert.equal(xlsxResult.rows[0].Nombre, 'Ana');
});

test('parseSpreadsheetFile rejects legacy .xls files with a helpful message', async () => {
  await assert.rejects(
    parseSpreadsheetFile({
      name: 'clientes.xls',
      text: async () => '',
      arrayBuffer: async () => new ArrayBuffer(0),
    }),
    /\.xls/,
  );
});
