import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { logger } from './config/logger.js';
import { createApp } from './app.js';
import { recoverInterruptedWork } from './jobs/recovery.js';
import { closeQueue } from './queues/index.js';
import { ensureVectorIndex } from './services/retrieval.service.js';

async function main() {
  await connectDatabase(env.MONGODB_URI);

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`StudyMate API listening on http://localhost:${env.PORT}`);
  });

  void ensureVectorIndex();
  if (env.QUEUE_DRIVER === 'inline') {
    logger.info('Background jobs run inside the API process (no Redis); unfinished work is resumed on startup.');
    await recoverInterruptedWork().catch((err) => logger.error({ err }, 'Could not re-queue interrupted work'));
  }

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down');
    // Stop accepting connections, let in-flight requests finish, then close Mongo.
    server.close(async () => {
      await closeQueue().catch((err) => logger.error({ err }, 'Error closing queue'));
      await disconnectDatabase().catch((err) => logger.error({ err }, 'Error closing MongoDB'));
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  logger.fatal({ err: error }, 'Failed to start the API');
  process.exit(1);
});
