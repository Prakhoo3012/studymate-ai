import { describe, expect, it } from 'vitest';
import { GridFSStorageDriver } from '../src/services/storage/GridFSStorageDriver.js';
import { StorageObjectNotFoundError } from '../src/services/storage/types.js';

async function read(stream) {
  const parts = [];
  for await (const part of stream) parts.push(Buffer.from(part));
  return Buffer.concat(parts).toString();
}

describe('GridFS storage', () => {
  const storage = new GridFSStorageDriver('test-uploads');

  it('stores, reads, replaces and deletes files', async () => {
    const key = 'users/u1/subjects/s1/documents/d1.pdf';
    expect(await storage.exists(key)).toBe(false);

    await storage.put(key, Buffer.from('first version'), 'application/pdf');
    expect(await storage.exists(key)).toBe(true);
    let object = await storage.get(key);
    expect(object.size).toBe(13);
    expect(await read(object.stream)).toBe('first version');

    await storage.put(key, Buffer.from('second'), 'application/pdf');
    object = await storage.get(key);
    expect(await read(object.stream)).toBe('second');
    expect(await storage.files(key)).toHaveLength(1);

    await storage.delete(key);
    expect(await storage.exists(key)).toBe(false);
    await expect(storage.get(key)).rejects.toBeInstanceOf(StorageObjectNotFoundError);
    // Deleting a missing file is not an error.
    await storage.delete(key);
  });

  it('keeps files with different keys apart', async () => {
    await storage.put('a.png', Buffer.from('A'), 'image/png');
    await storage.put('b.png', Buffer.from('B'), 'image/png');
    await storage.delete('a.png');
    expect(await read((await storage.get('b.png')).stream)).toBe('B');
  });
});
