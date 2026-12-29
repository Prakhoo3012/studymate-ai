import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { logger } from '../config/logger.js';
import { ensureVectorIndex } from '../services/retrieval.service.js';

/**
 * Background worker: document processing, outlines, lessons and quizzes.
 * Run it as its own process (npm run worker) when REDIS_URL is set.
 */
async function main() {
  if (env.QUEUE_DRIVER !== 'bullmq') {
    logger.info(
      'QUEUE_DRIVER is inline (no REDIS_URL): background jobs run inside the API process. Worker not needed.',
    );
    return;
  }
  await connectDatabase(env.MONGODB_URI);
  void ensureVectorIndex();
  const { startWorker } = await import('../queues/bullmq.js');
  const worker = startWorker();
  logger.info({ concurrency: env.WORKER_CONCURRENCY }, 'StudyMate worker started');

  let stopping = false;
  const shutdown = async (signal) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'Worker shutting down (finishing current jobs)');
    setTimeout(() => process.exit(1), 60_000).unref();
    await worker.close().catch((err) => logger.error({ err }, 'Error closing worker'));
    await disconnectDatabase().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  logger.fatal({ err: error }, 'Worker failed to start');
  process.exit(1);
});
