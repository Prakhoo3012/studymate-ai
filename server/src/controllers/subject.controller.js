import { getAuth } from '../middleware/auth.js';
import * as subjectService from '../services/subject.service.js';
import { parseObjectId } from '../utils/objectId.js';
import { serializeSemester, serializeSubject } from '../utils/serializers.js';
import { createSubjectSchema, updateSubjectSchema } from '../validators/subject.schemas.js';

export async function listForSemester(req, res) {
  const { userId } = getAuth(req);
  const semesterId = parseObjectId(req.params.semesterId, 'semester id');
  const subjects = await subjectService.listSubjects(userId, semesterId);
  res.json({
    subjects: subjects.map(({ subject, documentCount }) => serializeSubject(subject, { documentCount })),
  });
}

export async function createInSemester(req, res) {
  const { userId } = getAuth(req);
  const semesterId = parseObjectId(req.params.semesterId, 'semester id');
  const input = createSubjectSchema.parse(req.body);
  const subject = await subjectService.createSubject(userId, semesterId, input);
  res.status(201).json({ subject: serializeSubject(subject, { documentCount: 0 }) });
}

export async function getOne(req, res) {
  const { userId } = getAuth(req);
  const subjectId = parseObjectId(req.params.subjectId, 'subject id');
  const { subject, semester } = await subjectService.getSubjectWithSemester(userId, subjectId);
  res.json({
    subject: serializeSubject(subject, { semesterName: semester.name }),
    semester: serializeSemester(semester),
  });
}

export async function update(req, res) {
  const { userId } = getAuth(req);
  const subjectId = parseObjectId(req.params.subjectId, 'subject id');
  const input = updateSubjectSchema.parse(req.body);
  const subject = await subjectService.updateSubject(userId, subjectId, input);
  res.json({ subject: serializeSubject(subject) });
}

export async function remove(req, res) {
  const { userId } = getAuth(req);
  const subjectId = parseObjectId(req.params.subjectId, 'subject id');
  const result = await subjectService.deleteSubject(userId, subjectId);
  res.json(result);
}
