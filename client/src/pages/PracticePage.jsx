import { ChevronRight, PencilRuler, Sparkles } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SelectField } from '@/components/ui/Field';
import { AINotConfiguredNotice } from '@/components/ui/Notice';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { Spinner } from '@/components/ui/Spinner';
import { useCreateQuiz, useFeatures, useOutline, useQuizzes } from '@/hooks/useLearning';
import { useSubject } from '@/hooks/useSubjects';
import { errorMessage } from '@/lib/api';
import { timeAgo } from '@/lib/format';

const TYPES = [
  { value: 'mcq', label: 'Multiple choice', hint: 'Pick one of four' },
  { value: 'true_false', label: 'True / false', hint: 'Quick concept checks' },
  { value: 'numerical', label: 'Numericals', hint: 'Calculate; answers are checked' },
  { value: 'short_answer', label: 'Short answer', hint: 'Explain in your words' },
];

const STATUS_LABEL = {
  generating: 'Preparing',
  ready: 'Not submitted',
  grading: 'Grading',
  graded: 'Graded',
  failed: 'Failed',
};

export default function PracticePage() {
  const { subjectId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const subject = useSubject(subjectId);
  const outline = useOutline(subjectId);
  const quizzes = useQuizzes(subjectId);
  const features = useFeatures();
  const create = useCreateQuiz(subjectId);

  const [topicId, setTopicId] = useState(params.get('topic') ?? '');
  const [difficulty, setDifficulty] = useState('intermediate');
  const [count, setCount] = useState(5);
  const [types, setTypes] = useState(['mcq', 'true_false', 'numerical', 'short_answer']);

  const hasMaterial = outline.data?.documents.some((d) => d.status === 'COMPLETED') ?? false;
  const topics = outline.data?.outline.topics ?? [];

  const onSubmit = async (event) => {
    event.preventDefault();
    try {
      const quiz = await create.mutateAsync({ topicId: topicId || undefined, difficulty, count, types });
      navigate(`/quizzes/${quiz.id}`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const toggleType = (type) =>
    setTypes((current) => (current.includes(type) ? current.filter((t) => t !== type) : [...current, type]));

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
          { label: 'Practice' },
        ]}
      />
      <h1 className="text-2xl font-bold sm:text-3xl">Practice</h1>
      <p className="mt-1 text-sm text-muted">
        Fresh questions written from your professor’s material. Numerical answers are re-calculated by StudyMate before
        you see them.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <h2 className="mb-4 flex items-center gap-2 font-semibold">
            <Sparkles className="size-4 text-accent" /> New quiz
          </h2>
          {features.data?.ai === false ? (
            <AINotConfiguredNotice feature="Practice questions" />
          ) : outline.isPending ? (
            <Skeleton className="h-64" />
          ) : !hasMaterial ? (
            <p className="text-sm text-muted">
              Upload and process at least one file in this subject first.{' '}
              <Link className="text-accent underline" to={`/subjects/${subjectId}`}>
                Course materials
              </Link>
            </p>
          ) : (
            <form onSubmit={onSubmit} className="space-y-5">
              <SelectField label="Topic" value={topicId} onChange={(e) => setTopicId(e.target.value)}>
                <option value="">Whole subject (mixed)</option>
                {topics.map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    {topic.title}
                  </option>
                ))}
              </SelectField>
              <div>
                <p className="mb-1.5 text-sm font-medium">Difficulty</p>
                <SegmentedControl
                  label="Difficulty"
                  value={difficulty}
                  onChange={setDifficulty}
                  options={[
                    { value: 'beginner', label: 'Beginner' },
                    { value: 'intermediate', label: 'Intermediate' },
                    { value: 'advanced', label: 'Advanced' },
                  ]}
                />
              </div>
              <SelectField
                label="Number of questions"
                value={String(count)}
                onChange={(e) => setCount(Number(e.target.value))}
              >
                {[3, 5, 10, 15, 20].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </SelectField>
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium">Question types</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {TYPES.map((type) => (
                    <label
                      key={type.value}
                      className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line p-3 has-[:checked]:border-brand-400 has-[:checked]:bg-accent-soft/60"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 accent-brand-600"
                        checked={types.includes(type.value)}
                        onChange={() => toggleType(type.value)}
                      />
                      <span>
                        <span className="block text-sm font-medium">{type.label}</span>
                        <span className="block text-xs text-muted">{type.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {types.length === 0 && <p className="mt-1.5 text-xs text-danger">Choose at least one type.</p>}
              </fieldset>
              <Button
                type="submit"
                loading={create.isPending}
                disabled={types.length === 0}
                icon={<PencilRuler className="size-4" />}
              >
                Create quiz
              </Button>
            </form>
          )}
        </Card>

        <div>
          <h2 className="mb-3 font-semibold">Your quizzes</h2>
          {quizzes.isPending ? (
            <Skeleton className="h-40" />
          ) : quizzes.isError ? (
            <ErrorState message={errorMessage(quizzes.error)} onRetry={() => quizzes.refetch()} />
          ) : quizzes.data.length === 0 ? (
            <EmptyState
              icon={<PencilRuler className="size-5" />}
              title="No quizzes yet"
              description="Your quiz history and scores will appear here."
            />
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {quizzes.data.map((quiz) => (
                <li key={quiz.id}>
                  <Link
                    to={`/quizzes/${quiz.id}`}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400/60"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{quiz.topicTitle ?? 'Whole subject'}</p>
                      <p className="text-xs text-muted">
                        {quiz.difficulty} · {quiz.questionCount || quiz.requestedCount} questions ·{' '}
                        {timeAgo(quiz.createdAt)}
                      </p>
                    </div>
                    {quiz.status === 'graded' ? (
                      <span className="text-sm font-semibold tabular-nums text-accent">
                        {quiz.score}/{quiz.maxScore}
                      </span>
                    ) : (
                      <Badge tone={quiz.status === 'failed' ? 'danger' : 'neutral'}>
                        {(quiz.status === 'generating' || quiz.status === 'grading') && <Spinner className="size-3" />}
                        {STATUS_LABEL[quiz.status]}
                      </Badge>
                    )}
                    <ChevronRight className="size-4 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
