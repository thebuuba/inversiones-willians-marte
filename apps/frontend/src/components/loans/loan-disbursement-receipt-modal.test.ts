import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LoanReceipt } from '@inversiones/shared';
import {
  LoanDisbursementReceiptModal,
  ReceiptContent,
} from './loan-disbursement-receipt-modal';

function makeReceipt(overrides?: Partial<LoanReceipt['snapshot']['loan']>): LoanReceipt {
  return {
    id: 'receipt-1',
    loanId: 'loan-55',
    receiptNumber: 55,
    generatedById: 'user-1',
    createdAt: '2026-12-23T14:00:00.000Z',
    snapshot: {
      company: {
        name: 'Inversiones Willians Marte',
        taxId: '1-30-12345-6',
        email: null,
        phone: '809-555-0100',
        address: 'Santo Domingo, RD',
      },
      client: {
        id: 12,
        name: 'Maria Teresa Gil',
        identification: '923-2022222-2',
      },
      loan: {
        id: 'loan-55',
        number: 55,
        product: 'Préstamo Personal (Interés Fijo)',
        operationType: 'NORMAL',
        principal: 30000,
        disbursedAmount: 30000,
        paymentFrequency: 'MONTHLY',
        term: 6,
        firstPaymentDate: '2027-01-23T12:00:00.000Z',
        purpose: null,
        createdAt: '2026-12-23T14:00:00.000Z',
        ...overrides,
      },
      issuance: {
        receiptNumber: 55,
        issuedAt: '2026-12-23T14:00:00.000Z',
        generatedBy: 'Willians Marte',
      },
    },
  };
}

test('disbursement receipt modal renders redesigned receipt and omits copy colors and redundant help', () => {
  const html = renderToStaticMarkup(
    createElement(LoanDisbursementReceiptModal, {
      receipt: makeReceipt(),
      installmentAmount: 6500,
      interestType: 'FIXED',
      onClose: () => {},
    }),
  );

  // Company & receipt header
  assert.match(html, /INVERSIONES WILLIANS MARTE/);
  assert.match(html, /RECIBO DE DESEMBOLSO/);
  assert.match(html, /No\.\s*55/);

  // Identification & loan details
  assert.match(html, /Fecha/);
  assert.match(html, /Préstamo/);
  assert.match(html, /#55/);
  assert.match(html, /Cliente:/);
  assert.match(html, /Maria Teresa Gil/);
  assert.match(html, /Cédula:/);
  assert.match(html, /923-2022222-2/);
  assert.match(html, /Producto:/);
  assert.match(html, /Préstamo Personal \(Interés Fijo\)/);

  // Hero principal in numbers + Spanish words
  assert.match(html, /MONTO DEL PRÉSTAMO/);
  assert.match(html, /RD\$ 30,000/);
  assert.match(html, /TREINTA MIL PESOS CON 00\/100/);

  // Installment & conditions
  assert.match(html, /Cuota/);
  assert.match(html, /RD\$ 6,500/);
  assert.match(html, /Frecuencia/);
  assert.match(html, /Mensual/);
  assert.match(html, /Plazo/);
  assert.match(html, /6 cuotas/);
  assert.match(html, /Primera cuota/);
  assert.match(html, /Registrado por/);
  assert.match(html, /Willians Marte/);

  // Declaration & both signature boxes
  assert.match(html, /Declaro haber recibido el monto entregado indicado en este recibo\./);
  assert.match(html, /Firma del cliente/);
  assert.match(html, /Firma del representante/);

  // Removed copy-color banner and redundant explanatory sentence
  assert.doesNotMatch(html, /ORIGINAL BLANCO/i);
  assert.doesNotMatch(html, /COPIA AMARILLA/i);
  assert.doesNotMatch(html, /Imprime una sola vez sobre papel autocopiante/i);

  // Modal output selector & footer actions
  assert.match(html, /Autocopiante/);
  assert.match(html, /Solo original/);
  assert.match(html, /Solo copia/);
  assert.match(html, /Guardar PDF/);
  assert.match(html, /Imprimir/);
});

test('single-copy modes show the copy label while two-part omits it', () => {
  const twoPart = renderToStaticMarkup(
    createElement(ReceiptContent, {
      receipt: makeReceipt(),
      mode: 'two-part',
      installmentAmount: 6500,
    }),
  );
  assert.doesNotMatch(twoPart, /ORIGINAL|COPIA/i);

  const company = renderToStaticMarkup(
    createElement(ReceiptContent, {
      receipt: makeReceipt(),
      mode: 'company',
      installmentAmount: 6500,
    }),
  );
  assert.match(company, /ORIGINAL - EMPRESA/);

  const client = renderToStaticMarkup(
    createElement(ReceiptContent, {
      receipt: makeReceipt(),
      mode: 'client',
      installmentAmount: 6500,
    }),
  );
  assert.match(client, /COPIA - CLIENTE/);
});

test('handles INDEFINITE loans cleanly with interest installment label', () => {
  const html = renderToStaticMarkup(
    createElement(ReceiptContent, {
      receipt: makeReceipt({ term: 0, disbursedAmount: 28500 }),
      mode: 'two-part',
      installmentAmount: 1500,
      interestType: 'INDEFINITE',
    }),
  );

  assert.match(html, /Cuota \(interés\)/);
  assert.match(html, /RD\$ 1,500/);
  assert.match(html, /Indefinido/);
  assert.match(html, /Monto entregado:/);
  assert.match(html, /RD\$ 28,500/);
});
