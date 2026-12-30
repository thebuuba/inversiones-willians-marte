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
  ['Próximo', loanStatusVisuals.UPCOMING],
  ['Próxima', loanStatusVisuals.UPCOMING],
  ['Pendiente', loanStatusVisuals.PENDING],
  ['Atrasado', loanStatusVisuals.LATE],
  ['Vencido', loanStatusVisuals.EXPIRED],
  ['Saldado', loanStatusVisuals.PAID],
  ['Pagado', loanStatusVisuals.PAID],
  ['Terminado', loanStatusVisuals.PAID],
  ['Estado desconocido', loanStatusVisuals.WRITTEN_OFF],
] as const;

test('defines the exact high-contrast loan status palette', () => {
  assert.deepEqual(loanStatusVisuals, {
    CURRENT: {
      color: '#10b981',
      badgeClassName: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-white',
      dotClassName: 'bg-emerald-200',
    },
    UPCOMING: {
      color: '#0284c7',
      badgeClassName: 'bg-sky-500 text-white dark:bg-sky-500 dark:text-white',
      dotClassName: 'bg-sky-100',
    },
    PENDING: {
      color: '#3b82f6',
      badgeClassName: 'bg-blue-600 text-white dark:bg-blue-500 dark:text-white',
      dotClassName: 'bg-blue-200',
    },
    LATE: {
      color: '#f59e0b',
      badgeClassName:
        'bg-amber-300 text-amber-950 ring-1 ring-inset ring-amber-400/80 dark:bg-amber-400 dark:text-amber-950 dark:ring-amber-300/70',
      dotClassName: 'bg-amber-700',
    },
    EXPIRED: {
      color: '#be123c',
      badgeClassName: 'bg-rose-700 text-white dark:bg-rose-600 dark:text-white',
      dotClassName: 'bg-rose-200',
    },
    PAID: {
      color: '#201f36',
      badgeClassName: 'bg-surface-muted-ui text-text-primary ring-1 ring-inset ring-border-strong/50',
      dotClassName: 'bg-text-primary dark:bg-text-secondary',
    },
    WRITTEN_OFF: {
      color: '#64748b',
      badgeClassName: 'bg-state-neutral-bg text-state-neutral',
      dotClassName: 'bg-state-neutral-dot',
    },
  });
});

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
