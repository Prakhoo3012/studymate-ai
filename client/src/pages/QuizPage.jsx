import { ArrowLeft, BadgeCheck, CheckCircle2, CircleDashed, RotateCcw, XCircle } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { SourceChips } from '@/components/learn/SourceChips';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { cn } from '@/components/ui/cn';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Markdown } from '@/components/ui/Markdown';
import { ErrorState } from '@/components/ui/States';
import { PageLoader, Spinner } from '@/components/ui/Spinner';
import { useQuiz, useSubmitQuiz } from '@/hooks/useLearning';
import { ApiError, errorMessage } from '@/lib/api';

const TYPE_LABEL = {
  mcq: 'Multiple choice',
  true_false: 'True / false',
  numerical: 'Numerical',
  short_answer: 'Short answer',
};

function QuestionInput({ question, value, onChange }) {
  const name = `q-${question.id}`;
  if (question.type === 'mcq') {
    return (
      <div className="space-y-2" role="radiogroup" aria-label="Options">
        {question.options.map((option, index) => (
          <label
            key={index}
            className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 hover:bg-subtle has-[:checked]:border-brand-400 has-[:checked]:bg-accent-soft/60"
          >
            <input
              type="radio"
              name={name}
              className="mt-1 size-4 accent-brand-600"
              checked={value === String(index)}
              onChange={() => onChange(String(index))}
            />
            <span className="min-w-0 flex-1">
              <Markdown className="text-sm">{option}</Markdown>
            </span>
          </label>
        ))}
      </div>
    );
  }
  if (question.type === 'true_false') {
    return (
      <div className="flex gap-2" role="radiogroup" aria-label="True or false">
        {['true', 'false'].map((option) => (
          <label
            key={option}
            className="flex cursor-pointer items-center gap-2 rounded-xl border border-line px-4 py-2.5 text-sm hover:bg-subtle has-[:checked]:border-brand-400 has-[:checked]:bg-accent-soft/60"
          >
            <input
              type="radio"
              name={name}
              className="size-4 accent-brand-600"
              checked={value === option}
              onChange={() => onChange(option)}
            />
            {option === 'true' ? 'True' : 'False'}
          </label>
        ))}
      </div>
    );
  }
  if (question.type === 'numerical') {
    return (
      <div className="flex max-w-sm items-center gap-2">
        <input
          aria-label="Your answer"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="e.g. 9.81 or 3.2e-3"
          maxLength={200}
          className="h-10 flex-1 rounded-lg border border-line bg-surface px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60"
        />
        {question.unit && <span className="text-sm text-muted">{question.unit}</span>}
      </div>
    );
  }
  return (
    <textarea
      aria-label="Your answer"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      rows={3}
      maxLength={5000}
      placeholder="Answer in a few sentences"
      className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60"
    />
  );
}

function correctAnswerText(question) {
  switch (question.type) {
    case 'mcq':
      return question.options[question.correctOptionIndex ?? 0] ?? '';
    case 'true_false':
      return question.correctBoolean ? 'True' : 'False';
    case 'numerical':
      return `${question.numericAnswer}${question.unit ? ` ${question.unit}` : ''}`;
    default:
      return question.modelAnswer ?? '';
  }
}

function Result({ question, answer, index, onOpenSource }) {
  const score = answer?.score ?? 0;
  const Icon = score >= 1 ? CheckCircle2 : score > 0 ? CircleDashed : XCircle;
  const response =
    question.type === 'mcq' && answer?.response
      ? (question.options[Number(answer.response)] ?? answer.response)
      : question.type === 'true_false' && answer?.response
        ? answer.response === 'true'
          ? 'True'
          : 'False'
        : answer?.response;
  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <Icon
          className={cn(
            'mt-0.5 size-5 shrink-0',
            score >= 1 ? 'text-success' : score > 0 ? 'text-warning' : 'text-danger',
          )}
          aria-label={score >= 1 ? 'Correct' : score > 0 ? 'Partly correct' : 'Incorrect'}
        />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="font-semibold text-ink">Question {index + 1}</span> · {TYPE_LABEL[question.type]}
            {question.type === 'numerical' && question.verified && (
              <Badge tone="success">
                <BadgeCheck className="size-3" /> Answer verified
              </Badge>
            )}
          </div>
          <Markdown>{question.stem}</Markdown>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div className="rounded-lg bg-subtle p-3">
              <dt className="text-xs text-muted">Your answer</dt>
              <dd className="mt-0.5 whitespace-pre-wrap">
                {response?.trim() ? response : <span className="text-muted">No answer</span>}
              </dd>
            </div>
            <div className="rounded-lg bg-success-soft p-3">
              <dt className="text-xs text-muted">
                {question.type === 'short_answer' ? 'Model answer' : 'Correct answer'}
              </dt>
              <dd className="mt-0.5">
                <Markdown className="text-sm">{correctAnswerText(question)}</Markdown>
              </dd>
            </div>
          </dl>
          {answer?.feedback && (
            <p className="text-sm">
              <span className="font-medium">Feedback: </span>
              {answer.feedback}
            </p>
          )}
          {question.explanation && (
            <details className="rounded-lg border border-line p-3">
              <summary className="cursor-pointer text-sm font-medium text-accent">Step-by-step solution</summary>
              <div className="mt-2">
                <Markdown>{question.explanation}</Markdown>
              </div>
            </details>
          )}
          {question.sources && <SourceChips sources={question.sources} onOpen={onOpenSource} label="From" />}
        </div>
      </div>
    </Card>
  );
}

export default function QuizPage() {
  const { quizId } = useParams();
  const navigate = useNavigate();
  const query = useQuiz(quizId);
  const submit = useSubmitQuiz(quizId);
  const storageKey = `quiz-answers:${quizId}`;
  const [answers, setAnswers] = useState({});
  const [confirming, setConfirming] = useState(false);

  // Keep answers if the page is refreshed before submitting.
  useEffect(() => {
    const saved = sessionStorage.getItem(storageKey);
    if (saved) setAnswers(JSON.parse(saved));
  }, [storageKey]);
  const setAnswer = (id, value) =>
    setAnswers((current) => {
      const next = { ...current, [id]: value };
      sessionStorage.setItem(storageKey, JSON.stringify(next));
      return next;
    });

  if (query.isPending) return <PageLoader />;
  if (query.isError) {
    const missing = query.error instanceof ApiError && [400, 404].includes(query.error.status);
    return (
      <ErrorState
        title={missing ? 'Quiz not found' : 'Could not load this quiz'}
        message={missing ? 'It may have been deleted.' : errorMessage(query.error)}
        onRetry={missing ? undefined : () => query.refetch()}
      />
    );
  }

  const { quiz, questions } = query.data;
  const back = `/subjects/${quiz.subjectId}/practice`;
  const openSource = (s) => navigate(`/subjects/${quiz.subjectId}/learn?doc=${s.documentId}&slide=${s.slideNumber}`);
  const unanswered = questions.filter((q) => !answers[q.id]?.trim()).length;

  const doSubmit = async () => {
    try {
      await submit.mutateAsync(questions.map((q) => ({ questionId: q.id, response: answers[q.id] ?? '' })));
      sessionStorage.removeItem(storageKey);
      setConfirming(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };
  const onSubmit = (event) => {
    event.preventDefault();
    if (unanswered > 0) setConfirming(true);
    else void doSubmit();
  };

  const heading = (
    <div className="mb-6">
      <ButtonLink href={back} variant="ghost" size="sm" icon={<ArrowLeft className="size-4" />} className="-ml-3 mb-2">
        Practice
      </ButtonLink>
      <h1 className="text-2xl font-bold">{quiz.topicTitle ?? 'Whole-subject quiz'}</h1>
      <p className="mt-1 text-sm capitalize text-muted">
        {quiz.difficulty} · {questions.length || quiz.requestedCount} questions
      </p>
    </div>
  );

  if (quiz.status === 'generating' || quiz.status === 'grading') {
    return (
      <>
        {heading}
        <Card className="flex flex-col items-center gap-3 p-10 text-center" aria-live="polite">
          <Spinner />
          <p className="font-medium">
            {quiz.status === 'generating' ? 'Writing your questions…' : 'Grading your answers…'}
          </p>
          <p className="text-sm text-muted">
            {quiz.status === 'generating'
              ? 'StudyMate is reading your material and checking every numerical answer. This takes up to a minute.'
              : 'Short answers are being marked. This only takes a moment.'}
          </p>
        </Card>
      </>
    );
  }
  if (quiz.status === 'failed') {
    return (
      <>
        {heading}
        <ErrorState title="This quiz could not be created" message={quiz.error ?? 'Please try again.'} />
        <div className="mt-4 text-center">
          <ButtonLink href={back} icon={<RotateCcw className="size-4" />}>
            Try another quiz
          </ButtonLink>
        </div>
      </>
    );
  }
  if (quiz.status === 'graded') {
    const answerById = new Map(query.data.answers.map((a) => [a.questionId, a]));
    const percent = quiz.maxScore ? Math.round(((quiz.score ?? 0) / quiz.maxScore) * 100) : 0;
    return (
      <>
        {heading}
        <Card className="mb-6 flex flex-col items-center gap-1 p-6 text-center sm:flex-row sm:gap-6 sm:text-left">
          <p className="font-display text-4xl font-bold text-accent tabular-nums">{percent}%</p>
          <div>
            <p className="font-semibold">
              You scored {quiz.score} out of {quiz.maxScore}
            </p>
            <p className="text-sm text-muted">
              {percent >= 80
                ? 'Great work — try a harder level next.'
                : percent >= 50
                  ? 'Good progress. Review the solutions below.'
                  : 'Review the solutions and the slides they come from, then try again.'}
            </p>
          </div>
          <ButtonLink
            href={back}
            variant="secondary"
            size="sm"
            className="sm:ml-auto"
            icon={<RotateCcw className="size-3.5" />}
          >
            New quiz
          </ButtonLink>
        </Card>
        <div className="space-y-4">
          {questions.map((question, index) => (
            <Result
              key={question.id}
              question={question}
              answer={answerById.get(question.id)}
              index={index}
              onOpenSource={openSource}
            />
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      {heading}
      <form onSubmit={onSubmit} className="space-y-4">
        {questions.map((question, index) => (
          <Card key={question.id} className="p-5">
            <p className="mb-2 text-xs text-muted">
              <span className="font-semibold text-ink">Question {index + 1}</span> · {TYPE_LABEL[question.type]}
            </p>
            <Markdown className="mb-4">{question.stem}</Markdown>
            <QuestionInput
              question={question}
              value={answers[question.id] ?? ''}
              onChange={(v) => setAnswer(question.id, v)}
            />
          </Card>
        ))}
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
          <p className="text-sm text-muted">
            {unanswered === 0 ? 'All questions answered.' : `${unanswered} unanswered`}
          </p>
          <Button type="submit" loading={submit.isPending}>
            Submit answers
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={doSubmit}
        loading={submit.isPending}
        title="Submit with unanswered questions?"
        description={`${unanswered} question${unanswered > 1 ? 's are' : ' is'} still empty and will be marked wrong.`}
        confirmLabel="Submit anyway"
        variant="primary"
      />
    </>
  );
}
