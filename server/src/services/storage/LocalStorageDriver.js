import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { StorageObjectNotFoundError } from './types.js';

/** Stores files in a folder on this machine. Meant for development and single-server setups. */
export class LocalStorageDriver {
  name = 'local';
  root;

  constructor(rootDir) {
    this.root = path.resolve(rootDir);
  }

  /** Map a key to a path, refusing anything that would escape the storage root. */
  resolve(key) {
    const target = path.resolve(this.root, key);
    if (!target.startsWith(this.root + path.sep)) {
      throw new Error(`Refusing storage key outside the storage root: ${key}`);
    }
    return target;
  }

  async put(key, body) {
    const target = this.resolve(key);
    await mkdir(path.dirname(target), { recursive: true });
    // Write to a temporary file first so a crash never leaves a half-written file under the real key.
    const temp = `${target}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, body, { flag: 'wx' });
      await rename(temp, target);
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
  }

  async get(key) {
    const target = this.resolve(key);
    try {
      const info = await stat(target);
      return { stream: createReadStream(target), size: info.size };
    } catch (error) {
      if (error.code === 'ENOENT') throw new StorageObjectNotFoundError(key);
      throw error;
    }
  }

  async delete(key) {
    await rm(this.resolve(key), { force: true });
  }

  async exists(key) {
    try {
      await stat(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }
}
