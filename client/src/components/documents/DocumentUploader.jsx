import { CheckCircle2, CloudUpload, FileWarning, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { uploadDocument, useInvalidateDocuments } from '@/hooks/useDocuments';
import { errorMessage } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { cn } from '../ui/cn';

const ACCEPT = '.pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation';
const MAX_PARALLEL = 2;

/** Client-side pre-check; the server re-validates the actual file contents. */
function precheck(file, maxBytes) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.ppt')) return 'Old .ppt files are not supported. Save it as .pptx or PDF in PowerPoint first.';
  if (!name.endsWith('.pdf') && !name.endsWith('.pptx'))
    return 'Only PDF and PowerPoint (.pptx) files can be uploaded.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > maxBytes) return `This file is ${formatBytes(file.size)}. The limit is ${formatBytes(maxBytes)}.`;
  return null;
}

export function DocumentUploader({ subjectId, maxUploadBytes }) {
  const [items, setItems] = useState([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);
  const invalidate = useInvalidateDocuments(subjectId);

  const update = useCallback(
    (id, patch) => setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item))),
    [],
  );

  const addFiles = (files) => {
    const next = Array.from(files).map((file) => {
      const problem = precheck(file, maxUploadBytes);
      return {
        id: crypto.randomUUID(),
        file,
        status: problem ? 'error' : 'queued',
        progress: 0,
        error: problem ?? undefined,
      };
    });
    setItems((current) => [...current, ...next]);
  };

  // Start queued uploads, a couple at a time.
  useEffect(() => {
    const active = items.filter((item) => item.status === 'uploading').length;
    const ready = items.filter((item) => item.status === 'queued').slice(0, Math.max(0, MAX_PARALLEL - active));
    for (const item of ready) {
      const controller = new AbortController();
      update(item.id, { status: 'uploading', controller });
      uploadDocument(subjectId, item.file, {
        signal: controller.signal,
        onProgress: (fraction) => update(item.id, { progress: fraction }),
      })
        .then(() => {
          update(item.id, { status: 'done', progress: 1, controller: undefined });
          void invalidate();
          // Let the success tick show briefly, then tidy the list.
          setTimeout(() => setItems((current) => current.filter((entry) => entry.id !== item.id)), 2500);
        })
        .catch((error) => {
          if (error.name === 'AbortError') {
            setItems((current) => current.filter((entry) => entry.id !== item.id));
            return;
          }
          update(item.id, { status: 'error', error: errorMessage(error), controller: undefined });
        });
    }
  }, [items, subjectId, update, invalidate]);

  // Cancel in-flight uploads if the student leaves the page.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => () => itemsRef.current.forEach((item) => item.controller?.abort()), []);

  // Warn before closing the tab mid-upload.
  const busy = items.some((item) => item.status === 'uploading' || item.status === 'queued');
  useEffect(() => {
    if (!busy) return;
    const warn = (event) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  const remove = (item) => {
    if (item.controller) item.controller.abort();
    else setItems((current) => current.filter((entry) => entry.id !== item.id));
    if (item.status === 'uploading') toast.message(`Cancelled “${item.file.name}”.`);
  };

  const onDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length) addFiles(event.dataTransfer.files);
  };

  return (
    <div>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        }}
        onDrop={onDrop}
        className={cn(
          'relative flex flex-col items-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors',
          dragging
            ? 'border-brand-400 bg-accent-soft'
            : 'border-line bg-surface hover:border-brand-300 dark:hover:border-brand-700',
        )}
      >
        <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
          <CloudUpload className="size-6" />
        </div>
        <p className="font-medium">
          Drag and drop your slides here, or{' '}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="rounded font-semibold text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60"
          >
            browse files
          </button>
        </p>
        <p className="mt-1 text-sm text-muted">PDF or PowerPoint (.pptx), up to {formatBytes(maxUploadBytes)} each</p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose files to upload"
          onChange={(event) => {
            if (event.target.files?.length) addFiles(event.target.files);
            event.target.value = '';
          }}
        />
      </div>

      {items.length > 0 && (
        <ul className="mt-3 space-y-2" aria-live="polite">
          {items.map((item) => (
            <li key={item.id} className="rounded-xl border border-line bg-surface px-4 py-3">
              <div className="flex items-center gap-3">
                {item.status === 'done' ? (
                  <CheckCircle2 className="size-4 shrink-0 text-success" aria-label="Uploaded" />
                ) : item.status === 'error' ? (
                  <FileWarning className="size-4 shrink-0 text-danger" aria-label="Failed" />
                ) : (
                  <CloudUpload className="size-4 shrink-0 text-accent" aria-hidden />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-sm font-medium">{item.file.name}</p>
                    <span className="shrink-0 text-xs tabular-nums text-muted">
                      {item.status === 'uploading'
                        ? `${Math.round(item.progress * 100)}%`
                        : item.status === 'queued'
                          ? 'Waiting…'
                          : item.status === 'done'
                            ? 'Uploaded'
                            : formatBytes(item.file.size)}
                    </span>
                  </div>
                  {item.status === 'error' ? (
                    <p className="mt-0.5 text-xs text-danger">{item.error}</p>
                  ) : (
                    <div
                      className="mt-2 h-1.5 overflow-hidden rounded-full bg-subtle"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(item.progress * 100)}
                      aria-label={`Uploading ${item.file.name}`}
                    >
                      <div
                        className={cn(
                          'h-full rounded-full transition-[width] duration-200',
                          item.status === 'done' ? 'bg-success' : 'bg-brand-500',
                        )}
                        style={{ width: `${Math.max(item.progress * 100, item.status === 'uploading' ? 3 : 0)}%` }}
                      />
                    </div>
                  )}
                </div>
                {item.status !== 'done' && (
                  <button
                    type="button"
                    onClick={() => remove(item)}
                    className="grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-subtle hover:text-ink"
                    aria-label={item.status === 'error' ? `Dismiss ${item.file.name}` : `Cancel ${item.file.name}`}
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
