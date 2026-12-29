import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.js'],
    globalSetup: ['./tests/globalSetup.js'],
    // One in-memory MongoDB per test file; files run in separate workers.
    testTimeout: 30_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://placeholder-replaced-by-memory-server',
      JWT_SECRET: 'test-secret-that-is-definitely-longer-than-32-chars',
      CLIENT_ORIGIN: 'http://localhost:3000',
      BCRYPT_ROUNDS: '4',
      RATE_LIMIT_ENABLED: 'false',
      LOG_LEVEL: 'silent',
      // TEST_STORAGE_DRIVER=gridfs runs the whole suite against GridFS storage.
      STORAGE_DRIVER: process.env.TEST_STORAGE_DRIVER ?? 'local',
      STORAGE_LOCAL_DIR: './.test-storage',
      MAX_UPLOAD_MB: '1',
      USER_STORAGE_QUOTA_MB: '3',
      AI_PROVIDER: 'fake',
      EMBEDDING_PROVIDER: 'fake',
      EMBEDDING_DIMENSIONS: '256',
      VECTOR_SEARCH: 'local',
      QUEUE_DRIVER: 'inline',
      REDIS_URL: '',
      OUTLINE_DEBOUNCE_MS: '0',
    },
  },
});
