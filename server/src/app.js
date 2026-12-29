import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env, isTest } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { verifyOrigin } from './middleware/originCheck.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { apiRouter } from './routes/index.js';
import { serveClient, shouldServeClient } from './middleware/clientApp.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // In development the browser reaches the API through the Vite proxy (and in
  // production usually through a load balancer); trust that many hops so rate
  // limiting sees the real client IP.
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // pdf.js may decode embedded images through blob: URLs.
          'img-src': ["'self'", 'data:', 'blob:'],
          'worker-src': ["'self'", 'blob:'],
          // Let the app work over plain http (e.g. a local production run);
          // put HTTPS in front of it when deploying.
          'upgrade-insecure-requests': null,
          'frame-ancestors': ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
    }),
  );
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  // Only matters if a browser calls the API from another origin.
  app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
  if (!isTest) {
    app.use(
      pinoHttp({
        logger,
        autoLogging: { ignore: (req) => req.url === '/api/health' },
      }),
    );
  }
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api', apiLimiter, verifyOrigin, apiRouter);

  // Production: the same server hands out the built React app.
  if (shouldServeClient()) serveClient(app);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
