import { rm } from 'node:fs/promises';
import path from 'node:path';

const TEST_STORAGE = path.resolve('./.test-storage');

/** Start and finish every run with an empty local storage folder. */
export async function setup() {
  await rm(TEST_STORAGE, { recursive: true, force: true });
  return async () => {
    await rm(TEST_STORAGE, { recursive: true, force: true });
  };
}
