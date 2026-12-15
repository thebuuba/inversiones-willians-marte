import { prisma } from '@inversiones/database';

let cached: { graceDays: number; expiresAt: number } | undefined;
let generation = 0;

export function invalidateSettingsCache() {
  generation++;
  cached = undefined;
}

export async function getCachedGraceDays() {
  if (cached && cached.expiresAt > Date.now()) return cached.graceDays;

  const version = generation;
  const settings = await prisma.systemSettings.findUnique({
    where: { id: 1 },
    select: { graceDays: true },
  });
  const graceDays = settings?.graceDays ?? 5;
  if (version === generation) cached = { graceDays, expiresAt: Date.now() + 30_000 };
  return graceDays;
}
