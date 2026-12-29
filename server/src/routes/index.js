import { Router } from 'express';
import { AI_KEY_NAME, isAIConfigured, isEmbeddingConfigured } from '../ai/index.js';
import { isDatabaseReady } from '../config/db.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { authRouter } from './auth.routes.js';
import { dashboardRouter } from './dashboard.routes.js';
import { documentRouter } from './document.routes.js';
import { chatRouter, lessonRouter, quizRouter } from './learning.routes.js';
import { semesterRouter } from './semester.routes.js';
import { subjectRouter } from './subject.routes.js';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  const database = isDatabaseReady() ? 'up' : 'down';
  res.status(database === 'up' ? 200 : 503).json({
    status: database === 'up' ? 'ok' : 'degraded',
    database,
    // What is configured, so the UI can explain missing features (no secrets).
    features: {
      ai: isAIConfigured(),
      aiProvider: env.AI_PROVIDER,
      aiKeyName: AI_KEY_NAME,
      semanticSearch: isEmbeddingConfigured(),
      queue: env.QUEUE_DRIVER,
    },
  });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/dashboard', requireAuth, dashboardRouter);
apiRouter.use('/semesters', requireAuth, semesterRouter);
apiRouter.use('/subjects', requireAuth, subjectRouter);
apiRouter.use('/documents', requireAuth, documentRouter);
apiRouter.use('/lessons', requireAuth, lessonRouter);
apiRouter.use('/chats', requireAuth, chatRouter);
apiRouter.use('/quizzes', requireAuth, quizRouter);
