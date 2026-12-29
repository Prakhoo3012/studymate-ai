import { env } from '../../config/env.js';
import { GridFSStorageDriver } from './GridFSStorageDriver.js';
import { LocalStorageDriver } from './LocalStorageDriver.js';
import { S3StorageDriver } from './S3StorageDriver.js';

export * from './types.js';

function createStorage() {
  if (env.STORAGE_DRIVER === 'gridfs') return new GridFSStorageDriver();
  if (env.STORAGE_DRIVER === 's3') {
    // env validation guarantees these are present when the driver is s3.
    return new S3StorageDriver({
      bucket: env.S3_BUCKET,
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
    });
  }
  return new LocalStorageDriver(env.STORAGE_LOCAL_DIR);
}

/** The configured storage driver, chosen by STORAGE_DRIVER. */
export const storage = createStorage();
