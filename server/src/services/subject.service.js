import { Subject } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { isDuplicateKeyError } from '../utils/mongoErrors.js';
import { parseObjectId } from '../utils/objectId.js';

import { deleteSubjectContent } from './cleanup.service.js';
import { countDocumentsBySubject, deleteDocumentsWhere } from './document.service.js';
import { getOwnedSemester } from './semester.service.js';

const duplicateName = () =>
  AppError.conflict('This semester already has a subject with this name.', 'SUBJECT_NAME_TAKEN');

export async function getOwnedSubject(userId, subjectId) {
  const subject = await Subject.findOne({ _id: subjectId, userId });
  if (!subject) throw AppError.notFound('Subject not found.', 'SUBJECT_NOT_FOUND');
  return subject;
}

export async function listSubjects(userId, semesterId) {
  await getOwnedSemester(userId, semesterId);
  const subjects = await Subject.find({ userId, semesterId }).sort({ name: 1 }).collation({ locale: 'en' }).lean();
  const counts = await countDocumentsBySubject(
    userId,
    subjects.map((subject) => subject._id),
  );
  return subjects.map((subject) => ({ subject, documentCount: counts.get(subject._id.toString()) ?? 0 }));
}

export async function getSubjectWithSemester(userId, subjectId) {
  const subject = await getOwnedSubject(userId, subjectId);
  const semester = await getOwnedSemester(userId, subject.semesterId);
  return { subject, semester };
}

export async function createSubject(userId, semesterId, input) {
  await getOwnedSemester(userId, semesterId);
  try {
    return await Subject.create({
      userId,
      semesterId,
      name: input.name,
      code: input.code ?? '',
      professor: input.professor ?? '',
      description: input.description ?? '',
      ...(input.color ? { color: input.color.toLowerCase() } : {}),
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) throw duplicateName();
    throw error;
  }
}

export async function updateSubject(userId, subjectId, input) {
  const subject = await getOwnedSubject(userId, subjectId);

  if (input.semesterId !== undefined) {
    // Only allow moving into a semester the same user owns.
    const target = await getOwnedSemester(userId, parseObjectId(input.semesterId, 'semester id'));
    subject.semesterId = target._id;
  }
  if (input.name !== undefined) subject.name = input.name;
  if (input.code !== undefined) subject.code = input.code;
  if (input.professor !== undefined) subject.professor = input.professor;
  if (input.description !== undefined) subject.description = input.description;
  if (input.color !== undefined) subject.color = input.color.toLowerCase();

  try {
    await subject.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) throw duplicateName();
    throw error;
  }
  return subject;
}

export async function deleteSubject(userId, subjectId) {
  const subject = await getOwnedSubject(userId, subjectId);
  const deletedDocuments = await deleteDocumentsWhere({ userId, subjectId: subject._id });
  await deleteSubjectContent(userId, [subject._id]);
  await Subject.deleteOne({ _id: subject._id, userId });
  return { deletedDocuments };
}
