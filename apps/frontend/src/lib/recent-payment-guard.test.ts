import assert from 'node:assert/strict';
import test from 'node:test';
import { findRecentPayment, isSamePaymentAmount } from './recent-payment-guard.ts';

const now = new Date('2026-12-16T16:00:00Z');
const candidate = {
  id: 'payment-1', amount: '2600.00', paymentDate: '2026-12-15',
};

test('detects a payment created five minutes ago', () => {
  const match = findRecentPayment([
    { ...candidate, createdAt: '2026-12-16T15:55:00Z' },
  ], { now });
  assert.equal(match?.withinRecentHours, true);
  assert.equal(match?.timeAgoLabel, 'hace 5 min');
  assert.equal(match?.amount, 2600);
});

test('detects a payment created three hours ago', () => {
  const match = findRecentPayment([
    { ...candidate, createdAt: '2026-12-16T13:00:00Z' },
  ], { now });
  assert.equal(match?.withinRecentHours, true);
  assert.equal(match?.timeAgoLabel, 'hace 3 h');
});

test('detects the target date without a creation timestamp', () => {
  const match = findRecentPayment([candidate], { now, targetDate: '2026-12-15' });
  assert.equal(match?.sameDay, true);
  assert.equal(match?.withinRecentHours, false);
  assert.equal(match?.createdAt, null);
  assert.equal(match?.timeAgoLabel, 'en la misma fecha');
});

test('ignores payments older than twenty-four hours on another date', () => {
  assert.equal(findRecentPayment([
    { ...candidate, createdAt: '2026-12-15T15:59:59Z' },
  ], { now }), null);
});

test('picks the newest creation timestamp without mutating the input', () => {
  const payments = Object.freeze([
    { ...candidate, id: 'older', createdAt: '2026-12-16T13:00:00Z' },
    { ...candidate, id: 'newest', createdAt: '2026-12-16T15:55:00Z' },
    { ...candidate, id: 'no-timestamp', paymentDate: '2026-12-16' },
  ]);
  assert.equal(findRecentPayment(payments, { now })?.id, 'newest');
  assert.equal(payments[0].id, 'older');
});

test('compares positive finite payment amounts in cents', () => {
  assert.equal(isSamePaymentAmount(2600, 2600.00), true);
  assert.equal(isSamePaymentAmount(2600, 2500), false);
  assert.equal(isSamePaymentAmount(0, 0), false);
  assert.equal(isSamePaymentAmount(-1, -1), false);
  assert.equal(isSamePaymentAmount(Number.NaN, 2600), false);
  assert.equal(isSamePaymentAmount(Infinity, Infinity), false);
});

test('uses Santo Domingo today even when the UTC date is already tomorrow', () => {
  const match = findRecentPayment([
    { ...candidate, paymentDate: '2026-12-16', createdAt: 'invalid' },
  ], { now: new Date('2026-12-17T02:00:00Z'), targetDate: '2026-12-10' });
  assert.equal(match?.sameDay, true);
  assert.equal(match?.timeAgoLabel, 'hoy');
});

test('includes the window boundary and tolerates at most five minutes of clock skew', () => {
  assert.equal(findRecentPayment([
    { ...candidate, createdAt: '2026-12-15T16:00:00Z' },
  ], { now })?.withinRecentHours, true);
  assert.equal(findRecentPayment([
    { ...candidate, createdAt: '2026-12-16T16:05:00Z' },
  ], { now })?.timeAgoLabel, 'hace unos segundos');
  assert.equal(findRecentPayment([
    { ...candidate, createdAt: '2026-12-16T16:05:01Z' },
  ], { now }), null);
  assert.equal(findRecentPayment([
    { ...candidate, createdAt: '2026-12-16T13:00:00Z' },
  ], { now, windowHours: 2 }), null);
});

test('breaks creation timestamp ties by payment date and then id', () => {
  const createdAt = '2026-12-16T15:00:00Z';
  assert.equal(findRecentPayment([
    { ...candidate, id: 'z', createdAt },
    { ...candidate, id: 'a', paymentDate: '2026-12-16', createdAt },
    { ...candidate, id: 'b', paymentDate: '2026-12-16', createdAt },
  ], { now })?.id, 'b');
});
