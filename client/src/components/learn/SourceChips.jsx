import { FileText } from 'lucide-react';

export function SourceChips({ sources, onOpen, label = 'Source' }) {
  if (sources.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted">{label}:</span>
      {sources.map((source) => (
        <button
          key={`${source.documentId}:${source.slideNumber}`}
          type="button"
          onClick={() => onOpen(source)}
          className="inline-flex max-w-full items-center gap-1 rounded-full border border-brand-200 bg-surface px-2 py-0.5 text-xs text-accent hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60 dark:border-brand-800"
          title={`Open slide ${source.slideNumber} of ${source.documentName}`}
        >
          <FileText className="size-3 shrink-0" />
          <span className="truncate">
            {source.documentName.replace(/\.(pdf|pptx)$/i, '')} · {source.slideNumber}
          </span>
        </button>
      ))}
    </div>
  );
}
