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

test('escapes HTML in every dynamic request field, including unknown statuses', () => {
  const payload = `<img src=x onerror="alert('XSS')"> & </title><script>attack()</script>`;
  const escaped = '&lt;img src=x onerror=&quot;alert(&#039;XSS&#039;)&quot;&gt; &amp; &lt;/title&gt;&lt;script&gt;attack()&lt;/script&gt;';
  const fields = [
    'firstName',
    'lastName',
    'code',
    'identification',
    'phone',
    'reference',
    'description',
    'status',
  ] as const;

  for (const field of fields) {
    const html = buildRequestPrintDocument({ ...request, [field]: payload });
    assert.ok(html.includes(escaped), `${field} must escape all HTML metacharacters`);
    assert.ok(!html.includes(payload), `${field} must never interpolate raw HTML`);
    assert.doesNotMatch(html, /<img\b|<script\b/i);
  }
});

test('renders the Polymet print structure with crisp Letter typography and borders', () => {
  const html = buildRequestPrintDocument(request);

  for (const content of [
    '<!DOCTYPE html>',
    '<html lang="es">',
    'Inversiones Willians Marte',
    'Solicitud de préstamo',
    'Monto solicitado',
    'Datos del solicitante y registro',
    'Propósito / Descripción',
    'Firma del solicitante',
    'Evaluación y aprobación · IWM',
    'Documento oficial de solicitud',
    'Generado el',
    'Ana Pérez',
    'SOL-0042',
    'RD$25,000',
    request.description!,
    'size: letter portrait; margin: 14mm;',
    "font-family: 'Segoe UI', Arial, Helvetica, sans-serif;",
    'font-size: 13.5px;',
    'font-weight: 600;',
    'text-rendering: geometricPrecision;',
    'font-variant-numeric: tabular-nums;',
    '-webkit-print-color-adjust: exact;',
    'print-color-adjust: exact;',
    'border-bottom: 3px solid #0D9488;',
    'border-left: 5px solid #0D9488;',
    'border: 1.5px solid #0F172A;',
    'border: 1.5px solid #CBD5E1;',
    'border-top: 1.5px solid #000000;',
    'white-space: pre-wrap;',
    'background: #ffffff;',
    'color: #000000;',
  ]) {
    assert.ok(html.includes(content), `missing print content: ${content}`);
  }

  assert.equal((html.match(/class="data-cell"/g) ?? []).length, 6);
  for (const label of ['Cédula', 'Teléfono', 'Referente', 'Código', 'Fecha de solicitud', 'Estado actual']) {
    assert.ok(html.includes(`<dt>${label}</dt>`));
  }
});

test('never renders legacy green colors or shadows', () => {
  const html = buildRequestPrintDocument(request);
  assert.doesNotMatch(html, /#(?:F6FAF7|173D2C|EEF8F1|2F7654|5C6D63)\b|box-shadow/i);
});

test('prints every supported status as a readable high contrast badge', () => {
  const statuses = [
    ['PENDING', 'Pendiente'],
    ['UNDER_REVIEW', 'En revisión'],
    ['APPROVED', 'Aprobada'],
    ['REJECTED', 'Rechazada'],
  ] as const;

  for (const [status, label] of statuses) {
    const html = buildRequestPrintDocument({ ...request, status });
    assert.ok(html.includes(`<div class="status-badge">${label}</div>`));
    assert.ok(html.includes(`<dt>Estado actual</dt><dd>${label}</dd>`));
  }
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

test('drawer delegates printing and isolates and closes the print window', () => {
  const drawer = readFileSync(new URL('./request-detail-drawer.tsx', import.meta.url), 'utf8');

  assert.match(drawer, /import \{ buildRequestPrintDocument \} from '\.\/request-print-document';/);
  assert.match(drawer, /win\.document\.write\(buildRequestPrintDocument\(data\)\);/);
  assert.match(drawer, /if \(!win\) return;\s*win\.opener = null;/);
  assert.match(drawer, /win\.onafterprint = \(\) => win\.close\(\);\s*setTimeout\(\(\) => win\.print\(\), 300\);/);
  assert.doesNotMatch(drawer, /printStatusColors|getPrintableStatus|escapeHtml|<!DOCTYPE|<style>/);
});
