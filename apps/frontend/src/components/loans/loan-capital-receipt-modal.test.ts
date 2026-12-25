import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LoanCapitalAdditionResult } from '@/lib/api/loans';
import {
  LoanCapitalReceiptContent,
  LoanCapitalReceiptModal,
} from './loan-capital-receipt-modal';

const source = readFileSync(new URL('./loan-capital-receipt-modal.tsx', import.meta.url), 'utf8');

const movement: LoanCapitalAdditionResult = {
  id: 'capital-1',
  loanId: 'loan-55',
  amount: 15_000,
  effectiveDate: '2026-12-25',
  notes: 'Capital para ampliar el negocio',
  createdById: 'user-1',
  createdAt: '2026-12-25T14:00:00.000Z',
  createdBy: { id: 'user-1', name: 'Willians Marte' },
  movementNumber: 2,
  previousPrincipal: 30_000,
  newPrincipal: 45_000,
  previousInstallment: 1_500,
  newInstallment: 2_300,
  preservedUnpaidCount: 1,
};

const props = {
  movement,
  loanNumber: 55,
  clientName: 'María Teresa Gil',
  clientIdentification: '923-2022222-2',
  paymentFrequency: 'MONTHLY',
  onClose: () => {},
};

test('capital receipt renders clean UTF-8 and all key receipt fields', () => {
  const html = renderToStaticMarkup(createElement(LoanCapitalReceiptContent, props));

  assert.match(html, /INVERSIONES WILLIANS MARTE/);
  assert.match(html, /RECIBO DE ADICIÓN DE CAPITAL/);
  assert.match(html, /Adición #2/);
  assert.match(html, /Capital anterior/);
  assert.match(html, /Nuevo capital total/);
  assert.match(html, /Cuota regular nueva/);
  assert.match(html, /Firma del cliente/);
  assert.match(html, /Firma del representante/);
  assert.match(html, /QUINCE MIL PESOS CON 00\/100/);
  assert.match(html, /María Teresa Gil/);
  assert.doesNotMatch(html, /ORIGINAL BLANCO|COPIA AMARILLA/i);
  assert.doesNotMatch(source, /\uFFFD|\u00C3[\u00A1\u00A9\u00AD\u00B3\u00BA\u00B1]|\u00E2\u20AC/);
});

test('capital receipt modal exposes crisp thermal print and PDF download actions', () => {
  const html = renderToStaticMarkup(createElement(LoanCapitalReceiptModal, props));

  assert.match(html, /Guardar PDF/);
  assert.match(html, /Imprimir/);
  assert.match(source, /printHtmlDocument\(html, \{ title \}\)/);
  assert.match(source, /import\('html2pdf\.js'\)/);
  assert.match(source, /size: 76mm auto/);
  assert.match(source, /width: '72mm'/);
  assert.match(source, /background: '#ffffff'/);
  assert.match(source, /color: '#000000'/);
  assert.match(source, /image: \{ type: 'png' as const, quality: 1 \}/);
  assert.match(source, /html2canvas: \{ scale: 4, useCORS: true, backgroundColor: '#ffffff' \}/);
  assert.doesNotMatch(source, /bg-black|alert\(/);
  assert.doesNotMatch(html, /ORIGINAL BLANCO/i);
});
