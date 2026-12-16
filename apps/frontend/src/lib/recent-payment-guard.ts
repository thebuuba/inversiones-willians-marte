export const RECENT_PAYMENT_WINDOW_HOURS = 24;

export interface RecentPaymentCandidate {
  id: string;
  amount: number | string;
  paymentDate: string;
  createdAt?: string | null;
  paymentMethod?: string | null;
}

export interface RecentPaymentMatch {
  id: string;
  amount: number;
  paymentDate: string;
  createdAt: string | null;
  paymentMethod: string | null;
  sameDay: boolean;
  withinRecentHours: boolean;
  timeAgoLabel: string;
}

export function isSamePaymentAmount(a: number, b: number): boolean {
  return Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0 &&
    Math.round(a * 100) === Math.round(b * 100);
}

export function findRecentPayment(
  payments: ReadonlyArray<RecentPaymentCandidate>,
  options?: { targetDate?: string; now?: Date; windowHours?: number },
): RecentPaymentMatch | null {
  const windowHours = options?.windowHours ?? RECENT_PAYMENT_WINDOW_HOURS;
  const now = options?.now ?? new Date();
  const todayIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santo_Domingo',
  }).format(now);
  const targetDay = options?.targetDate?.slice(0, 10) || todayIso;
  const matches = payments.map((candidate) => {
    const paymentDay = candidate.paymentDate?.slice(0, 10) ?? '';
    const sameDay = Boolean(paymentDay && (paymentDay === targetDay || paymentDay === todayIso));
    const createdAtMs = candidate.createdAt ? Date.parse(candidate.createdAt) : Number.NaN;
    const ageMs = now.getTime() - createdAtMs;
    const withinRecentHours = Number.isFinite(ageMs) && ageMs >= -5 * 60_000 &&
      ageMs <= windowHours * 3_600_000;
    return { candidate, paymentDay, sameDay, createdAtMs, ageMs, withinRecentHours };
  }).filter((match) => match.sameDay || match.withinRecentHours);
  matches.sort((a, b) => {
    const aTime = Number.isFinite(a.createdAtMs) ? a.createdAtMs : -Infinity;
    const bTime = Number.isFinite(b.createdAtMs) ? b.createdAtMs : -Infinity;
    if (aTime !== bTime) return bTime - aTime;
    return b.candidate.paymentDate.localeCompare(a.candidate.paymentDate) ||
      b.candidate.id.localeCompare(a.candidate.id);
  });
  const match = matches[0];
  if (!match) return null;
  let timeAgoLabel = match.paymentDay === todayIso ? 'hoy' : 'en la misma fecha';
  if (match.withinRecentHours && Number.isFinite(match.createdAtMs)) {
    const mins = Math.max(0, Math.floor(match.ageMs / 60_000));
    timeAgoLabel = mins < 1 ? 'hace unos segundos' : mins < 60 ? `hace ${mins} min` :
      `hace ${Math.floor(mins / 60)} h`;
  }
  return {
    id: match.candidate.id,
    amount: Number(match.candidate.amount),
    paymentDate: match.candidate.paymentDate,
    createdAt: match.candidate.createdAt ?? null,
    paymentMethod: match.candidate.paymentMethod ?? null,
    sameDay: match.sameDay,
    withinRecentHours: match.withinRecentHours,
    timeAgoLabel,
  };
}
