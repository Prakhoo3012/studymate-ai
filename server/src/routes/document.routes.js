import { Router } from 'express';
import * as documents from '../controllers/document.controller.js';
import * as learning from '../controllers/learning.controller.js';

export const documentRouter = Router();

documentRouter.get('/:documentId', documents.getOne);
documentRouter.get('/:documentId/file', documents.file);
documentRouter.delete('/:documentId', documents.remove);
documentRouter.get('/:documentId/slides', learning.listSlides);
documentRouter.get('/:documentId/slides/:slideNumber/images/:index', learning.slideImage);
documentRouter.post('/:documentId/reprocess', learning.reprocess);
