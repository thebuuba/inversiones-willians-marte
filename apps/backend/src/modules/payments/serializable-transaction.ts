import { prisma, type Prisma } from '@inversiones/database';

// Retry the entire transaction so every attempt reads a fresh database snapshot.
export async function runSerializableTransaction<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(operation, { isolationLevel: 'Serializable' });
    } catch (error: unknown) {
      if (
        attempt >= 3 ||
        typeof error !== 'object' ||
        error === null ||
        !('code' in error) ||
        error.code !== 'P2034'
      ) {
        throw error;
      }
    }
  }
}
