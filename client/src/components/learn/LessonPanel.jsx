import { BookMarked, GraduationCap, MessageCircleQuestion, RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useGenerateLesson, useLesson } from '@/hooks/useLearning';
import { errorMessage } from '@/lib/api';

import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { Markdown } from '../ui/Markdown';
import { AINotConfiguredNotice } from '../ui/Notice';
import { SegmentedControl } from '../ui/SegmentedControl';
import { ErrorState, Skeleton } from '../ui/States';
import { SourceChips } from './SourceChips';

const DIFFICULTY_OPTIONS = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
];

const SECTION_LABEL = {
  overview: 'Overview',
  prerequisite: 'Before you start',
  explanation: 'Explanation',
  formula: 'Formula',
  derivation: 'Derivation',
  diagram: 'Diagram',
  example: 'Example',
  worked_example: 'Worked example',
  practice: 'Practice',
  summary: 'Summary',
  recap: 'Recap',
};

function Section({ section, onOpenSource }) {
  const professor = section.kind === 'professor';
  return (
    <section
      className={cn(
        'rounded-xl border p-4',
        professor
          ? 'border-brand-200 border-l-4 border-l-brand-500 bg-surface dark:border-brand-800'
          : 'border-dashed border-line bg-subtle/60',
      )}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.7rem] font-semibold uppercase tracking-wide',
            professor ? 'bg-accent-soft text-accent' : 'bg-surface text-muted',
          )}
        >
          {professor ? <BookMarked className="size-3" /> : <Sparkles className="size-3" />}
          {professor ? 'From your slides' : 'Added by StudyMate'}
        </span>
        <span className="text-xs text-muted">{SECTION_LABEL[section.type] ?? section.type}</span>
      </div>
      {section.heading && <h3 className="mb-2 font-semibold">{section.heading}</h3>}
      <Markdown>{section.body}</Markdown>
      {section.sources.length > 0 && (
        <div className="mt-3">
          <SourceChips sources={section.sources} onOpen={onOpenSource} />
        </div>
      )}
    </section>
  );
}

function LessonBody({ lesson, onOpenSource, onAsk }) {
  return (
    <div className="space-y-4">
      <header>
        <h2 className="font-display text-xl font-bold">{lesson.title}</h2>
        {lesson.summary && <p className="mt-1 text-sm text-muted">{lesson.summary}</p>}
      </header>
      {lesson.sections.map((section, index) => (
        <Section key={index} section={section} onOpenSource={onOpenSource} />
      ))}
      {lesson.keyTerms.length > 0 && (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h3 className="mb-2 font-semibold">Key terms</h3>
          <dl className="space-y-2 text-sm">
            {lesson.keyTerms.map((term) => (
              <div key={term.term}>
                <dt className="font-medium">{term.term}</dt>
                <dd className="text-muted">
                  <Markdown className="text-sm text-muted">{term.definition}</Markdown>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {lesson.followUpQuestions.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Ask next</h3>
          <div className="flex flex-col items-start gap-1.5">
            {lesson.followUpQuestions.map((question) => (
              <button
                key={question}
                type="button"
                onClick={() => onAsk(question)}
                className="inline-flex items-start gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-left text-sm hover:border-brand-300 hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60"
              >
                <MessageCircleQuestion className="mt-0.5 size-4 shrink-0 text-accent" /> {question}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function LessonPanel({ target, targetLabel, difficulty, onDifficulty, aiAvailable, onOpenSource, onAsk }) {
  const lesson = useLesson(target, difficulty);
  const generate = useGenerateLesson(target, difficulty);
  const data = lesson.data;
  const busy = generate.isPending || data?.status === 'PENDING' || data?.status === 'GENERATING';

  const start = async (regenerate) => {
    try {
      await generate.mutateAsync(regenerate);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const noun = target?.mode === 'topic' ? 'topic' : 'slide';

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <SegmentedControl
          label="Difficulty"
          size="sm"
          value={difficulty}
          onChange={onDifficulty}
          options={DIFFICULTY_OPTIONS}
        />
        {data?.status === 'READY' && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => start(true)}
            disabled={busy || !aiAvailable}
            icon={<RefreshCw className="size-3.5" />}
          >
            Rewrite
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4" aria-live="polite">
        {!target ? (
          <p className="text-sm text-muted">Choose a slide or topic to study.</p>
        ) : lesson.isPending ? (
          <Skeleton className="h-64" />
        ) : lesson.isError ? (
          <ErrorState
            message={errorMessage(lesson.error)}
            onRetry={() => lesson.refetch()}
            retrying={lesson.isRefetching}
          />
        ) : data?.status === 'READY' ? (
          <LessonBody lesson={data} onOpenSource={onOpenSource} onAsk={onAsk} />
        ) : busy ? (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-medium text-accent">
              <Sparkles className="size-4 animate-pulse" /> StudyMate is preparing your {difficulty} lesson on{' '}
              {targetLabel}…
            </p>
            <p className="text-xs text-muted">
              This usually takes under a minute
              {target.mode === 'topic' ? ' (topic lessons can take a little longer)' : ''}. You can keep reading the
              slides meanwhile.
            </p>
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-28" />
            <Skeleton className="h-20" />
          </div>
        ) : (
          <div className="flex flex-col items-center px-4 py-10 text-center">
            <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
              <GraduationCap className="size-6" />
            </div>
            <h2 className="font-semibold">Learn {targetLabel}</h2>
            <p className="mt-1 max-w-sm text-sm text-muted">
              StudyMate explains the {noun} step by step at {difficulty} level, with examples. What comes from your
              professor’s slides is marked separately from what the AI adds.
            </p>
            {data?.status === 'FAILED' && (
              <p className="mt-3 max-w-sm text-sm text-danger">{data.error ?? 'The last attempt failed.'}</p>
            )}
            {aiAvailable ? (
              <Button
                className="mt-5"
                onClick={() => start(data?.status === 'FAILED')}
                loading={generate.isPending}
                icon={<Sparkles className="size-4" />}
              >
                {data?.status === 'FAILED' ? 'Try again' : `Explain this ${noun}`}
              </Button>
            ) : (
              <AINotConfiguredNotice />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
