import { prisma } from '@inversiones/database';
import { runSerializableTransaction } from './serializable-transaction';

jest.mock('@inversiones/database', () => ({ prisma: { $transaction: jest.fn() } }));

describe('runSerializableTransaction', () => {
  beforeEach(() => jest.resetAllMocks());

  it('retries the entire transaction after serialization conflicts', async () => {
    const tx = {};
    const operation = jest.fn().mockResolvedValue('committed');
    const conflict = { code: 'P2034' };
    jest
      .mocked(prisma.$transaction)
      .mockRejectedValueOnce(conflict)
      .mockRejectedValueOnce(conflict)
      .mockImplementationOnce(async (callback) => callback(tx as never));

    await expect(runSerializableTransaction(operation)).resolves.toBe('committed');
    expect(prisma.$transaction).toHaveBeenCalledTimes(3);
    expect(operation).toHaveBeenCalledWith(tx);
    expect(prisma.$transaction).toHaveBeenLastCalledWith(operation, {
      isolationLevel: 'Serializable',
    });
  });

  it('stops after three retries and preserves the conflict error', async () => {
    const conflict = { code: 'P2034' };
    jest.mocked(prisma.$transaction).mockRejectedValue(conflict);

    await expect(runSerializableTransaction(jest.fn())).rejects.toBe(conflict);
    expect(prisma.$transaction).toHaveBeenCalledTimes(4);
  });

  it.each([{ code: 'P2002' }, new Error('connection failed'), null])(
    'does not retry other failures: %p',
    async (error) => {
      jest.mocked(prisma.$transaction).mockRejectedValue(error);
      await expect(runSerializableTransaction(jest.fn())).rejects.toBe(error);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    },
  );
});
