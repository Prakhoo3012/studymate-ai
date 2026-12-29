import { Image as ImageIcon, NotebookPen, ScanText, Sigma } from 'lucide-react';

import { Markdown } from '../ui/Markdown';

/** The slide's extracted content: what the app (and the AI teacher) read from it. */
export function SlideContent({ slide, showTitle = true }) {
  const empty = !slide.text.trim() && !slide.ocrText.trim() && slide.images.length === 0;
  return (
    <div className="space-y-4 text-sm">
      {showTitle && slide.title && <h3 className="font-display text-lg font-semibold">{slide.title}</h3>}
      {slide.bullets.length > 0 ? (
        <ul className="space-y-1.5">
          {slide.bullets.map((bullet, index) => (
            <li key={index} className="flex gap-2" style={{ paddingLeft: `${bullet.level * 1.25}rem` }}>
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-400" aria-hidden />
              <span className="leading-relaxed">{bullet.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        !empty && slide.text && !slide.title && <p className="whitespace-pre-line leading-relaxed">{slide.text}</p>
      )}

      {slide.formulas.length > 0 && (
        <div className="rounded-lg bg-subtle p-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted">
            <Sigma className="size-3.5" /> Equations
          </p>
          <ul className="space-y-1 font-mono text-[0.85rem]">
            {slide.formulas.map((formula, index) => (
              <li key={index}>{formula}</li>
            ))}
          </ul>
        </div>
      )}

      {slide.tables.map((table, index) => (
        <Markdown key={index}>{table}</Markdown>
      ))}

      {slide.images.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {slide.images.map((image, index) => (
            // Served by our API behind the session cookie; plain <img> is intended.
            <img
              key={image.url}
              src={image.url}
              alt={`Image ${index + 1} on slide ${slide.slideNumber}`}
              loading="lazy"
              className="w-full rounded-lg border border-line bg-white object-contain"
            />
          ))}
        </div>
      )}
      {slide.hasImages && slide.images.length === 0 && !slide.visualDescription && (
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <ImageIcon className="size-3.5" /> This slide has images in a format browsers can’t display.
        </p>
      )}

      {slide.ocrText.trim() && (
        <div className="rounded-lg border border-line p-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted">
            <ScanText className="size-3.5" /> Text read from images / scan
          </p>
          <p className="whitespace-pre-line leading-relaxed">{slide.ocrText}</p>
        </div>
      )}
      {slide.visualDescription.trim() && (
        <div className="rounded-lg border border-line p-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted">
            <ImageIcon className="size-3.5" /> What the figure shows
          </p>
          <p className="leading-relaxed">{slide.visualDescription}</p>
        </div>
      )}
      {slide.notes.trim() && (
        <div className="rounded-lg bg-accent-soft/60 p-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-accent">
            <NotebookPen className="size-3.5" /> Speaker notes
          </p>
          <p className="whitespace-pre-line leading-relaxed">{slide.notes}</p>
        </div>
      )}
      {empty && <p className="text-muted">No text was found on this slide.</p>}
    </div>
  );
}
