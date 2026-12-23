import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { LoanRequestItem } from '@inversiones/shared';
import { buildRequestPrintDocument } from './request-print-document.ts';

const request: LoanRequestItem = {
  id: 'request-1',
  code: 'SOL-0042',
  firstName: 'Ana',
  lastName: 'Pérez',
  identification: '001-1234567-8',
  phone: '809-555-0100',
  reference: 'María Rodríguez',
  amount: 25000,
  description: 'Capital de trabajo.\nCompra de inventario.',
  status: 'PENDING',
  createdById: 'user-1',
  createdAt: '2026-12-01T12:00:00.000Z',
  updatedAt: '2026-12-01T12:00:00.000Z',
};

test('escapes HTML in every rendered user field, including the document title', () => {
  const payload = `<img src=x onerror="alert('XSS')"> & </title><script>attack()</script>`;
  const escaped = '&lt;img src=x onerror=&quot;alert(&#039;XSS&#039;)&quot;&gt; &amp; &lt;/title&gt;&lt;script&gt;attack()&lt;/script&gt;';
  const fields = [
    'firstName',
    'lastName',
    'identification',
    'phone',
    'reference',
    'description',
  ] as const;

  for (const field of fields) {
    const html = buildRequestPrintDocument({ ...request, [field]: payload });
    assert.ok(html.includes(escaped), `${field} must escape all HTML metacharacters`);
    assert.ok(!html.includes(payload), `${field} must never interpolate raw HTML`);
    assert.doesNotMatch(html, /<img\b|<script\b/i);
    if (field === 'firstName' || field === 'lastName') {
      const name = field === 'firstName' ? `${escaped} Pérez` : `Ana ${escaped}`;
      assert.ok(html.includes(`<title>Solicitud de préstamo · ${name}</title>`));
      assert.ok(html.includes(`<h2 class="applicant-name">${name}</h2>`));
    }
  }
});

test('renders the editorial Letter sheet with crisp typography and ruled sections', () => {
  const html = buildRequestPrintDocument(request);

  for (const content of [
    '<!DOCTYPE html>',
    '<html lang="es">',
    '<meta charset="utf-8">',
    '<title>Solicitud de préstamo · Ana Pérez</title>',
    '<main class="sheet">',
    '<div class="accent-bar" aria-hidden="true"></div>',
    '<header class="header-band">',
    'Inversiones Willians Marte',
    'Solicitud de préstamo',
    'Fecha de emisión',
    'Solicitante',
    'Monto solicitado',
    'Datos del solicitante',
    'Propósito / Descripción',
    '<h2 class="applicant-name">Ana Pérez</h2>',
    '<p class="amount">RD$25,000</p>',
    `<div class="description">${request.description}</div>`,
    '@page { size: letter portrait; margin: 16mm 18mm; }',
    "font-family: 'Segoe UI', Arial, Helvetica, sans-serif;",
    'font-size: 13.5px;',
    'font-weight: 600;',
    'text-rendering: geometricPrecision;',
    'font-variant-numeric: tabular-nums;',
    '-webkit-print-color-adjust: exact;',
    'print-color-adjust: exact;',
    'height: 4px; background: #0D9488; margin-bottom: 18px;',
    'font-size: 20px; font-weight: 800; letter-spacing: -0.02em;',
    'letter-spacing: 0.12em;',
    'letter-spacing: 0.08em;',
    'letter-spacing: 0.1em;',
    'font-size: 26px; font-weight: 800; line-height: 1.15;',
    'font-size: 30px; font-weight: 800; line-height: 1.1;',
    'border-top: 2px solid #000000;',
    'border-bottom: 1px solid #CBD5E1;',
    'border-top: 1.5px solid #0F172A;',
    'border-left: 3px solid #0D9488;',
    'padding: 22px 0;',
    'padding: 13px 0;',
    'padding: 4px 0 4px 16px;',
    'line-height: 1.65;',
    'white-space: pre-wrap;',
    'background: #ffffff;',
    'color: #000000;',
  ]) {
    assert.ok(html.includes(content), `missing print content: ${content}`);
  }

  assert.match(html, /\.header-band\s*\{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\) auto;/);
  assert.match(html, /\.document-meta\s*\{[^}]*text-align: right;/);
  assert.match(html, /\.date-label\s*\{[^}]*color: #475569;[^}]*font-size: 10px;[^}]*font-weight: 800;/);
  assert.match(html, /\.received\s*\{[^}]*font-size: 13\.5px;[^}]*font-weight: 700;/);
  assert.match(html, /\.executive-summary\s*\{[^}]*display: grid;[^}]*grid-template-columns:[^;]+;[^}]*margin-top: 18px;/);
  assert.match(html, /\.eyebrow\s*\{[^}]*color: #0D9488;/);
  assert.match(html, /\.amount-summary\s*\{[^}]*text-align: right;/);
  assert.match(html, /\.amount-summary \.eyebrow\s*\{[^}]*color: #475569;/);
  assert.match(html, /\.section-title\s*\{[^}]*color: #0D9488;[^}]*font-size: 11px;[^}]*font-weight: 800;[^}]*text-transform: uppercase;/);
  assert.match(html, /\.data-grid\s*\{[^}]*display: grid;[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[^}]*column-gap: 28px;/);
  assert.match(html, /\.data-cell\s*\{[^}]*break-inside: avoid;/);
  assert.match(html, /\.description\s*\{[^}]*font-size: 14px;[^}]*font-weight: 600;/);
  assert.match(html, /\.sheet\s*\{[^}]*display: flex;[^}]*flex-direction: column;[^}]*min-height: 247mm;/);
  assert.match(html, /\.footer\s*\{[^}]*margin-top: auto;[^}]*padding-top: 12px;[^}]*border-top: 1px solid #CBD5E1;/);
  assert.match(html, /<footer class="footer">\s*<span>Inversiones Willians Marte<\/span>\s*<span class="footer-meta">Impreso el [^<]+<\/span>\s*<\/footer>/);
});

test('renders exactly the four applicant fields and localized request dates', () => {
  const html = buildRequestPrintDocument(request);
  const createdAt = new Date(request.createdAt);
  const receivedDate = createdAt.toLocaleDateString('es-DO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const shortDate = createdAt.toLocaleDateString('es-DO');

  assert.ok(html.includes(`<p class="received">${receivedDate}</p>`));
  assert.equal((html.match(/class="data-cell"/g) ?? []).length, 4);
  assert.equal((html.match(/<dd>/g) ?? []).length, 4);
  assert.deepEqual(
    Array.from(html.matchAll(/<dt>([^<]+)<\/dt><dd>([^<]+)<\/dd>/g), ([, label, value]) => [label, value]),
    [
      ['Cédula', request.identification],
      ['Teléfono', request.phone],
      ['Referente', request.reference],
      ['Fecha de solicitud', shortDate],
    ],
  );
});

test('never renders rounded wireframe cards, circular emblems, legacy colors or shadows', () => {
  const html = buildRequestPrintDocument(request);
  assert.doesNotMatch(html, /#(?:F6FAF7|173D2C|EEF8F1|2F7654|5C6D63)\b|box-shadow|border-radius|brand-emblem|>IW<|\bborder\s*:/i);
});

test('omits signatures, request codes and all status text for every supported status', () => {
  const statuses = [
    'PENDING',
    'UNDER_REVIEW',
    'APPROVED',
    'REJECTED',
  ] as const;

  for (const status of statuses) {
    const html = buildRequestPrintDocument({ ...request, status });
    for (const forbidden of [
      'Firma del solicitante',
      'Evaluación y aprobación',
      'Firma',
      'SOL-0042',
      'Código',
      'Pendiente',
      'En revisión',
      'Aprobada',
      'Rechazada',
      'Estado actual',
      ...statuses,
    ]) {
      assert.ok(!html.includes(forbidden), `${status} must omit ${forbidden} everywhere`);
    }
    assert.doesNotMatch(html, /signature|status-badge|code-pill|_{3,}/i);
  }
});

test('never interpolates code or status, even when they contain unexpected HTML', () => {
  const payload = '</title><script>excludedField()</script>';
  const html = buildRequestPrintDocument({
    ...request,
    code: payload,
    status: payload as LoanRequestItem['status'],
  });

  assert.doesNotMatch(html, /excludedField|<script\b|&lt;script|SOL-0042|Código|Estado actual/i);
});

test('keeps the shared display placeholders for incomplete requests', () => {
  const html = buildRequestPrintDocument({
    ...request,
    firstName: null,
    lastName: null,
    amount: null,
    identification: null,
    phone: null,
    reference: null,
    description: '   ',
  });

  assert.ok(html.includes('Sin nombre'));
  assert.ok(html.includes('Monto sin indicar'));
  assert.ok(html.includes('Sin descripción registrada.'));
  assert.equal((html.match(/<dd>—<\/dd>/g) ?? []).length, 3);
});

test('drawer delegates printing to printHtmlDocument without popups', () => {
  const drawer = readFileSync(new URL('./request-detail-drawer.tsx', import.meta.url), 'utf8');

  assert.match(drawer, /import \{ buildRequestPrintDocument \} from '\.\/request-print-document';/);
  assert.match(drawer, /import \{ printHtmlDocument \} from '@\/lib\/print-document';/);
  assert.match(drawer, /printHtmlDocument\(buildRequestPrintDocument\(data\), \{ title \}\);/);
  assert.match(drawer, /useShortcutAction\('print', handlePrint, \{ enabled: isOpen && Boolean\(data\), priority: 15 \}\);/);
  assert.doesNotMatch(drawer, /window\.open\('', '_blank'\)/);
  assert.doesNotMatch(drawer, /printStatusColors|getPrintableStatus|escapeHtml|<!DOCTYPE|<style>/);
});
