import { useEffect, useRef, useState } from 'react';

import { Spinner } from '../ui/Spinner';

// One loaded PDF per document id, shared while the page is open.
const cache = new Map();

async function loadPdf(documentId) {
  let pending = cache.get(documentId);
  if (!pending) {
    pending = (async () => {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      const response = await fetch(`/api/documents/${documentId}/file`, { credentials: 'same-origin' });
      if (!response.ok) throw new Error('The PDF could not be loaded.');
      const data = new Uint8Array(await response.arrayBuffer());
      return pdfjs.getDocument({ data, isEvalSupported: false, enableXfa: false }).promise;
    })();
    pending.catch(() => cache.delete(documentId));
    cache.set(documentId, pending);
  }
  return pending;
}

/** Renders one page of the professor's PDF exactly as it looks. */
export function PdfPage({ documentId, pageNumber, label }) {
  const canvasRef = useRef(null);
  const boxRef = useRef(null);
  const [state, setState] = useState('loading');
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!width) return;
    let cancelled = false;
    let task = null;
    setState((current) => (current === 'ready' ? current : 'loading'));
    (async () => {
      try {
        const pdf = await loadPdf(documentId);
        const page = await pdf.getPage(Math.min(pageNumber, pdf.numPages));
        if (cancelled || !canvasRef.current) return;
        const base = page.getViewport({ scale: 1 });
        const ratio = window.devicePixelRatio || 1;
        const viewport = page.getViewport({ scale: (width / base.width) * ratio });
        const canvas = canvasRef.current;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${Math.floor(viewport.height / ratio)}px`;
        task = page.render({ canvas, viewport });
        await task.promise;
        if (!cancelled) setState('ready');
      } catch (error) {
        if (error.name === 'RenderingCancelledException' || cancelled) return;
        setState('error');
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [documentId, pageNumber, width]);

  return (
    <div ref={boxRef} className="relative w-full overflow-hidden rounded-xl border border-line bg-white shadow-sm">
      <canvas ref={canvasRef} role="img" aria-label={label} className={state === 'error' ? 'hidden' : 'block'} />
      {state === 'loading' && (
        <div className="absolute inset-0 grid min-h-48 place-items-center bg-surface/60">
          <Spinner />
        </div>
      )}
      {state === 'error' && (
        <p className="p-6 text-center text-sm text-muted">
          This page could not be displayed. The extracted text is shown below.
        </p>
      )}
    </div>
  );
}
