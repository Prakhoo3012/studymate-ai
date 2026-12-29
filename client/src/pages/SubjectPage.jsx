import { BookOpenText, ListTree, Pencil, PencilRuler, Trash2, UserRound } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { useState } from 'react';
import { CourseMaterials } from '@/components/documents/CourseMaterials';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { DeleteSubjectDialog } from '@/components/subjects/DeleteSubjectDialog';
import { SubjectFormDialog } from '@/components/subjects/SubjectFormDialog';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/States';
import { PageLoader } from '@/components/ui/Spinner';
import { useSubject } from '@/hooks/useSubjects';
import { ApiError, errorMessage } from '@/lib/api';

export default function SubjectWorkspacePage() {
  const { subjectId } = useParams();
  const navigate = useNavigate();
  const query = useSubject(subjectId);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (query.isPending) return <PageLoader />;
  if (query.isError) {
    const missing = query.error instanceof ApiError && [400, 404].includes(query.error.status);
    return (
      <ErrorState
        title={missing ? 'Subject not found' : 'Could not load this subject'}
        message={missing ? 'It may have been deleted, or the link is wrong.' : errorMessage(query.error)}
        onRetry={missing ? undefined : () => query.refetch()}
        retrying={query.isRefetching}
      />
    );
  }

  const { subject, semester } = query.data;

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: semester.name, href: `/semesters/${semester.id}` },
          { label: subject.name },
        ]}
      />

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="h-2" style={{ backgroundColor: subject.color }} aria-hidden />
        <div className="flex flex-col gap-5 p-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span
              className="grid size-14 shrink-0 place-items-center rounded-2xl text-xl font-bold"
              style={{ backgroundColor: `${subject.color}1f`, color: subject.color }}
              aria-hidden
            >
              {subject.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold sm:text-3xl">{subject.name}</h1>
                {subject.code && <Badge tone="brand">{subject.code}</Badge>}
              </div>
              {subject.professor && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm text-muted">
                  <UserRound className="size-4" /> {subject.professor}
                </p>
              )}
              {subject.description && (
                <p className="mt-3 max-w-2xl whitespace-pre-line text-sm text-muted">{subject.description}</p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setEditing(true)}
              icon={<Pencil className="size-3.5" />}
            >
              Edit
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDeleting(true)}
              icon={<Trash2 className="size-3.5" />}
              className="hover:text-danger"
            >
              Delete
            </Button>
          </div>
        </div>
      </div>

      <section className="mt-8" aria-labelledby="study-heading">
        <h2 id="study-heading" className="sr-only">
          Study
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            {
              href: `/subjects/${subject.id}/learn`,
              icon: BookOpenText,
              title: 'Learn',
              text: 'Slide-by-slide or topic lessons, with a doubt solver beside them.',
            },
            {
              href: `/subjects/${subject.id}/outline`,
              icon: ListTree,
              title: 'Course outline',
              text:
                subject.outlineStatus === 'ready'
                  ? 'Topics across all your files, in teaching order.'
                  : subject.outlineStatus === 'pending' || subject.outlineStatus === 'building'
                    ? 'Being built from your files…'
                    : 'Built automatically once files are processed.',
            },
            {
              href: `/subjects/${subject.id}/practice`,
              icon: PencilRuler,
              title: 'Practice',
              text: 'Quizzes and numericals with step-by-step solutions.',
            },
          ].map((item) => (
            <Link
              key={item.title}
              to={item.href}
              className="group flex gap-3 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-brand-300 hover:bg-accent-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                <item.icon className="size-5" />
              </span>
              <span>
                <span className="block font-semibold group-hover:text-accent">{item.title}</span>
                <span className="mt-0.5 block text-sm text-muted">{item.text}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-10" aria-labelledby="materials-heading">
        <h2 id="materials-heading" className="mb-4 text-xl font-semibold">
          Course materials
        </h2>
        <CourseMaterials subjectId={subject.id} />
      </section>

      <SubjectFormDialog
        open={editing}
        onClose={() => setEditing(false)}
        semesterId={subject.semesterId}
        subject={subject}
      />
      <DeleteSubjectDialog
        subject={deleting ? subject : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => navigate(`/semesters/${semester.id}`, { replace: true })}
      />
    </>
  );
}
