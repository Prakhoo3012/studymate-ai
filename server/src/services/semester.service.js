import { Semester, Subject } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { parseDateOnly } from '../utils/dates.js';
import { isDuplicateKeyError } from '../utils/mongoErrors.js';
import { deleteSubjectContent } from './cleanup.service.js';
import { deleteDocumentsWhere } from './document.service.js';

const duplicateName = () => AppError.conflict('You already have a semester with this name.', 'SEMESTER_NAME_TAKEN');

/** Load a semester the user owns, or 404. Never reveals other users' data. */
export async function getOwnedSemester(userId, semesterId) {
  const semester = await Semester.findOne({ _id: semesterId, userId });
  if (!semester) throw AppError.notFound('Semester not found.', 'SEMESTER_NOT_FOUND');
  return semester;
}

/** Subject counts per semester for one user. */
async function countSubjectsBySemester(userId, semesterIds) {
  if (semesterIds.length === 0) return new Map();
  const rows = await Subject.aggregate([
    { $match: { userId, semesterId: { $in: semesterIds } } },
    { $group: { _id: '$semesterId', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [row._id.toString(), row.count]));
}

export async function listSemesters(userId, options) {
  const filter = options.includeArchived ? { userId } : { userId, isArchived: false };
  const semesters = await Semester.find(filter).sort({ isArchived: 1, startDate: -1, createdAt: -1 }).lean();
  const counts = await countSubjectsBySemester(
    userId,
    semesters.map((semester) => semester._id),
  );
  return semesters.map((semester) => ({
    semester,
    subjectCount: counts.get(semester._id.toString()) ?? 0,
  }));
}

export async function getSemesterWithCount(userId, semesterId) {
  const semester = await getOwnedSemester(userId, semesterId);
  const subjectCount = await Subject.countDocuments({ userId, semesterId });
  return { semester, subjectCount };
}

export async function createSemester(userId, input) {
  try {
    return await Semester.create({
      userId,
      name: input.name,
      description: input.description ?? '',
      startDate: parseDateOnly(input.startDate) ?? null,
      endDate: parseDateOnly(input.endDate) ?? null,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) throw duplicateName();
    throw error;
  }
}

export async function updateSemester(userId, semesterId, input) {
  const semester = await getOwnedSemester(userId, semesterId);

  if (input.name !== undefined) semester.name = input.name;
  if (input.description !== undefined) semester.description = input.description;
  if (input.startDate !== undefined) semester.startDate = parseDateOnly(input.startDate) ?? null;
  if (input.endDate !== undefined) semester.endDate = parseDateOnly(input.endDate) ?? null;
  if (input.isArchived !== undefined) semester.isArchived = input.isArchived;

  // save() runs the model's date-range check against the merged values, so a
  // partial update cannot produce an end date before the stored start date.
  try {
    await semester.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) throw duplicateName();
    throw error;
  }
  const subjectCount = await Subject.countDocuments({ userId, semesterId });
  return { semester, subjectCount };
}

/** Delete a semester and everything inside it. */
export async function deleteSemester(userId, semesterId) {
  const semester = await getOwnedSemester(userId, semesterId);
  // Children first: if this fails midway the semester still exists and the
  // user can retry, rather than leaving orphaned records behind.
  const subjectIds = (await Subject.find({ userId, semesterId: semester._id }).select('_id').lean()).map(
    (subject) => subject._id,
  );
  const deletedDocuments = await deleteDocumentsWhere({ userId, subjectId: { $in: subjectIds } });
  await deleteSubjectContent(userId, subjectIds);
  const { deletedCount } = await Subject.deleteMany({ userId, semesterId: semester._id });
  await Semester.deleteOne({ _id: semester._id, userId });
  return { deletedSubjects: deletedCount, deletedDocuments };
}
