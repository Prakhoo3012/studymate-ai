import { ArrowLeft, BookOpenText, ListTree, MessagesSquare, Presentation } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useCallback, useMemo, useState } from 'react';
import { ChatPanel } from '@/components/learn/ChatPanel';
import { LessonPanel } from '@/components/learn/LessonPanel';
import { SlideViewer } from '@/components/learn/SlideViewer';
import { TopicNavigator } from '@/components/learn/TopicNavigator';
import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { ButtonLink } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { EmptyState } from '@/components/ui/States';
import { PageLoader } from '@/components/ui/Spinner';
import { useMe } from '@/hooks/useAuth';
import { useDocuments } from '@/hooks/useDocuments';
import { useFeatures, useOutline } from '@/hooks/useLearning';
import { useSubject } from '@/hooks/useSubjects';

export default function LearnPage() {
  const { subjectId } = useParams();
  const [params] = useSearchParams();
  const navigateTo = useNavigate();
  const me = useMe();
  const subject = useSubject(subjectId);
  const documentsQuery = useDocuments(subjectId);
  const outline = useOutline(subjectId);
  const features = useFeatures();

  const [difficulty, setDifficulty] = useState(null);
  const [slide, setSlide] = useState(null);
  const [panel, setPanel] = useState('lesson');
  const [pendingQuestion, setPendingQuestion] = useState(null);

  // Oldest first: lecture 1 before lecture 2.
  const ready = useMemo(
    () =>
      (documentsQuery.data?.documents ?? [])
        .filter((d) => d.status === 'COMPLETED')
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [documentsQuery.data],
  );
  const topicParam = params.get('topic');
  const mode = topicParam !== null ? 'topic' : 'slide';
  const documentId =
    params.get('doc') && ready.some((d) => d.id === params.get('doc')) ? params.get('doc') : (ready[0]?.id ?? null);
  const slideNumber = Math.max(1, Number.parseInt(params.get('slide') ?? '1', 10) || 1);
  const topics = outline.data?.outline.topics ?? [];
  const topic = topics.find((t) => t.id === topicParam) ?? (mode === 'topic' ? topics[0] : undefined);
  const level = difficulty ?? me.data?.preferences.difficulty ?? 'intermediate';

  const go = useCallback(
    (query) =>
      navigateTo(`/subjects/${subjectId}/learn?${new URLSearchParams(query)}`, {
        replace: true,
        preventScrollReset: true,
      }),
    [navigateTo, subjectId],
  );
  const navigate = useCallback((doc, n) => go({ doc, slide: String(n) }), [go]);
  const openSource = useCallback(
    (source) => {
      navigate(source.documentId, source.slideNumber);
      setPanel('viewer');
    },
    [navigate],
  );
  const ask = useCallback((text) => {
    setPendingQuestion({ text, nonce: Date.now() });
    setPanel('chat');
  }, []);

  if (subject.isPending || documentsQuery.isPending) return <PageLoader />;

  const subjectName = subject.data?.subject.name ?? 'Subject';
  const doc = ready.find((d) => d.id === documentId);
  const slideReady = slide && slide.documentId === documentId && slide.slideNumber === slideNumber ? slide : null;

  const target =
    mode === 'topic'
      ? topic
        ? { mode: 'topic', topicId: topic.id }
        : null
      : slideReady
        ? { mode: 'slide', slideId: slideReady.id }
        : null;
  const targetLabel =
    mode === 'topic'
      ? topic
        ? `“${topic.title}”`
        : 'this topic'
      : `slide ${slideNumber}${slideReady?.title ? ` (“${slideReady.title}”)` : ''}`;
  const focus =
    mode === 'topic'
      ? topic
        ? { topicId: topic.id, label: `the topic “${topic.title}”` }
        : null
      : doc
        ? { documentId: doc.id, slideNumber, label: `slide ${slideNumber} of ${doc.originalName}` }
        : null;
  const aiAvailable = features.data?.ai ?? true;

  const header = (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-3 sm:px-4">
      <Link
        to={`/subjects/${subjectId}`}
        className="grid size-9 place-items-center rounded-lg text-muted hover:bg-subtle hover:text-ink"
        aria-label={`Back to ${subjectName}`}
        title="Back to subject"
      >
        <ArrowLeft className="size-4" />
      </Link>
      <span className="hidden md:block">
        <Logo href="/dashboard" />
      </span>
      <span className="hidden h-6 w-px bg-line md:block" aria-hidden />
      <h1 className="min-w-0 flex-1 truncate font-display text-sm font-semibold sm:text-base">{subjectName}</h1>
      <SegmentedControl
        label="Teaching mode"
        size="sm"
        value={mode}
        onChange={(m) =>
          m === 'topic'
            ? go({ topic: topic?.id ?? topics[0]?.id ?? '' })
            : documentId
              ? navigate(documentId, slideNumber)
              : go({})
        }
        options={[
          { value: 'slide', label: 'Slide by slide' },
          { value: 'topic', label: 'By topic' },
        ]}
      />
      <ThemeToggle />
    </header>
  );

  if (ready.length === 0) {
    const processing = documentsQuery.data?.documents.some((d) => d.status === 'QUEUED' || d.status === 'PROCESSING');
    return (
      <>
        {header}
        <div className="grid flex-1 place-items-center p-6">
          <EmptyState
            icon={<Presentation className="size-5" />}
            title={processing ? 'Your files are still being processed' : 'Nothing to study yet'}
            description={
              processing
                ? 'This page will be ready as soon as the first file finishes. It usually takes under a minute.'
                : 'Upload your professor’s slides or notes for this subject first.'
            }
            action={
              <ButtonLink href={`/subjects/${subjectId}`} variant="secondary">
                Go to course materials
              </ButtonLink>
            }
          />
        </div>
      </>
    );
  }

  const tabs = [
    { id: 'viewer', label: mode === 'topic' ? 'Topics' : 'Slides', icon: mode === 'topic' ? ListTree : Presentation },
    { id: 'lesson', label: 'Lesson', icon: BookOpenText },
    { id: 'chat', label: 'Ask', icon: MessagesSquare },
  ];

  return (
    <>
      {header}
      <nav aria-label="Workspace panels" className="flex shrink-0 border-b border-line bg-surface xl:hidden">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setPanel(tab.id)}
            aria-pressed={panel === tab.id}
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 py-2.5 text-sm font-medium',
              panel === tab.id ? 'border-b-2 border-brand-600 text-accent' : 'text-muted',
            )}
          >
            <tab.icon className="size-4" /> {tab.label}
          </button>
        ))}
      </nav>
      <div className="grid min-h-0 flex-1 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1.15fr)_minmax(340px,0.8fr)]">
        <section
          aria-label={mode === 'topic' ? 'Topics' : 'Slide viewer'}
          className={cn('min-h-0 border-line bg-canvas xl:block xl:border-r', panel === 'viewer' ? 'block' : 'hidden')}
        >
          {mode === 'topic' ? (
            <div className="h-full overflow-y-auto">
              <TopicNavigator
                subjectId={subjectId}
                outline={outline.data?.outline}
                topicId={topic?.id ?? null}
                onSelect={(id) => go({ topic: id })}
                onOpenSource={openSource}
              />
            </div>
          ) : (
            documentId && (
              <SlideViewer
                documents={ready}
                documentId={documentId}
                slideNumber={slideNumber}
                onNavigate={navigate}
                onSlide={setSlide}
              />
            )
          )}
        </section>
        <section
          aria-label="Lesson"
          className={cn(
            'min-h-0 bg-surface xl:block xl:border-r xl:border-line',
            panel === 'lesson' ? 'block' : 'hidden',
          )}
        >
          <LessonPanel
            target={target}
            targetLabel={targetLabel}
            difficulty={level}
            onDifficulty={setDifficulty}
            aiAvailable={aiAvailable}
            onOpenSource={openSource}
            onAsk={ask}
          />
        </section>
        <section
          aria-label="Ask a doubt"
          className={cn('min-h-0 bg-canvas xl:block', panel === 'chat' ? 'block' : 'hidden')}
        >
          <ChatPanel
            subjectId={subjectId}
            focus={focus}
            aiAvailable={aiAvailable}
            onOpenSource={openSource}
            pendingQuestion={pendingQuestion}
          />
        </section>
      </div>
    </>
  );
}
