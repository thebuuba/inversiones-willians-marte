export const loanStatusVisuals = {
  CURRENT: {
    color: '#10b981',
    badgeClassName: 'bg-state-success-bg text-state-success',
    dotClassName: 'bg-state-success-dot',
  },
  PENDING: {
    color: '#3b82f6',
    badgeClassName: 'bg-state-info-bg text-state-info',
    dotClassName: 'bg-state-info-dot',
  },
  LATE: {
    color: '#f59e0b',
    badgeClassName: 'bg-state-warning-bg text-state-warning',
    dotClassName: 'bg-state-warning-dot',
  },
  EXPIRED: {
    color: '#be123c',
    badgeClassName: 'bg-rose-700 text-white dark:bg-rose-600 dark:text-white',
    dotClassName: 'bg-rose-200',
  },
  PAID: {
    color: '#201f36',
    badgeClassName: 'bg-surface-muted-ui text-text-primary',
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
