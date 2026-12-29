import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { env, isProduction, isTest } from '../config/env.js';
import { logger } from '../config/logger.js';

const clientDir = () => path.resolve(env.CLIENT_DIST_DIR);

export function shouldServeClient() {
  if (isTest) return false;
  return env.SERVE_CLIENT ?? isProduction;
}

/**
 * Serves the Vite build of the React app. Hashed assets are cached for a year;
 * every other non-API GET falls back to index.html so client-side routes such as
 * /subjects/:id/learn work on a hard refresh.
 */
export function serveClient(app) {
  const dir = clientDir();
  const indexFile = path.join(dir, 'index.html');
  if (!existsSync(indexFile)) {
    logger.warn({ dir }, 'Client build not found; run `npm run build` to serve the web app from the API');
    return;
  }

  app.use(
    '/assets',
    express.static(path.join(dir, 'assets'), { immutable: true, maxAge: '1y', index: false }),
    // A missing hashed asset (an old build) is a plain 404, not the app shell.
    (_req, res) => res.status(404).end(),
  );
  app.use(express.static(dir, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });
}
