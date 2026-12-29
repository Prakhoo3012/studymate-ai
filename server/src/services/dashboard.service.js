import { DocumentModel, Semester, Subject } from '../models/index.js';
import { countDocumentsBySubject } from './document.service.js';

export async function getDashboardSummary(userId) {
  const [semesterCount, activeSemesterCount, subjectCount, documentCount, recent] = await Promise.all([
    Semester.countDocuments({ userId }),
    Semester.countDocuments({ userId, isArchived: false }),
    Subject.countDocuments({ userId }),
    DocumentModel.countDocuments({ userId }),
    Subject.find({ userId }).sort({ updatedAt: -1 }).limit(6).lean(),
  ]);

  const semesterIds = [...new Set(recent.map((subject) => subject.semesterId.toString()))];
  const semesters = await Semester.find({ userId, _id: { $in: semesterIds } })
    .select('name')
    .lean();
  const semesterNames = new Map(semesters.map((semester) => [semester._id.toString(), semester.name]));
  const documentCounts = await countDocumentsBySubject(
    userId,
    recent.map((subject) => subject._id),
  );

  return {
    stats: {
      semesters: semesterCount,
      activeSemesters: activeSemesterCount,
      subjects: subjectCount,
      documents: documentCount,
    },
    recentSubjects: recent.map((subject) => ({
      subject,
      semesterName: semesterNames.get(subject.semesterId.toString()) ?? '',
      documentCount: documentCounts.get(subject._id.toString()) ?? 0,
    })),
  };
}
