import { ChevronLeft, ChevronRight, Download, FileText, Presentation } from 'lucide-react';
import { useEffect } from 'react';
import { useSlides } from '@/hooks/useLearning';
import { errorMessage } from '@/lib/api';

import { Button } from '../ui/Button';
import { ErrorState, Skeleton } from '../ui/States';
import { PdfPage } from './PdfPage';
import { SlideContent } from './SlideContent';

const selectClass =
  'h-9 min-w-0 rounded-lg border border-line bg-surface px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60';

export function SlideViewer({ documents, documentId, slideNumber, onNavigate, onSlide }) {
  const query = useSlides(documentId);
  const slides = query.data?.slides ?? [];
  const slide = slides.find((s) => s.slideNumber === slideNumber) ?? null;
  const document = documents.find((d) => d.id === documentId);
  const total = slides.length;

  useEffect(() => onSlide(slide), [slide, onSlide]);

  // Arrow keys move between slides (when not typing).
  useEffect(() => {
    const onKey = (event) => {
      const target = event.target;
      if (target.closest('input, textarea, select, [contenteditable]')) return;
      if (event.key === 'ArrowRight' && slideNumber < total) onNavigate(documentId, slideNumber + 1);
      if (event.key === 'ArrowLeft' && slideNumber > 1) onNavigate(documentId, slideNumber - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [documentId, slideNumber, total, onNavigate]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <label className="sr-only" htmlFor="viewer-document">
          Document
        </label>
        <select
          id="viewer-document"
          className={`${selectClass} flex-1`}
          value={documentId}
          onChange={(e) => onNavigate(e.target.value, 1)}
        >
          {documents.map((doc) => (
            <option key={doc.id} value={doc.id}>
              {doc.originalName}
            </option>
          ))}
        </select>
        {document && (
          <a
            href={`/api/documents/${document.id}/file?download=1`}
            className="grid size-9 place-items-center rounded-lg text-muted hover:bg-subtle hover:text-ink"
            title="Download original"
            aria-label={`Download ${document.originalName}`}
          >
            <Download className="size-4" />
          </a>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
        <Button
          variant="ghost"
          size="sm"
          disabled={slideNumber <= 1}
          onClick={() => onNavigate(documentId, slideNumber - 1)}
          icon={<ChevronLeft className="size-4" />}
        >
          Prev
        </Button>
        {total > 0 ? (
          <select
            aria-label="Go to slide"
            className={`${selectClass} max-w-[60%] text-xs`}
            value={slideNumber}
            onChange={(e) => onNavigate(documentId, Number(e.target.value))}
          >
            {slides.map((s) => (
              <option key={s.id} value={s.slideNumber}>
                {s.slideNumber} / {total}
                {s.title ? ` · ${s.title.slice(0, 50)}` : ''}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-xs text-muted">—</span>
        )}
        <Button
          variant="ghost"
          size="sm"
          disabled={slideNumber >= total}
          onClick={() => onNavigate(documentId, slideNumber + 1)}
        >
          Next <ChevronRight className="size-4" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {query.isPending ? (
          <Skeleton className="aspect-[4/3] w-full" />
        ) : query.isError ? (
          <ErrorState
            message={errorMessage(query.error)}
            onRetry={() => query.refetch()}
            retrying={query.isRefetching}
          />
        ) : !slide ? (
          <p className="text-sm text-muted">This slide does not exist.</p>
        ) : document?.kind === 'pdf' ? (
          <div className="space-y-4">
            <PdfPage
              documentId={documentId}
              pageNumber={slide.slideNumber}
              label={`Page ${slide.slideNumber} of ${document.originalName}`}
            />
            <details className="group rounded-xl border border-line bg-surface p-4">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium">
                <FileText className="size-4 text-accent" /> What StudyMate read from this page
              </summary>
              <div className="mt-3">
                <SlideContent slide={slide} />
              </div>
            </details>
          </div>
        ) : (
          <article className="rounded-xl border border-line bg-surface p-5 shadow-sm">
            <p className="mb-3 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted">
              <Presentation className="size-3.5" /> Slide {slide.slideNumber}
            </p>
            <SlideContent slide={slide} />
          </article>
        )}
      </div>
    </div>
  );
}
