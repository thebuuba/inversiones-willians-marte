import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import { access, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

export interface R2StoredObject {
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2BucketBinding {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | string | ReadableStream,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<R2StoredObject | null>;
  head?(key: string): Promise<unknown>;
  delete(key: string | string[]): Promise<void>;
}

const requestBucket = new AsyncLocalStorage<R2BucketBinding | undefined>();
let workerBucket: R2BucketBinding | undefined;

export function configureR2Bucket(bucket: R2BucketBinding | undefined) {
  workerBucket = bucket;
}

export function runWithR2Bucket<T>(bucket: R2BucketBinding | undefined, callback: () => T): T {
  return requestBucket.run(bucket, callback);
}

function getActiveBucket(): R2BucketBinding | undefined {
  return requestBucket.getStore() ?? workerBucket;
}

@Injectable()
export class FileStorageService {
  private get uploadsDir() {
    return process.env.UPLOADS_DIR?.trim() || join(process.cwd(), 'uploads');
  }

  async put(key: string, contents: Buffer, contentType?: string) {
    const safeKey = this.normalizeKey(key);
    const bucket = getActiveBucket();
    if (bucket) {
      await bucket.put(safeKey, contents, {
        httpMetadata: contentType ? { contentType } : undefined,
      });
      return;
    }

    const path = this.localPath(safeKey);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, contents);
  }

  async get(key: string) {
    const safeKey = this.normalizeKey(key);
    const bucket = getActiveBucket();
    if (bucket) {
      const object = await bucket.get(safeKey);
      return object ? Buffer.from(await object.arrayBuffer()) : null;
    }

    try {
      return await readFile(this.localPath(safeKey));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async exists(key: string): Promise<boolean> {
    const safeKey = this.normalizeKey(key);
    const bucket = getActiveBucket();
    if (bucket) {
      return typeof bucket.head === 'function'
        ? (await bucket.head(safeKey)) !== null
        : (await bucket.get(safeKey)) !== null;
    }
    try {
      await access(this.localPath(safeKey));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw error;
    }
  }

  async delete(keys: string | string[]) {
    const safeKeys = [
      ...new Set((Array.isArray(keys) ? keys : [keys]).map((key) => this.normalizeKey(key))),
    ];
    if (safeKeys.length === 0) return;

    const bucket = getActiveBucket();
    if (bucket) {
      await bucket.delete(safeKeys.length === 1 ? safeKeys[0] : safeKeys);
      return;
    }

    await Promise.all(
      safeKeys.map(async (key) => {
        try {
          await unlink(this.localPath(key));
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
      }),
    );
  }

  private normalizeKey(key: string) {
    const normalized = key.replaceAll('\\', '/').replace(/^\/+/, '');
    const segments = normalized.split('/');
    if (
      !normalized ||
      segments.some((segment) => !segment || segment === '.' || segment === '..')
    ) {
      throw new Error('Invalid storage key');
    }
    return normalized;
  }

  private localPath(key: string) {
    const root = resolve(this.uploadsDir);
    const path = resolve(root, key);
    if (!path.startsWith(`${root}${sep}`)) throw new Error('Invalid storage key');
    return path;
  }
}
