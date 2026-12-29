import { env } from '../config/env.js';
import { InlineQueue } from './inline.js';

export * from './types.js';

let driver = null;

async function getDriver() {
  if (!driver) {
    if (env.QUEUE_DRIVER === 'bullmq') {
      const { BullQueue } = await import('./bullmq.js');
      driver = new BullQueue();
    } else {
      driver = new InlineQueue();
    }
  }
  return driver;
}

export async function enqueue(name, data, options) {
  await (await getDriver()).enqueue(name, data, options);
}

/** Tests: wait until all inline jobs have finished. */
export async function waitForJobs() {
  const current = await getDriver();
  if (current instanceof InlineQueue) await current.idle();
}

export async function closeQueue() {
  if (driver) await driver.close();
  driver = null;
}
