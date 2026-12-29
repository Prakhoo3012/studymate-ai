import { Archive, ArchiveRestore, CalendarDays, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { SemesterFormDialog } from '@/components/semesters/SemesterFormDialog';
import { DeleteSubjectDialog } from '@/components/subjects/DeleteSubjectDialog';
import { SubjectCard } from '@/components/subjects/SubjectCard';
import { SubjectFormDialog } from '@/components/subjects/SubjectFormDialog';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { PageLoader } from '@/components/ui/Spinner';
import { useDeleteSemester, useSemester, useUpdateSemester } from '@/hooks/useSemesters';
import { useSubjects } from '@/hooks/useSubjects';
import { ApiError, errorMessage } from '@/lib/api';
import { formatDateRange, pluralize } from '@/lib/format';

export default function SemesterPage() {
  const { semesterId } = useParams();
  const navigate = useNavigate();
  const semester = useSemester(semesterId);
  const subjects = useSubjects(semesterId);
  const update = useUpdateSemester(semesterId);
  const remove = useDeleteSemester(semesterId);

  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [creatingSubject, setCreatingSubject] = useState(false);
  const [editingSubject, setEditingSubject] = useState(null);
  const [deletingSubject, setDeletingSubject] = useState(null);

  if (semester.isPending) return <PageLoader />;
  if (semester.isError) {
    const missing = semester.error instanceof ApiError && [400, 404].includes(semester.error.status);
    return (
      <ErrorState
        title={missing ? 'Semester not found' : 'Could not load this semester'}
        message={missing ? 'It may have been deleted, or the link is wrong.' : errorMessage(semester.error)}
        onRetry={missing ? undefined : () => semester.refetch()}
        retrying={semester.isRefetching}
      />
    );
  }

  const data = semester.data;
  const range = formatDateRange(data.startDate, data.endDate);

  const toggleArchive = async () => {
    try {
      await update.mutateAsync({ isArchived: !data.isArchived });
      toast.success(data.isArchived ? 'Semester restored.' : 'Semester archived.');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const deleteSemester = async () => {
    try {
      const result = await remove.mutateAsync();
      const parts = [
        result.deletedSubjects > 0 ? pluralize(result.deletedSubjects, 'subject') : null,
        result.deletedDocuments > 0 ? pluralize(result.deletedDocuments, 'file') : null,
      ].filter(Boolean);
      toast.success(parts.length ? `Semester, ${parts.join(' and ')} deleted.` : 'Semester deleted.');
      navigate('/dashboard', { replace: true });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <>
      <Breadcrumbs items={[{ label: 'Dashboard', href: '/dashboard' }, { label: data.name }]} />

      <div className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold sm:text-3xl">{data.name}</h1>
            {data.isArchived && (
              <Badge>
                <Archive className="size-3" /> Archived
              </Badge>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Layers className="size-4" /> {pluralize(data.subjectCount ?? 0, 'subject')}
            </span>
            {range && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-4" /> {range}
              </span>
            )}
          </div>
          {data.description && (
            <p className="mt-3 max-w-2xl whitespace-pre-line text-sm text-muted">{data.description}</p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)} icon={<Pencil className="size-3.5" />}>
            Edit
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={toggleArchive}
            loading={update.isPending}
            icon={data.isArchived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}
          >
            {data.isArchived ? 'Restore' : 'Archive'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setConfirmingDelete(true)}
            icon={<Trash2 className="size-3.5" />}
            className="hover:text-danger"
          >
            Delete
          </Button>
        </div>
      </div>

      <section className="mt-10" aria-labelledby="subjects-heading">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id="subjects-heading" className="text-xl font-semibold">
            Subjects
          </h2>
          {subjects.data && subjects.data.length > 0 && (
            <Button size="sm" onClick={() => setCreatingSubject(true)} icon={<Plus className="size-4" />}>
              Add subject
            </Button>
          )}
        </div>

        {subjects.isPending ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="h-40" />
            ))}
          </div>
        ) : subjects.isError ? (
          <ErrorState
            message={errorMessage(subjects.error)}
            onRetry={() => subjects.refetch()}
            retrying={subjects.isRefetching}
          />
        ) : subjects.data.length === 0 ? (
          <EmptyState
            icon={<Layers className="size-5" />}
            title="No subjects yet"
            description="Add each course you are taking this semester. Every subject gets its own workspace for slides, lessons and practice."
            action={
              <Button onClick={() => setCreatingSubject(true)} icon={<Plus className="size-4" />}>
                Add your first subject
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {subjects.data.map((subject) => (
              <SubjectCard
                key={subject.id}
                subject={subject}
                onEdit={() => setEditingSubject(subject)}
                onDelete={() => setDeletingSubject(subject)}
              />
            ))}
          </div>
        )}
      </section>

      <SemesterFormDialog open={editing} onClose={() => setEditing(false)} semester={data} />
      <ConfirmDialog
        open={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        onConfirm={deleteSemester}
        loading={remove.isPending}
        title={`Delete “${data.name}”?`}
        description={
          (data.subjectCount ?? 0) > 0
            ? `This permanently deletes the semester, its ${pluralize(data.subjectCount ?? 0, 'subject')} and every file uploaded to them. This cannot be undone.`
            : 'This permanently deletes the semester. This cannot be undone.'
        }
        confirmLabel="Delete semester"
      />
      <SubjectFormDialog open={creatingSubject} onClose={() => setCreatingSubject(false)} semesterId={semesterId} />
      <SubjectFormDialog
        open={editingSubject !== null}
        onClose={() => setEditingSubject(null)}
        semesterId={semesterId}
        subject={editingSubject ?? undefined}
      />
      <DeleteSubjectDialog subject={deletingSubject} onClose={() => setDeletingSubject(null)} />
    </>
  );
}
