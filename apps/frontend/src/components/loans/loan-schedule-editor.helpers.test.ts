import assert from 'node:assert/strict';
import test from 'node:test';
import type { LoanDetail, LoanScheduleItem } from '@/lib/api/loans';
import {
  buildInitialScheduleDrafts,
  rebalanceLastEditablePrincipal,
  resetAllScheduleDrafts,
  resetScheduleDraftRow,
  summarizeScheduleDrafts,
  updateScheduleDraftField,
  type EditableScheduleRow,
} from './loan-schedule-editor.helpers';

function scheduleRow(
  id: string,
  dueDate: string,
  overrides: Partial<LoanScheduleItem> = {},
): LoanScheduleItem {
  return {
    id,
    loanId: 'loan-1',
    dueDate,
    amount: 110,
    principalPart: 100,
    interestPart: 10,
    balanceAfter: 0,
    status: 'PENDING',
    paidDate: null,
    paidAmount: 0,
    ...overrides,
  };
}

function initialDrafts(): EditableScheduleRow[] {
  return buildInitialScheduleDrafts({
    schedule: [
      scheduleRow('one', '2027-01-10T00:00:00.000Z'),
      scheduleRow('two', '2027-02-10T00:00:00.000Z'),
      scheduleRow('three', '2027-03-10T00:00:00.000Z'),
    ],
  });
}

test('buildInitialScheduleDrafts sorts dates and locks paid, partial, cancelled, and partially paid rows', () => {
  const drafts = buildInitialScheduleDrafts({
    schedule: [
      scheduleRow('part-paid', '2027-05-01T12:00:00.000Z', { paidAmount: 1 }),
      scheduleRow('partial', '2027-03-01T12:00:00.000Z', { status: 'PARTIAL' }),
      scheduleRow('pending', '2027-01-01T12:00:00.000Z'),
      scheduleRow('cancelled', '2027-04-01T12:00:00.000Z', { status: 'CANCELLED' }),
      scheduleRow('paid', '2027-02-01T12:00:00.000Z', { status: 'PAID' }),
    ],
  });

  assert.deepEqual(drafts.map((row) => row.id), [
    'pending',
    'paid',
    'partial',
    'cancelled',
    'part-paid',
  ]);
  assert.equal(drafts[0].dueDate, '2027-01-01');
  assert.equal(drafts[0].locked, false);
  assert.deepEqual(drafts.slice(1).map((row) => row.locked), [true, true, true, true]);
  assert.equal(drafts[0].principalPart, '100');
});

test('editing principal or interest recalculates the installment amount', () => {
  const drafts = initialDrafts();
  const principalEdited = updateScheduleDraftField(
    drafts,
    'one',
    'principalPart',
    '125.25',
    false,
  );
  assert.equal(principalEdited[0].amount, '135.25');

  const interestEdited = updateScheduleDraftField(
    principalEdited,
    'one',
    'interestPart',
    '14.75',
    false,
  );
  assert.equal(interestEdited[0].amount, '140');
});

test('editing total adjusts interest, clamps principal, and routes indefinite totals to interest', () => {
  const drafts = initialDrafts();
  const raised = updateScheduleDraftField(drafts, 'one', 'amount', '125', false);
  assert.equal(raised[0].principalPart, '100');
  assert.equal(raised[0].interestPart, '25');

  const clamped = updateScheduleDraftField(drafts, 'one', 'amount', '80', false);
  assert.equal(clamped[0].principalPart, '80');
  assert.equal(clamped[0].interestPart, '0');

  const indefinite = updateScheduleDraftField(drafts, 'one', 'amount', '73.45', true);
  assert.equal(indefinite[0].principalPart, '0');
  assert.equal(indefinite[0].interestPart, '73.45');
});

test('summarizeScheduleDrafts validates rows, computes totals and balances, and emits only valid modified rows', () => {
  const loan = { principal: 300, interestType: 'SIMPLE' } as Pick<
    LoanDetail,
    'principal' | 'interestType'
  >;
  const edited = updateScheduleDraftField(initialDrafts(), 'two', 'interestPart', '20', false);
  const summary = summarizeScheduleDrafts(loan, edited);

  assert.deepEqual(summary.rowsWithBalance.map((item) => item.balanceAfter), [200, 100, 0]);
  assert.equal(summary.totalPrincipal, 300);
  assert.equal(summary.totalInterest, 40);
  assert.equal(summary.totalAmount, 340);
  assert.equal(summary.principalDelta, 0);
  assert.equal(summary.changedCount, 1);
  assert.deepEqual(summary.payload, [
    {
      id: 'two',
      dueDate: '2027-02-10',
      principalPart: 100,
      interestPart: 20,
      amount: 120,
    },
  ]);

  const invalid = edited.map((row) => {
    if (row.id === 'two') return { ...row, dueDate: '2027-01-10' };
    if (row.id === 'three') return { ...row, dueDate: '2027-02-30', amount: '0' };
    return row;
  });
  const invalidSummary = summarizeScheduleDrafts(loan, invalid);
  assert.deepEqual([...invalidSummary.duplicateDateIds].sort(), ['one', 'two']);
  assert.deepEqual([...invalidSummary.invalidRowIds], ['three']);
  assert.equal(invalidSummary.hasErrors, true);
  assert.deepEqual(invalidSummary.payload, []);
});

test('rebalanceLastEditablePrincipal puts the capital difference on the last editable row', () => {
  const drafts = initialDrafts().map((row, index) => ({
    ...row,
    principalPart: index === 0 ? '100' : '80',
    interestPart: '10',
    amount: index === 0 ? '110' : '90',
    locked: index === 0,
  }));
  const balanced = rebalanceLastEditablePrincipal(
    { principal: 300, interestType: 'SIMPLE' } as Pick<
      LoanDetail,
      'principal' | 'interestType'
    >,
    drafts,
  );

  assert.equal(balanced[1].principalPart, '80');
  assert.equal(balanced[2].principalPart, '120');
  assert.equal(balanced[2].amount, '130');
});

test('row and all-row resets restore original dates and monetary values', () => {
  let drafts = updateScheduleDraftField(initialDrafts(), 'one', 'amount', '150', false);
  drafts = updateScheduleDraftField(drafts, 'two', 'dueDate', '2028-01-01', false);

  const oneReset = resetScheduleDraftRow(drafts, 'one');
  assert.equal(oneReset[0].principalPart, '100');
  assert.equal(oneReset[0].interestPart, '10');
  assert.equal(oneReset[0].amount, '110');
  assert.equal(oneReset[1].dueDate, '2028-01-01');

  const allReset = resetAllScheduleDrafts(oneReset);
  assert.equal(allReset[1].dueDate, '2027-02-10');
  assert.deepEqual(allReset.map((row) => row.amount), ['110', '110', '110']);
});
