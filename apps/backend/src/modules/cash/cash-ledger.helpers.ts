import { BadRequestException } from '@nestjs/common';

export type CashLedgerAmount = { type: 'IN' | 'OUT'; amount: number; affectsBalance?: boolean };

export function buildCashDayRange(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new BadRequestException('La fecha debe tener el formato YYYY-MM-DD');
  }

  const start = new Date(`${date}T00:00:00-04:00`);
  if (
    Number.isNaN(start.getTime()) ||
    start.toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' }) !== date
  ) {
    throw new BadRequestException('La fecha no es válida');
  }

  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

export function resolveCashBusinessDate(movementDate: Date): string {
  if (
    movementDate.getUTCHours() === 0 &&
    movementDate.getUTCMinutes() === 0 &&
    movementDate.getUTCSeconds() === 0 &&
    movementDate.getUTCMilliseconds() === 0
  ) {
    return movementDate.toISOString().slice(0, 10);
  }
  return movementDate.toLocaleDateString('en-CA', {
    timeZone: 'America/Santo_Domingo',
  });
}

export function summarizeCashMovements(movements: CashLedgerAmount[]) {
  const totals = movements.reduce(
    (current, movement) => {
      if (movement.affectsBalance === false) return current;
      if (movement.type === 'IN') current.income += movement.amount;
      else current.expense += movement.amount;
      return current;
    },
    { income: 0, expense: 0 },
  );

  return {
    ...totals,
    openingBalance: 0,
    balance: totals.income - totals.expense,
  };
}
