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
      badgeClassName: 'bg-state-success-bg text-state-success ring-1 ring-inset ring-emerald-600/20',
      dotClassName: 'bg-state-success-dot',
    },
    UPCOMING: {
      color: '#0284c7',
      badgeClassName:
        'bg-sky-500/12 text-sky-700 ring-1 ring-inset ring-sky-600/25 dark:bg-sky-400/15 dark:text-sky-300 dark:ring-sky-400/30',
      dotClassName: 'bg-sky-500',
    },
    PENDING: {
      color: '#3b82f6',
      badgeClassName: 'bg-state-info-bg text-state-info ring-1 ring-inset ring-blue-600/20',
      dotClassName: 'bg-state-info-dot',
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
