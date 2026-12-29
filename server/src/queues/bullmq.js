import { Queue, Worker } from 'bullmq';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { runJob } from '../jobs/registry.js';

export const QUEUE_NAME = 'studymate';
const MAX_ATTEMPTS = 3;

/** Connection settings that work with Upstash (TLS, no per-command retry limit). */
export function redisConnection() {
  const url = new URL(env.REDIS_URL);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    tls: url.protocol === 'rediss:' ? {} : undefined,
    // Required by BullMQ for blocking commands.
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  };
}

export class BullQueue {
  name = 'bullmq';
  queue = new Queue(QUEUE_NAME, {
    connection: redisConnection(),
    defaultJobOptions: {
      attempts: MAX_ATTEMPTS,
      backoff: { type: 'exponential', delay: 15_000 },
      removeOnComplete: { age: 24 * 3600, count: 500 },
      removeOnFail: { age: 7 * 24 * 3600, count: 1000 },
    },
  });

  constructor() {
    this.queue.on('error', (err) => logger.error({ err }, 'Queue connection error'));
  }

  async enqueue(name, data, options = {}) {
    await this.queue.add(name, data, {
      // BullMQ job ids may not contain ':'.
      jobId: options.jobId?.replace(/:/g, '_'),
      delay: options.delayMs,
    });
  }

  async close() {
    await this.queue.close();
  }
}

/**
 * The background worker. Settings keep Redis traffic low so a free Upstash
 * database lasts the month: long blocking waits when idle and infrequent
 * stalled-job checks.
 */
export function startWorker() {
  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      const attempt = job.attemptsMade + 1;
      const maxAttempts = job.opts.attempts ?? MAX_ATTEMPTS;
      await runJob(job.name, job.data, { attempt, maxAttempts, isFinalAttempt: attempt >= maxAttempts });
    },
    {
      connection: redisConnection(),
      concurrency: env.WORKER_CONCURRENCY,
      drainDelay: 60,
      stalledInterval: 120_000,
      lockDuration: 300_000,
      maxStalledCount: 2,
    },
  );
  worker.on('failed', (job, err) => logger.warn({ err, job: job?.name, id: job?.id }, 'Job attempt failed'));
  worker.on('error', (err) => logger.error({ err }, 'Worker error'));
  return worker;
}
