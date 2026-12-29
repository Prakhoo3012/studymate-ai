import dns from 'node:dns';
import { env } from './env.js';
import mongoose from 'mongoose';
import { logger } from './logger.js';

// Query filters are only ever built from zod-validated primitives and parsed
// ObjectIds, so user input cannot smuggle in `$` operators. (We do not use
// `sanitizeFilter`: it would also neutralize our own `$in` filters.)
mongoose.set('strictQuery', true);

export async function connectDatabase(uri) {
  // Some Windows setups point Node at a local DNS (127.0.0.1) that cannot answer the
  // SRV lookups mongodb+srv:// needs. DNS_SERVERS overrides the resolvers Node uses.
  if (env.DNS_SERVERS) {
    dns.setServers(
      env.DNS_SERVERS.split(',')
        .map((server) => server.trim())
        .filter(Boolean),
    );
  }
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
  mongoose.connection.on('error', (error) => logger.error({ err: error }, 'MongoDB error'));

  const connection = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10_000,
    maxPoolSize: 20,
  });
  logger.info({ db: connection.connection.name }, 'MongoDB connected');
  return connection;
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}

export function isDatabaseReady() {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
