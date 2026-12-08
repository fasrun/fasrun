// Content-addressed immutable local filesystem object store (SF-5 D-1).
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, normalize, resolve } from 'node:path';
import type { FileStorageService, StoredFileMeta } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';

function resolveSafePath(rootDir: string, key: string): string {
  if (!key || key.includes('\0') || isAbsolute(key)) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid storage key "${key}"`, { key });
  }
  const normalized = normalize(key);
  if (normalized === '..' || normalized.startsWith('../') || normalized.startsWith('..\\')) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Storage key escapes root: "${key}"`, { key });
  }
  const root = resolve(rootDir);
  const full = resolve(root, normalized);
  if (full !== root && !full.startsWith(`${root}/`) && !full.startsWith(`${root}\\`)) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Storage key escapes root: "${key}"`, { key });
  }
  return full;
}

/** Creates a local filesystem-backed FileStorageService with content-addressed immutable object writes. */
export function createLocalFileStorage(rootDir: string): FileStorageService {
  const base = resolve(rootDir);

  async function writeAtomic(fullPath: string, data: Uint8Array): Promise<void> {
    await mkdir(dirname(fullPath), { recursive: true });
    const tmp = `${fullPath}.${randomBytes(8).toString('hex')}.tmp`;
    await writeFile(tmp, data);
    await rename(tmp, fullPath);
  }

  return {
    async put(key, data) {
      const fullPath = resolveSafePath(base, key);
      await writeAtomic(fullPath, data);
    },

    async get(key) {
      const fullPath = resolveSafePath(base, key);
      try {
        const buf = await readFile(fullPath);
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
          return undefined;
        }
        throw error;
      }
    },

    async putImmutable(data): Promise<StoredFileMeta> {
      const sha256 = createHash('sha256').update(data).digest('hex');
      const key = `objects/${sha256.slice(0, 2)}/${sha256.slice(2, 4)}/${sha256}`;
      const fullPath = resolveSafePath(base, key);
      try {
        await stat(fullPath);
      } catch {
        await writeAtomic(fullPath, data);
      }
      return { key, sha256, sizeBytes: data.byteLength };
    },
  };
}
