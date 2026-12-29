import { Router } from 'express';
import * as documents from '../controllers/document.controller.js';
import * as learning from '../controllers/learning.controller.js';
import * as subjects from '../controllers/subject.controller.js';
import { aiLimiter, uploadLimiter } from '../middleware/rateLimit.js';
import { uploadSingleDocument } from '../middleware/upload.js';

export const subjectRouter = Router();

subjectRouter.get('/:subjectId', subjects.getOne);
subjectRouter.patch('/:subjectId', subjects.update);
subjectRouter.delete('/:subjectId', subjects.remove);

subjectRouter.get('/:subjectId/documents', documents.listForSubject);
subjectRouter.post(
  '/:subjectId/documents',
  uploadLimiter,
  documents.assertSubjectBeforeUpload,
  uploadSingleDocument,
  documents.upload,
);

subjectRouter.get('/:subjectId/outline', learning.getOutline);
subjectRouter.post('/:subjectId/outline/rebuild', aiLimiter, learning.rebuildOutline);
subjectRouter.get('/:subjectId/chats', learning.listChats);
subjectRouter.post('/:subjectId/chats', learning.createChat);
subjectRouter.get('/:subjectId/quizzes', learning.listQuizzes);
subjectRouter.post('/:subjectId/quizzes', aiLimiter, learning.createQuiz);
