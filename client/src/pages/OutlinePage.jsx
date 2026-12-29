import { BookOpenText, ListTree, PencilRuler, RefreshCw } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { SourceChips } from '@/components/learn/SourceChips';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { AINotConfiguredNotice, Notice } from '@/components/ui/Notice';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { Spinner } from '@/components/ui/Spinner';
import { useFeatures, useOutline, useRebuildOutline } from '@/hooks/useLearning';
import { useSubject } from '@/hooks/useSubjects';
import { errorMessage } from '@/lib/api';
import { timeAgo } from '@/lib/format';

const LEVEL_TONE = { beginner: 'success', intermediate: 'brand', advanced: 'warning' };

export default function OutlinePage() {
  const { subjectId } = useParams();
  const navigate = useNavigate();
  const subject = useSubject(subjectId);
  const query = useOutline(subjectId);
  const rebuild = useRebuildOutline(subjectId);
  const features = useFeatures();

  const openSource = (source) =>
    navigate(`/subjects/${subjectId}/learn?doc=${source.documentId}&slide=${source.slideNumber}`);
  const onRebuild = async () => {
    try {
      await rebuild.mutateAsync();
      toast.success('Rebuilding the course outline…');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  if (query.isError)
    return (
      <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} retrying={query.isRefetching} />
    );

  const outline = query.data?.outline;
  const documents = query.data?.documents ?? [];
  const processing = documents.filter((d) => d.status === 'QUEUED' || d.status === 'PROCESSING').length;
  const building = outline?.status === 'pending' || outline?.status === 'building';

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'Dashboard', href: '/dashboard' },
          ...(subject.data
            ? [
                { label: subject.data.semester.name, href: `/semesters/${subject.data.semester.id}` },
                { label: subject.data.subject.name, href: `/subjects/${subjectId}` },
              ]
            : []),
          { label: 'Course outline' },
        ]}
      />
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Course outline</h1>
          <p className="mt-1 text-sm text-muted">
            Topics StudyMate found across all files in this subject, in teaching order.
            {outline?.updatedAt && outline.status === 'ready' && ` Updated ${timeAgo(outline.updatedAt)}.`}
          </p>
        </div>
        {outline && outline.status !== 'none' && features.data?.ai !== false && (
          <Button
            variant="secondary"
            size="sm"
            onClick={onRebuild}
            loading={rebuild.isPending}
            disabled={building}
            icon={<RefreshCw className="size-3.5" />}
          >
            Rebuild
          </Button>
        )}
      </div>

      {features.data?.ai === false && <AINotConfiguredNotice feature="Building the course outline" />}
      {processing > 0 && (
        <Notice className="mb-4" title={`${processing} file${processing > 1 ? 's are' : ' is'} still processing`}>
          The outline will update automatically when they finish.
        </Notice>
      )}
      {building && (
        <Notice className="mb-4" title="Building the outline">
          <span className="inline-flex items-center gap-2">
            <Spinner className="size-3.5" /> StudyMate is reading every slide and grouping them into topics…
          </span>
        </Notice>
      )}
      {outline?.status === 'failed' && (
        <Notice tone="warning" className="mb-4" title="The outline could not be built">
          {outline.error}
        </Notice>
      )}

      {!outline ? (
        <div className="space-y-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : outline.topics.length === 0 ? (
        !building && (
          <EmptyState
            icon={<ListTree className="size-5" />}
            title="No topics yet"
            description={
              documents.length === 0
                ? 'Upload your course files and StudyMate will organise them into topics.'
                : 'Topics appear here once your files have been processed.'
            }
            action={
              <ButtonLink href={`/subjects/${subjectId}`} variant="secondary">
                Course materials
              </ButtonLink>
            }
          />
        )
      ) : (
        <ol className="space-y-4">
          {outline.topics.map((topic, index) => (
            <li key={topic.id} className="rounded-2xl border border-line bg-surface p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex min-w-0 gap-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft font-semibold text-accent">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold">{topic.title}</h2>
                      <Badge tone={LEVEL_TONE[topic.difficulty]}>{topic.difficulty}</Badge>
                    </div>
                    {topic.summary && <p className="mt-1 text-sm text-muted">{topic.summary}</p>}
                    {topic.prerequisites.length > 0 && (
                      <p className="mt-2 text-xs text-muted">
                        <span className="font-medium text-ink">Know first:</span> {topic.prerequisites.join(', ')}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <ButtonLink
                    href={`/subjects/${subjectId}/learn?topic=${topic.id}`}
                    size="sm"
                    icon={<BookOpenText className="size-3.5" />}
                  >
                    Learn
                  </ButtonLink>
                  <ButtonLink
                    href={`/subjects/${subjectId}/practice?topic=${topic.id}`}
                    size="sm"
                    variant="secondary"
                    icon={<PencilRuler className="size-3.5" />}
                  >
                    Practise
                  </ButtonLink>
                </div>
              </div>
              {topic.subtopics.length > 0 && (
                <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:pl-13">
                  {topic.subtopics.map((sub) => (
                    <li key={sub.id} className="rounded-xl bg-subtle/70 px-3 py-2.5">
                      <p className="text-sm font-medium">{sub.title}</p>
                      {sub.summary && <p className="mt-0.5 text-xs text-muted">{sub.summary}</p>}
                      <div className="mt-2">
                        <SourceChips sources={sub.sources} onOpen={openSource} label="Slides" />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
