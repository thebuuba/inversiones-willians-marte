import { hasPgPool, prisma } from '@inversiones/database';

let cached:
  | { graceDays: number; earlyPayoffMinInterestDays: number; expiresAt: number }
  | undefined;
let generation = 0;

export function invalidateSettingsCache() {
  generation++;
  cached = undefined;
}

async function getCachedSettings() {
  if (cached && cached.expiresAt > Date.now()) return cached;

  const version = generation;
  let settings: { graceDays: number; earlyPayoffMinInterestDays: number } | null | undefined;
  if (typeof hasPgPool === 'function' && hasPgPool()) {
    const rows = await prisma.$queryRaw<
      Array<{ graceDays: number; earlyPayoffMinInterestDays: number }>
    >`
      SELECT grace_days AS "graceDays",
             early_payoff_min_interest_days AS "earlyPayoffMinInterestDays"
      FROM system_settings
      WHERE id = 1
      LIMIT 1
    `;
    settings = rows[0] ?? null;
  } else {
    settings = await prisma.systemSettings.findUnique({
      where: { id: 1 },
      select: { graceDays: true, earlyPayoffMinInterestDays: true },
    });
  }
  const value = {
    graceDays: settings?.graceDays ?? 7,
    earlyPayoffMinInterestDays: settings?.earlyPayoffMinInterestDays ?? 15,
    expiresAt: Date.now() + 300_000,
  };
  if (version === generation) cached = value;
  return value;
}

export async function getCachedGraceDays() {
  return (await getCachedSettings()).graceDays;
}

export async function getCachedEarlyPayoffMinInterestDays() {
  return (await getCachedSettings()).earlyPayoffMinInterestDays;
}
