export const loanStatusVisuals = {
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
} as const;

function getLoanStatusVisual(label: string) {
  const normalized = label.trim().toLowerCase();
  if (['al día', 'a tiempo', 'activo'].includes(normalized)) {
    return loanStatusVisuals.CURRENT;
  }
  if (['próximo', 'proximo', 'próxima', 'proxima'].includes(normalized)) {
    return loanStatusVisuals.UPCOMING;
  }
  if (['pendiente', 'parcial', 'en revisión'].includes(normalized)) {
    return loanStatusVisuals.PENDING;
  }
  if (['atrasado', 'atrasada'].includes(normalized)) {
    return loanStatusVisuals.LATE;
  }
  if (['vencido', 'vencida'].includes(normalized)) {
    return loanStatusVisuals.EXPIRED;
  }
  if (['saldado', 'saldada', 'pagado', 'pagada', 'terminado'].includes(normalized)) {
    return loanStatusVisuals.PAID;
  }
  return loanStatusVisuals.WRITTEN_OFF;
}

export function getLoanStatusBadgeClass(label: string): string {
  return getLoanStatusVisual(label).badgeClassName;
}

export function getLoanStatusDotClass(label: string): string {
  return getLoanStatusVisual(label).dotClassName;
}
