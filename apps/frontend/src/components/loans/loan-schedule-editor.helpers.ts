import type { LoanDetail } from '@/lib/api/loans';

export interface ScheduleUpdatePayloadItem {
  id: string;
  dueDate: string;
  principalPart: number;
  interestPart: number;
  amount: number;
}

export interface EditableScheduleRow {
  id: string;
  dueDate: string;
  principalPart: string;
  interestPart: string;
  amount: string;
  locked: boolean;
  status: string;
  paidAmount: number;
  originalDueDate: string;
  originalPrincipalPart: number;
  originalInterestPart: number;
  originalAmount: number;
}

type EditableField = 'dueDate' | 'principalPart' | 'interestPart' | 'amount';

function parseInputNumber(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatInputNumber(value: number): string {
  const rounded = roundScheduleMoney(value);
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function restoreRow(row: EditableScheduleRow): EditableScheduleRow {
  return {
    ...row,
    dueDate: row.originalDueDate,
    principalPart: formatInputNumber(row.originalPrincipalPart),
    interestPart: formatInputNumber(row.originalInterestPart),
    amount: formatInputNumber(row.originalAmount),
  };
}

export function roundScheduleMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function buildInitialScheduleDrafts(
  loan: Pick<LoanDetail, 'schedule'>,
): EditableScheduleRow[] {
  return [...loan.schedule]
    .sort((left, right) => left.dueDate.localeCompare(right.dueDate))
    .map((row) => {
      const dueDate = row.dueDate.slice(0, 10);
      const principalPart = roundScheduleMoney(Number(row.principalPart));
      const interestPart = roundScheduleMoney(Number(row.interestPart));
      const amount = roundScheduleMoney(Number(row.amount));
      const paidAmount = Number(row.paidAmount ?? 0);

      return {
        id: row.id,
        dueDate,
        principalPart: formatInputNumber(principalPart),
        interestPart: formatInputNumber(interestPart),
        amount: formatInputNumber(amount),
        locked:
          row.status === 'PAID' ||
          row.status === 'PARTIAL' ||
          row.status === 'CANCELLED' ||
          paidAmount > 0,
        status: row.status,
        paidAmount,
        originalDueDate: dueDate,
        originalPrincipalPart: principalPart,
        originalInterestPart: interestPart,
        originalAmount: amount,
      };
    });
}

export function updateScheduleDraftField(
  drafts: EditableScheduleRow[],
  id: string,
  field: EditableField,
  value: string,
  isIndefinite: boolean,
): EditableScheduleRow[] {
  return drafts.map((row) => {
    if (row.id !== id || row.locked) return row;
    if (field === 'dueDate') return { ...row, dueDate: value };

    const next = { ...row, [field]: value };
    if (field === 'principalPart' || field === 'interestPart') {
      const principal = parseInputNumber(next.principalPart);
      const interest = parseInputNumber(next.interestPart);
      if (principal !== null && principal >= 0 && interest !== null && interest >= 0) {
        next.amount = formatInputNumber(roundScheduleMoney(principal + interest));
      }
      return next;
    }

    const total = parseInputNumber(value);
    if (total === null || total < 0) return next;
    if (isIndefinite) {
      next.principalPart = '0';
      next.interestPart = formatInputNumber(roundScheduleMoney(total));
      return next;
    }

    const principal = parseInputNumber(row.principalPart);
    const usablePrincipal = principal !== null && principal >= 0 ? principal : 0;
    if (usablePrincipal <= total) {
      next.principalPart = formatInputNumber(usablePrincipal);
      next.interestPart = formatInputNumber(roundScheduleMoney(total - usablePrincipal));
    } else {
      next.principalPart = formatInputNumber(roundScheduleMoney(total));
      next.interestPart = '0';
    }
    return next;
  });
}

export function resetScheduleDraftRow(
  drafts: EditableScheduleRow[],
  id: string,
): EditableScheduleRow[] {
  return drafts.map((row) => (row.id === id ? restoreRow(row) : row));
}

export function resetAllScheduleDrafts(drafts: EditableScheduleRow[]): EditableScheduleRow[] {
  return drafts.map(restoreRow);
}

export function isScheduleDraftRowModified(row: EditableScheduleRow): boolean {
  if (row.locked) return false;
  const principal = parseInputNumber(row.principalPart);
  const interest = parseInputNumber(row.interestPart);
  const amount = parseInputNumber(row.amount);
  if (principal === null || interest === null || amount === null) return true;
  return (
    row.dueDate !== row.originalDueDate ||
    Math.abs(principal - row.originalPrincipalPart) > 0.005 ||
    Math.abs(interest - row.originalInterestPart) > 0.005 ||
    Math.abs(amount - row.originalAmount) > 0.005
  );
}

export function rebalanceLastEditablePrincipal(
  loan: Pick<LoanDetail, 'principal' | 'interestType'>,
  drafts: EditableScheduleRow[],
): EditableScheduleRow[] {
  if (loan.interestType === 'INDEFINITE') return drafts;

  const target = [...drafts]
    .filter((row) => !row.locked)
    .sort((left, right) => left.dueDate.localeCompare(right.dueDate))
    .at(-1);
  if (!target) return drafts;

  const otherPrincipalSum = drafts.reduce((sum, row) => {
    if (row.id === target.id) return sum;
    const value = parseInputNumber(row.principalPart);
    return sum + (value !== null && value >= 0 ? value : 0);
  }, 0);
  const principal = Math.max(
    0,
    roundScheduleMoney(Number(loan.principal) - otherPrincipalSum),
  );
  const currentInterest = parseInputNumber(target.interestPart);
  const interest = currentInterest !== null && currentInterest >= 0 ? currentInterest : 0;

  return drafts.map((row) =>
    row.id === target.id
      ? {
          ...row,
          principalPart: formatInputNumber(principal),
          amount: formatInputNumber(roundScheduleMoney(principal + interest)),
        }
      : row,
  );
}

export function summarizeScheduleDrafts(
  loan: Pick<LoanDetail, 'principal' | 'interestType'>,
  drafts: EditableScheduleRow[],
) {
  const ordered = drafts
    .map((row, originalIndex) => ({ row, originalIndex }))
    .sort((left, right) => {
      if (!isValidDate(left.row.dueDate) || !isValidDate(right.row.dueDate)) {
        return left.originalIndex - right.originalIndex;
      }
      return left.row.dueDate.localeCompare(right.row.dueDate);
    });

  const dateCounts = new Map<string, number>();
  for (const row of drafts) {
    dateCounts.set(row.dueDate, (dateCounts.get(row.dueDate) ?? 0) + 1);
  }
  const duplicateDateIds = new Set(
    drafts.filter((row) => (dateCounts.get(row.dueDate) ?? 0) > 1).map((row) => row.id),
  );
  const invalidRowIds = new Set<string>();
  for (const row of drafts) {
    const principal = parseInputNumber(row.principalPart);
    const interest = parseInputNumber(row.interestPart);
    const amount = parseInputNumber(row.amount);
    if (
      !isValidDate(row.dueDate) ||
      principal === null ||
      principal < 0 ||
      interest === null ||
      interest < 0 ||
      amount === null ||
      amount <= 0
    ) {
      invalidRowIds.add(row.id);
    }
  }

  let runningPrincipal = Number(loan.principal);
  const rowsWithBalance = ordered.map(({ row }, index) => {
    const principal = parseInputNumber(row.principalPart);
    if (principal !== null && principal >= 0) {
      runningPrincipal = Math.max(0, roundScheduleMoney(runningPrincipal - principal));
    }
    return {
      row,
      index,
      balanceAfter: runningPrincipal,
      modified: isScheduleDraftRowModified(row),
      hasInvalidValues: invalidRowIds.has(row.id),
      hasDuplicateDate: duplicateDateIds.has(row.id),
    };
  });

  const sumField = (field: 'principalPart' | 'interestPart' | 'amount') =>
    roundScheduleMoney(
      drafts.reduce((sum, row) => {
        const value = parseInputNumber(row[field]);
        return sum + (value ?? 0);
      }, 0),
    );
  const totalPrincipal = sumField('principalPart');
  const totalInterest = sumField('interestPart');
  const totalAmount = sumField('amount');
  const validDates = drafts.filter((row) => isValidDate(row.dueDate)).map((row) => row.dueDate);
  const endDate = validDates.length > 0 ? validDates.sort().at(-1) ?? null : null;
  const pending = rowsWithBalance.find(({ row }) => !row.locked)?.row ?? null;
  const nextPendingAmount = pending ? parseInputNumber(pending.amount) ?? 0 : 0;
  const nextPendingRow = pending
    ? {
        dueDate: pending.dueDate,
        amount: nextPendingAmount,
        remaining: Math.max(0, roundScheduleMoney(nextPendingAmount - pending.paidAmount)),
      }
    : null;
  const changedCount = rowsWithBalance.filter(({ modified }) => modified).length;
  const hasErrors = duplicateDateIds.size > 0 || invalidRowIds.size > 0;
  const payload: ScheduleUpdatePayloadItem[] = rowsWithBalance
    .filter(
      ({ row, modified }) =>
        modified &&
        !row.locked &&
        !invalidRowIds.has(row.id) &&
        !duplicateDateIds.has(row.id),
    )
    .map(({ row }) => ({
      id: row.id,
      dueDate: row.dueDate,
      principalPart: roundScheduleMoney(Number(row.principalPart)),
      interestPart: roundScheduleMoney(Number(row.interestPart)),
      amount: roundScheduleMoney(Number(row.amount)),
    }));

  return {
    rowsWithBalance,
    totalPrincipal,
    totalInterest,
    totalAmount,
    remainingBalance:
      loan.interestType === 'INDEFINITE'
        ? roundScheduleMoney(Number(loan.principal))
        : roundScheduleMoney(
            drafts.reduce((sum, row) => {
              if (row.status === 'PAID' || row.status === 'CANCELLED') return sum;
              const amount = parseInputNumber(row.amount) ?? 0;
              return sum + Math.max(0, amount - row.paidAmount);
            }, 0),
          ),
    endDate,
    nextPendingRow,
    changedCount,
    duplicateDateIds,
    invalidRowIds,
    principalDelta:
      loan.interestType === 'INDEFINITE'
        ? 0
        : roundScheduleMoney(totalPrincipal - Number(loan.principal)),
    hasErrors,
    payload,
  };
}
