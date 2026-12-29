import { getAuth } from '../middleware/auth.js';
import { getDashboardSummary } from '../services/dashboard.service.js';
import { serializeSubject } from '../utils/serializers.js';

export async function summary(req, res) {
  const { userId } = getAuth(req);
  const { stats, recentSubjects } = await getDashboardSummary(userId);
  res.json({
    stats,
    recentSubjects: recentSubjects.map(({ subject, semesterName, documentCount }) =>
      serializeSubject(subject, { semesterName, documentCount }),
    ),
  });
}
