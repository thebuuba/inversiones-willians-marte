import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getLoanStatusBadgeClass,
  getLoanStatusDotClass,
  loanStatusVisuals,
} from './loan-status-visuals.ts';

const cases = [
  ['A tiempo', loanStatusVisuals.CURRENT],
  ['Al día', loanStatusVisuals.CURRENT],
  ['Pendiente', loanStatusVisuals.PENDING],
  ['Atrasado', loanStatusVisuals.LATE],
  ['Vencido', loanStatusVisuals.EXPIRED],
  ['Saldado', loanStatusVisuals.PAID],
  ['Pagado', loanStatusVisuals.PAID],
  ['Terminado', loanStatusVisuals.PAID],
  ['Estado desconocido', loanStatusVisuals.WRITTEN_OFF],
] as const;

test('maps loan status labels to their badge classes', () => {
  for (const [label, visual] of cases) {
    assert.equal(getLoanStatusBadgeClass(label), visual.badgeClassName, label);
  }
});

test('maps loan status labels to their dot classes', () => {
  for (const [label, visual] of cases) {
    assert.equal(getLoanStatusDotClass(label), visual.dotClassName, label);
  }
});
