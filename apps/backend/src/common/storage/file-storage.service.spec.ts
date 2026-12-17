import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  FileStorageService,
  configureR2Bucket,
  type R2BucketBinding,
} from './file-storage.service';

describe('FileStorageService', () => {
  afterEach(() => configureR2Bucket(undefined));

  it('stores, reads and deletes objects through an R2 binding', async () => {
    const objects = new Map<string, Buffer>();
    const bucket: R2BucketBinding = {
      put: jest.fn((key, value) => {
        if (!ArrayBuffer.isView(value)) throw new Error('Expected binary upload');
        objects.set(key, Buffer.from(value.buffer, value.byteOffset, value.byteLength));
        return Promise.resolve();
      }),
      get: jest.fn((key) => {
        const value = objects.get(key);
        return Promise.resolve(
          value ? { arrayBuffer: () => Promise.resolve(Uint8Array.from(value).buffer) } : null,
        );
      }),
      delete: jest.fn((key) => {
        for (const item of Array.isArray(key) ? key : [key]) objects.delete(item);
        return Promise.resolve();
      }),
    };
    configureR2Bucket(bucket);
    const storage = new FileStorageService();

    await storage.put('documents/doc-1/original.pdf', Buffer.from('document'), 'application/pdf');
    await expect(storage.get('documents/doc-1/original.pdf')).resolves.toEqual(
      Buffer.from('document'),
    );
    await storage.delete('documents/doc-1/original.pdf');
    await expect(storage.get('documents/doc-1/original.pdf')).resolves.toBeNull();

    expect(bucket.put).toHaveBeenCalledWith(
      'documents/doc-1/original.pdf',
      Buffer.from('document'),
      {
        httpMetadata: { contentType: 'application/pdf' },
      },
    );
  });

  it('rejects path traversal keys', async () => {
    const storage = new FileStorageService();
    await expect(storage.put('../secret', Buffer.from('nope'))).rejects.toThrow(
      'Invalid storage key',
    );
  });

  it('stores, reads and deletes objects inside UPLOADS_DIR when configured', async () => {
    const uploadsDir = await mkdtemp(join(tmpdir(), 'iwm-uploads-'));
    const previousUploadsDir = process.env.UPLOADS_DIR;
    process.env.UPLOADS_DIR = uploadsDir;
    try {
      const storage = new FileStorageService();
      const key = 'documents/doc-1/original.txt';

      await storage.put(key, Buffer.from('offline'));

      await expect(storage.get(key)).resolves.toEqual(Buffer.from('offline'));
      await expect(readFile(join(uploadsDir, key))).resolves.toEqual(Buffer.from('offline'));

      await storage.delete(key);
      await expect(storage.get(key)).resolves.toBeNull();
    } finally {
      if (previousUploadsDir === undefined) delete process.env.UPLOADS_DIR;
      else process.env.UPLOADS_DIR = previousUploadsDir;
      await rm(uploadsDir, { recursive: true, force: true });
    }
  });

  it('rejects path traversal keys when UPLOADS_DIR is set', async () => {
    const uploadsDir = await mkdtemp(join(tmpdir(), 'iwm-uploads-'));
    const previousUploadsDir = process.env.UPLOADS_DIR;
    process.env.UPLOADS_DIR = uploadsDir;
    try {
      const storage = new FileStorageService();
      await expect(storage.put('../secret', Buffer.from('nope'))).rejects.toThrow(
        'Invalid storage key',
      );
      await expect(storage.put('nested/../../secret', Buffer.from('nope'))).rejects.toThrow(
        'Invalid storage key',
      );
    } finally {
      if (previousUploadsDir === undefined) delete process.env.UPLOADS_DIR;
      else process.env.UPLOADS_DIR = previousUploadsDir;
      await rm(uploadsDir, { recursive: true, force: true });
    }
  });
});
