import assert from 'node:assert/strict';
import test from 'node:test';
import type { Client, LoanRequestItem } from '@inversiones/shared';
import {
  buildClientPayloadFromRequest,
  buildNewLoanHrefFromRequest,
  findMatchingClient,
  normalizeDigits,
  normalizeText,
  sanitizeInitialLoanAmount,
  splitApplicantName,
} from './request-to-loan.helpers';

function client(overrides: Partial<Client> = {}): Client {
  return {
    id: 7,
    firstName: 'José',
    lastName: 'Pérez',
    active: true,
    createdById: 'user-1',
    createdAt: '2026-12-16T12:00:00Z',
    updatedAt: '2026-12-16T12:00:00Z',
    ...overrides,
  };
}

function request(overrides: Partial<LoanRequestItem> = {}): LoanRequestItem {
  return {
    id: 'request-1',
    code: 'SOL-001',
    firstName: 'José',
    lastName: 'Pérez',
    amount: 25000,
    status: 'PENDING',
    createdById: 'user-1',
    createdAt: '2026-12-16T12:00:00Z',
    updatedAt: '2026-12-16T12:00:00Z',
    ...overrides,
  };
}

test('normalizers handle missing values, punctuation, whitespace and accents', () => {
  assert.equal(normalizeDigits(' 001-1234567-8 '), '00112345678');
  assert.equal(normalizeDigits(null), '');
  assert.equal(normalizeDigits(), '');
  assert.equal(normalizeText('  JOSÉ\t Pérez  '), 'jose perez');
  assert.equal(normalizeText(null), '');
  assert.equal(normalizeText(), '');
});

test('splitApplicantName preserves valid separate names and splits a full name', () => {
  assert.deepEqual(splitApplicantName(' José Luis ', ' Pérez Gómez '), {
    firstName: 'José Luis', lastName: 'Pérez Gómez',
  });
  assert.deepEqual(splitApplicantName(' José   Luis Pérez ', null), {
    firstName: 'José', lastName: 'Luis Pérez',
  });
  assert.deepEqual(splitApplicantName(null, ' Ana Pérez '), {
    firstName: 'Ana', lastName: 'Pérez',
  });
});

test('splitApplicantName provides valid names for single words, initials and missing names', () => {
  const cases = [
    { first: 'Ana', last: null, expected: { firstName: 'Ana', lastName: 'Cliente' } },
    { first: 'J', last: null, expected: { firstName: 'J.', lastName: 'Cliente' } },
    { first: 'J', last: 'P', expected: { firstName: 'J.', lastName: 'P.' } },
    { first: 'Ana', last: 'P', expected: { firstName: 'Ana', lastName: 'P.' } },
    { first: null, last: null, expected: { firstName: 'Cliente', lastName: 'Solicitud' } },
    { first: '  ', last: '\t', expected: { firstName: 'Cliente', lastName: 'Solicitud' } },
  ];
  for (const { first, last, expected } of cases) {
    const result = splitApplicantName(first, last);
    assert.deepEqual(result, expected);
    assert.ok(result.firstName.length >= 2);
    assert.ok(result.lastName.length >= 2);
  }
  assert.deepEqual(splitApplicantName(), { firstName: 'Cliente', lastName: 'Solicitud' });
});

test('findMatchingClient gives precedence to cédula ignoring dashes and spaces', () => {
  const sameName = client({ id: 1 });
  const sameId = client({ id: 2, firstName: 'Otro', identification: '001-1234567-8' });
  assert.equal(findMatchingClient([sameName, sameId], request({ identification: '001 1234567 8' })), sameId);
  assert.equal(findMatchingClient([sameId], request({ firstName: null, lastName: null, identification: '00112345678' })), sameId);
});

test('findMatchingClient prefers a normalized name and phone match over name alone', () => {
  const sameName = client({ id: 1, phone: '809-111-1111' });
  const samePhone = client({ id: 2, phone: '(809) 555-1212' });
  assert.equal(findMatchingClient([sameName, samePhone], request({ firstName: ' JOSE ', lastName: 'PEREZ', phone: '809 555 1212' })), samePhone);
  assert.equal(findMatchingClient([samePhone], request({ firstName: 'Otro', phone: '8095551212' })), undefined);
});

test('findMatchingClient uses exact accent-insensitive names and ignores short identifiers', () => {
  const expected = client({ firstName: ' José  Luis ' });
  assert.equal(findMatchingClient([expected], request({ firstName: 'JOSE LUIS', lastName: ' PEREZ ' })), expected);
  assert.equal(findMatchingClient([expected], request({ firstName: 'José', lastName: 'Pérez' })), undefined);
  assert.equal(findMatchingClient([client({ identification: '1234' })], request({ firstName: 'Otro', identification: '1234' })), undefined);
  assert.equal(findMatchingClient([client()], request({ phone: '123' }))?.id, 7);
  assert.equal(findMatchingClient([], request()), undefined);
  assert.equal(findMatchingClient([client()], request({ firstName: ' ', lastName: null })), undefined);
});

test('findMatchingClient never matches a name with a conflicting cédula, even with the same phone', () => {
  const conflicting = client({ identification: '001-1111111-1', phone: '8095551212' });
  const applicant = request({ identification: '001-2222222-2', phone: '8095551212' });
  assert.equal(findMatchingClient([conflicting], applicant), undefined);
  const withoutIdentification = client({ id: 2 });
  assert.equal(findMatchingClient([conflicting, withoutIdentification], applicant), withoutIdentification);
  assert.equal(findMatchingClient([conflicting], request({ identification: '123' })), undefined);
});

test('buildClientPayloadFromRequest maps trimmed fields, reference and description', () => {
  assert.deepEqual(buildClientPayloadFromRequest(request({
    firstName: ' José ', lastName: ' Pérez ', identification: ' 001-1234567-8 ',
    phone: ' 8095551212 ', reference: ' Ana Gómez ', description: ' Capital de trabajo ',
  })), {
    firstName: 'José', lastName: 'Pérez', identification: '001-1234567-8',
    phone: '8095551212', referenceName: 'Ana Gómez', notes: 'Capital de trabajo',
  });
});

test('buildClientPayloadFromRequest omits empty optional fields and ensures valid names', () => {
  assert.deepEqual(buildClientPayloadFromRequest(request({
    firstName: 'J', lastName: null, identification: ' ', phone: '', reference: '\t', description: null,
  })), { firstName: 'J.', lastName: 'Cliente' });
  assert.deepEqual(buildClientPayloadFromRequest(request({ firstName: null, lastName: null })), {
    firstName: 'Cliente', lastName: 'Solicitud',
  });
});

test('sanitizeInitialLoanAmount accepts positive decimals after stripping separators', () => {
  assert.equal(sanitizeInitialLoanAmount(' 25,000.50 '), '25000.50');
  assert.equal(sanitizeInitialLoanAmount('1 250'), '1250');
  assert.equal(sanitizeInitialLoanAmount('0.01'), '0.01');
  assert.equal(sanitizeInitialLoanAmount('.5'), '.5');
  assert.equal(sanitizeInitialLoanAmount('100'), '100');
});

test('sanitizeInitialLoanAmount rejects empty, nonpositive, nonfinite and malformed amounts', () => {
  for (const raw of [undefined, null, '', '  ', ',', '0', '0.00', '-5', '+5', 'NaN', 'Infinity', '1e3', '0x10', '1.2.3', 'RD$ 100', '.']) {
    assert.equal(sanitizeInitialLoanAmount(raw), '', String(raw));
  }
  assert.equal(sanitizeInitialLoanAmount('9'.repeat(400)), '');
});

test('buildNewLoanHrefFromRequest carries client, request, amount and encoded purpose', () => {
  const url = new URL(buildNewLoanHrefFromRequest(7, request({ amount: '25000.50', description: '  Negocio & educación  ' })), 'https://iwm.test');
  assert.equal(url.pathname, '/prestamos/nuevo');
  assert.equal(url.searchParams.get('cliente'), '7');
  assert.equal(url.searchParams.get('solicitud'), 'request-1');
  assert.equal(url.searchParams.get('monto'), '25000.5');
  assert.equal(url.searchParams.get('proposito'), 'Negocio & educación');
  assert.equal(new URL(buildNewLoanHrefFromRequest(7, request({ description: 'a'.repeat(300) })), url).searchParams.get('proposito')?.length, 240);
});

test('buildNewLoanHrefFromRequest omits invalid amounts and empty purposes', () => {
  for (const amount of [null, '', 'bad', 'Infinity', Infinity, NaN, 0, -1]) {
    const url = new URL(buildNewLoanHrefFromRequest(7, request({ amount, description: '  ' })), 'https://iwm.test');
    assert.deepEqual([...url.searchParams], [['cliente', '7'], ['solicitud', 'request-1']]);
  }
  assert.equal(new URL(buildNewLoanHrefFromRequest(7, request({ description: null })), 'https://iwm.test').searchParams.has('proposito'), false);
});
