import { Router } from 'express';
import * as learning from '../controllers/learning.controller.js';
import { aiLimiter } from '../middleware/rateLimit.js';

export const lessonRouter = Router();
lessonRouter.get('/', learning.findLesson);
lessonRouter.post('/', aiLimiter, learning.requestLesson);
lessonRouter.get('/:lessonId', learning.getLesson);

export const chatRouter = Router();
chatRouter.get('/:sessionId', learning.getChat);
chatRouter.delete('/:sessionId', learning.deleteChat);
chatRouter.post('/:sessionId/messages', aiLimiter, learning.ask);

export const quizRouter = Router();
quizRouter.get('/:quizId', learning.getQuiz);
quizRouter.post('/:quizId/submit', learning.submitQuiz);
