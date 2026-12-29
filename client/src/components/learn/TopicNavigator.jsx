import { ListTree } from 'lucide-react';
import { Link } from 'react-router';

import { cn } from '../ui/cn';
import { Spinner } from '../ui/Spinner';
import { SourceChips } from './SourceChips';

export function TopicNavigator({ subjectId, outline, topicId, onSelect, onOpenSource }) {
  if (!outline)
    return (
      <div className="grid place-items-center p-10">
        <Spinner />
      </div>
    );
  if (outline.topics.length === 0) {
    return (
      <div className="p-6 text-sm text-muted">
        <ListTree className="mb-3 size-6 text-accent" />
        {outline.status === 'pending' || outline.status === 'building' ? (
          <p className="flex items-center gap-2">
            <Spinner className="size-3.5" /> Building the course outline from your files…
          </p>
        ) : outline.status === 'failed' ? (
          <p className="text-danger">{outline.error ?? 'The course outline could not be built.'}</p>
        ) : (
          <p>No topics yet. Topics appear once your files are processed.</p>
        )}
        <Link
          to={`/subjects/${subjectId}/outline`}
          className="mt-3 inline-block text-accent underline underline-offset-2"
        >
          Open the course outline
        </Link>
      </div>
    );
  }
  return (
    <ol className="divide-y divide-line">
      {outline.topics.map((topic, index) => {
        const active = topic.id === topicId;
        return (
          <li key={topic.id} className={cn(active && 'bg-accent-soft/60')}>
            <button
              type="button"
              onClick={() => onSelect(topic.id)}
              aria-current={active ? 'true' : undefined}
              className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400/60"
            >
              <span
                className={cn(
                  'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
                  active ? 'bg-brand-600 text-white' : 'bg-subtle text-muted',
                )}
              >
                {index + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{topic.title}</span>
                {topic.summary && <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{topic.summary}</span>}
              </span>
            </button>
            {active && (
              <div className="space-y-3 px-4 pb-4 pl-13">
                {topic.subtopics.length > 0 && (
                  <ul className="space-y-1 text-sm">
                    {topic.subtopics.map((sub) => (
                      <li key={sub.id} className="flex gap-2">
                        <span className="mt-2 size-1 shrink-0 rounded-full bg-brand-400" aria-hidden />
                        {sub.title}
                      </li>
                    ))}
                  </ul>
                )}
                <SourceChips sources={topic.sources} onOpen={onOpenSource} label="Slides" />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
