import { getAuth } from '../middleware/auth.js';
import * as semesterService from '../services/semester.service.js';
import { parseObjectId } from '../utils/objectId.js';
import { serializeSemester } from '../utils/serializers.js';
import {
  createSemesterSchema,
  listSemestersQuerySchema,
  updateSemesterSchema,
} from '../validators/semester.schemas.js';

export async function list(req, res) {
  const { userId } = getAuth(req);
  const query = listSemestersQuerySchema.parse(req.query);
  const rows = await semesterService.listSemesters(userId, query);
  res.json({
    semesters: rows.map(({ semester, subjectCount }) => serializeSemester(semester, { subjectCount })),
  });
}

export async function getOne(req, res) {
  const { userId } = getAuth(req);
  const semesterId = parseObjectId(req.params.semesterId, 'semester id');
  const { semester, subjectCount } = await semesterService.getSemesterWithCount(userId, semesterId);
  res.json({ semester: serializeSemester(semester, { subjectCount }) });
}

export async function create(req, res) {
  const { userId } = getAuth(req);
  const input = createSemesterSchema.parse(req.body);
  const semester = await semesterService.createSemester(userId, input);
  res.status(201).json({ semester: serializeSemester(semester, { subjectCount: 0 }) });
}

export async function update(req, res) {
  const { userId } = getAuth(req);
  const semesterId = parseObjectId(req.params.semesterId, 'semester id');
  const input = updateSemesterSchema.parse(req.body);
  const { semester, subjectCount } = await semesterService.updateSemester(userId, semesterId, input);
  res.json({ semester: serializeSemester(semester, { subjectCount }) });
}

export async function remove(req, res) {
  const { userId } = getAuth(req);
  const semesterId = parseObjectId(req.params.semesterId, 'semester id');
  const result = await semesterService.deleteSemester(userId, semesterId);
  res.json(result);
}
