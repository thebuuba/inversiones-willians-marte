import { prisma } from '@inversiones/database';
import { getCachedGraceDays, invalidateSettingsCache } from '../../common/settings-cache';
import { SettingsService } from './settings.service';

jest.mock('@inversiones/database', () => ({
  prisma: { systemSettings: { findUnique: jest.fn(), upsert: jest.fn() } },
}));

describe('SettingsService grace days', () => {
  const find = jest.mocked(prisma.systemSettings.findUnique);

  afterEach(() => {
    invalidateSettingsCache();
    jest.useRealTimers();
    jest.resetAllMocks();
  });

  it('caches the default for 30 seconds and respects zero grace days', async () => {
    jest.useFakeTimers();
    find.mockResolvedValueOnce(null).mockResolvedValueOnce({ graceDays: 0 } as any);
    expect(await getCachedGraceDays()).toBe(5);
    jest.advanceTimersByTime(29_999);
    expect(await getCachedGraceDays()).toBe(5);
    expect(find).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    expect(await getCachedGraceDays()).toBe(0);
    expect(find).toHaveBeenCalledTimes(2);
  });

  it('invalidates the shared value after an update', async () => {
    find.mockResolvedValueOnce(null).mockResolvedValueOnce({ graceDays: 8 } as any);
    expect(await getCachedGraceDays()).toBe(5);
    await new SettingsService().update({ graceDays: 8 });
    expect(await getCachedGraceDays()).toBe(8);
  });
});
