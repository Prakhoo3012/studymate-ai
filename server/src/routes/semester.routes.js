import { Router } from 'express';
import * as semesters from '../controllers/semester.controller.js';
import * as subjects from '../controllers/subject.controller.js';

export const semesterRouter = Router();

semesterRouter.get('/', semesters.list);
semesterRouter.post('/', semesters.create);
semesterRouter.get('/:semesterId', semesters.getOne);
semesterRouter.patch('/:semesterId', semesters.update);
semesterRouter.delete('/:semesterId', semesters.remove);

semesterRouter.get('/:semesterId/subjects', subjects.listForSemester);
semesterRouter.post('/:semesterId/subjects', subjects.createInSemester);
