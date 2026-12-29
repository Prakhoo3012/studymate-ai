import { CalendarRange, FileText, Layers, Plus } from 'lucide-react';
import { useState } from 'react';
import { SemesterCard } from '@/components/semesters/SemesterCard';
import { SemesterFormDialog } from '@/components/semesters/SemesterFormDialog';
import { SubjectCard } from '@/components/subjects/SubjectCard';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useMe } from '@/hooks/useAuth';
import { useDashboard } from '@/hooks/useDashboard';
import { useSemesters } from '@/hooks/useSemesters';
import { errorMessage } from '@/lib/api';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function Stat({ icon, label, value }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-5">
      <div className="grid size-11 place-items-center rounded-xl bg-accent-soft text-accent">{icon}</div>
      <div>
        {value === undefined ? (
          <Skeleton className="mb-1 h-7 w-10" />
        ) : (
          <p className="font-display text-2xl font-bold tabular-nums">{value}</p>
        )}
        <p className="text-sm text-muted">{label}</p>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { data: user } = useMe();
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const dashboard = useDashboard();
  const semesters = useSemesters(showArchived);

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-accent">{greeting()}</p>
          <h1 className="mt-1 text-3xl font-bold">
            {user ? `${user.name.split(' ')[0]}'s study space` : 'Your study space'}
          </h1>
          <p className="mt-1.5 text-muted">Organise your semesters and subjects, then bring in your course material.</p>
        </div>
        <Button onClick={() => setCreating(true)} icon={<Plus className="size-4" />}>
          New semester
        </Button>
      </div>

      {dashboard.isError ? (
        <div className="mt-8">
          <ErrorState
            message={errorMessage(dashboard.error)}
            onRetry={() => dashboard.refetch()}
            retrying={dashboard.isRefetching}
          />
        </div>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <Stat
            icon={<CalendarRange className="size-5" />}
            label="Active semesters"
            value={dashboard.data?.stats.activeSemesters}
          />
          <Stat icon={<Layers className="size-5" />} label="Subjects" value={dashboard.data?.stats.subjects} />
          <Stat icon={<FileText className="size-5" />} label="Uploaded files" value={dashboard.data?.stats.documents} />
        </div>
      )}

      <section className="mt-12" aria-labelledby="semesters-heading">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id="semesters-heading" className="text-xl font-semibold">
            Semesters
          </h2>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => setShowArchived(event.target.checked)}
              className="size-4 rounded border-line accent-brand-600"
            />
            Show archived
          </label>
        </div>

        {semesters.isPending ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="h-36" />
            ))}
          </div>
        ) : semesters.isError ? (
          <ErrorState
            message={errorMessage(semesters.error)}
            onRetry={() => semesters.refetch()}
            retrying={semesters.isRefetching}
          />
        ) : semesters.data.length === 0 ? (
          <EmptyState
            icon={<CalendarRange className="size-5" />}
            title={showArchived ? 'No semesters yet' : 'No active semesters'}
            description="Create a semester for the term you are studying, then add your subjects to it."
            action={
              <Button onClick={() => setCreating(true)} icon={<Plus className="size-4" />}>
                Create your first semester
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {semesters.data.map((semester) => (
              <SemesterCard key={semester.id} semester={semester} />
            ))}
          </div>
        )}
      </section>

      {dashboard.data && dashboard.data.recentSubjects.length > 0 && (
        <section className="mt-12" aria-labelledby="recent-heading">
          <h2 id="recent-heading" className="mb-4 text-xl font-semibold">
            Recently updated subjects
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {dashboard.data.recentSubjects.map((subject) => (
              <SubjectCard key={subject.id} subject={subject} showSemester />
            ))}
          </div>
        </section>
      )}

      <SemesterFormDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}
