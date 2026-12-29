import {
  AlertTriangle,
  BookOpenText,
  Download,
  ExternalLink,
  FileText,
  Presentation,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { useDeleteDocument, useReprocessDocument } from '@/hooks/useDocuments';
import { errorMessage } from '@/lib/api';
import { formatBytes, timeAgo } from '@/lib/format';

import { Badge } from '../ui/Badge';
import { ConfirmDialog } from '../ui/ConfirmDialog';

const STATUS = {
  UPLOADED: { label: 'Uploaded', tone: 'neutral' },
  QUEUED: { label: 'Queued', tone: 'neutral' },
  PROCESSING: { label: 'Processing', tone: 'brand' },
  COMPLETED: { label: 'Ready', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
};

const STAGE = {
  queued: 'Waiting in queue…',
  extracting: 'Reading slides and text…',
  analyzing_visuals: 'Reading diagrams and scanned pages…',
  indexing: 'Preparing search…',
  done: 'Done',
};

function ProcessingDetails({ document }) {
  if (document.status === 'QUEUED' || document.status === 'PROCESSING' || document.status === 'UPLOADED') {
    return (
      <div className="mt-2 max-w-sm" aria-live="polite">
        <div className="mb-1 flex justify-between text-xs text-muted">
          <span>{STAGE[document.stage]}</span>
          <span className="tabular-nums">{document.progress}%</span>
        </div>
        <div
          className="h-1 overflow-hidden rounded-full bg-subtle"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={document.progress}
          aria-label={`Processing ${document.originalName}`}
        >
          <div
            className="h-full rounded-full bg-brand-400 transition-all duration-500"
            style={{ width: `${Math.max(document.progress, 4)}%` }}
          />
        </div>
      </div>
    );
  }
  if (document.status === 'FAILED') {
    return <p className="mt-1.5 text-xs text-danger">{document.processingError ?? 'Processing failed.'}</p>;
  }
  if (document.warnings.length > 0) {
    return (
      <details className="mt-1.5 text-xs text-warning">
        <summary className="inline-flex cursor-pointer items-center gap-1 list-none">
          <AlertTriangle className="size-3.5" />{' '}
          {document.warnings.length === 1 ? '1 note' : `${document.warnings.length} notes`} about this file
        </summary>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted">
          {document.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      </details>
    );
  }
  return null;
}

const actionClass =
  'grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-subtle hover:text-ink ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60';

export function DocumentList({ subjectId, documents }) {
  const [deleting, setDeleting] = useState(null);
  const remove = useDeleteDocument(subjectId);
  const reprocess = useReprocessDocument(subjectId);

  const retry = async (document) => {
    try {
      await reprocess.mutateAsync(document.id);
      toast.success(`Processing “${document.originalName}” again.`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting.id);
      toast.success(`“${deleting.originalName}” deleted.`);
      setDeleting(null);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {documents.map((document) => {
          const status = STATUS[document.status];
          const isPdf = document.kind === 'pdf';
          const fileUrl = `/api/documents/${document.id}/file`;
          return (
            <li key={document.id} className="flex items-center gap-4 px-4 py-3.5 sm:px-5">
              <span
                className={
                  isPdf
                    ? 'grid size-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300'
                    : 'grid size-10 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-300'
                }
                aria-hidden
              >
                {isPdf ? <FileText className="size-5" /> : <Presentation className="size-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <a
                  href={fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block truncate text-sm font-medium hover:text-accent focus-visible:outline-none focus-visible:underline"
                  title={document.originalName}
                >
                  {document.originalName}
                </a>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                  <span>{isPdf ? 'PDF' : 'PowerPoint'}</span>
                  <span aria-hidden>·</span>
                  <span>{formatBytes(document.sizeBytes)}</span>
                  <span aria-hidden>·</span>
                  <span>Added {timeAgo(document.createdAt)}</span>
                  {document.pageCount !== null && document.status === 'COMPLETED' && (
                    <>
                      <span aria-hidden>·</span>
                      <span>
                        {document.pageCount} {isPdf ? 'pages' : 'slides'}
                      </span>
                    </>
                  )}
                </p>
                <ProcessingDetails document={document} />
              </div>
              <Badge tone={status.tone} className="hidden sm:inline-flex">
                {status.label}
              </Badge>
              <div className="flex shrink-0 items-center gap-0.5">
                {document.status === 'COMPLETED' && (
                  <Link
                    to={`/subjects/${subjectId}/learn?doc=${document.id}&slide=1`}
                    className="mr-1 inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent-soft px-2.5 text-xs font-medium text-accent hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60 dark:hover:bg-brand-900"
                  >
                    <BookOpenText className="size-3.5" /> Study
                  </Link>
                )}
                {(document.status === 'FAILED' ||
                  (document.status === 'COMPLETED' && document.warnings.length > 0)) && (
                  <button
                    type="button"
                    onClick={() => retry(document)}
                    disabled={reprocess.isPending}
                    className={actionClass}
                    aria-label={`Process ${document.originalName} again`}
                    title="Process again"
                  >
                    <RotateCw className="size-4" />
                  </button>
                )}
                {isPdf && (
                  <a
                    href={fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={actionClass}
                    aria-label={`Open ${document.originalName}`}
                    title="Open"
                  >
                    <ExternalLink className="size-4" />
                  </a>
                )}
                <a
                  href={`${fileUrl}?download=1`}
                  className={actionClass}
                  aria-label={`Download ${document.originalName}`}
                  title="Download"
                >
                  <Download className="size-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setDeleting(document)}
                  className={`${actionClass} hover:bg-danger-soft hover:text-danger`}
                  aria-label={`Delete ${document.originalName}`}
                  title="Delete"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        loading={remove.isPending}
        title={deleting ? `Delete “${deleting.originalName}”?` : 'Delete document?'}
        description="The file, its extracted slides and any lessons made from it are permanently removed. This cannot be undone."
        confirmLabel="Delete file"
      />
    </>
  );
}
