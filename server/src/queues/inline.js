import { logger } from '../config/logger.js';
import { runJob } from '../jobs/registry.js';

/**
 * Runs jobs in this process, outside the request that queued them. Used for
 * tests and for local development without Redis. Work is lost if the process
 * stops; use BullMQ for anything real.
 */
export class InlineQueue {
  name = 'inline';
  pending = new Set();
  waitingIds = new Set();
  timers = new Set();
  closed = false;

  async enqueue(name, data, options = {}) {
    if (this.closed) return;
    if (options.jobId) {
      if (this.waitingIds.has(options.jobId)) return;
      this.waitingIds.add(options.jobId);
    }
    const start = () => {
      if (options.jobId) this.waitingIds.delete(options.jobId);
      const run = runJob(name, data, { attempt: 1, maxAttempts: 1, isFinalAttempt: true })
        .catch((err) => logger.error({ err, job: name }, 'Inline job failed'))
        .finally(() => this.pending.delete(run));
      this.pending.add(run);
    };
    if (options.delayMs) {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        start();
      }, options.delayMs);
      this.timers.add(timer);
      // Track the delayed job so idle() waits for it too.
      const delayed = new Promise((resolve) => setTimeout(resolve, options.delayMs + 1)).finally(() =>
        this.pending.delete(delayed),
      );
      this.pending.add(delayed);
    } else {
      setImmediate(start);
      const tick = new Promise((resolve) => setImmediate(resolve)).finally(() => this.pending.delete(tick));
      this.pending.add(tick);
    }
  }

  /** Resolves once every queued job (including jobs they queue) has finished. */
  async idle() {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }

  async close() {
    this.closed = true;
    for (const timer of this.timers) clearTimeout(timer);
    await this.idle();
  }
}
