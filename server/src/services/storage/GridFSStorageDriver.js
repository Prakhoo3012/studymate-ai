import mongoose from 'mongoose';
import { StorageObjectNotFoundError } from './types.js';

/**
 * Stores files inside MongoDB with GridFS (bucket `uploads`), so no separate
 * file service is needed. Good for hosts whose disk is wiped on restart, and
 * for small deployments: every byte counts against the database's size limit.
 */
export class GridFSStorageDriver {
  name = 'gridfs';
  bucketName;
  #bucket = null;

  constructor(bucketName = 'uploads') {
    this.bucketName = bucketName;
  }

  /** The bucket is created on first use, because the database connects after this module loads. */
  bucket() {
    const db = mongoose.connection.db;
    if (!db) throw new Error('GridFS storage used before MongoDB connected');
    if (!this.#bucket) this.#bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: this.bucketName });
    return this.#bucket;
  }

  async files(key) {
    return this.bucket().find({ filename: key }).sort({ uploadDate: -1 }).toArray();
  }

  async put(key, body, contentType) {
    const bucket = this.bucket();
    const upload = bucket.openUploadStream(key, { metadata: { contentType } });
    await new Promise((resolve, reject) => {
      upload.once('finish', resolve);
      upload.once('error', reject);
      upload.end(body);
    });
    // Replace semantics: remove any older copy only once the new one is fully written.
    for (const file of await this.files(key)) {
      if (!file._id.equals(upload.id)) await bucket.delete(file._id).catch(() => {});
    }
  }

  async get(key) {
    const [file] = await this.files(key);
    if (!file) throw new StorageObjectNotFoundError(key);
    return { stream: this.bucket().openDownloadStream(file._id), size: file.length };
  }

  async delete(key) {
    for (const file of await this.files(key)) {
      // Another request may have removed it first; deleting is idempotent here.
      await this.bucket()
        .delete(file._id)
        .catch((error) => {
          if (!/not found/i.test(error.message)) throw error;
        });
    }
  }

  async exists(key) {
    return (await this.files(key)).length > 0;
  }
}
