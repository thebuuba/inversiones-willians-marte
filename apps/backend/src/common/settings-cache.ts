import { prisma } from '@inversiones/database';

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
  const settings = await prisma.systemSettings.findUnique({
    where: { id: 1 },
    select: { graceDays: true, earlyPayoffMinInterestDays: true },
  });
  const value = {
    graceDays: settings?.graceDays ?? 5,
    earlyPayoffMinInterestDays: settings?.earlyPayoffMinInterestDays ?? 15,
    expiresAt: Date.now() + 30_000,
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
