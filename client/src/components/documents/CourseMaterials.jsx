import { FileStack } from 'lucide-react';
import { useDocuments } from '@/hooks/useDocuments';
import { errorMessage } from '@/lib/api';
import { formatBytes, pluralize } from '@/lib/format';
import { ErrorState, Skeleton } from '../ui/States';
import { DocumentList } from './DocumentList';
import { DocumentUploader } from './DocumentUploader';

export function CourseMaterials({ subjectId }) {
  const query = useDocuments(subjectId);

  if (query.isPending) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-40" />
        <Skeleton className="h-16" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} retrying={query.isRefetching} />
    );
  }

  const { documents, usage, limits } = query.data;
  const usedFraction = Math.min(usage.usedBytes / usage.quotaBytes, 1);

  return (
    <div className="space-y-6">
      <DocumentUploader subjectId={subjectId} maxUploadBytes={limits.maxUploadBytes} />

      {documents.length === 0 ? (
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface/60 px-5 py-4 text-sm text-muted">
          <FileStack className="size-5 shrink-0 text-accent" />
          No files yet. Upload your professor&apos;s slides and notes for this subject to get started.
        </div>
      ) : (
        <div>
          <p className="mb-2 text-sm text-muted">{pluralize(documents.length, 'file')}</p>
          <DocumentList subjectId={subjectId} documents={documents} />
        </div>
      )}

      <div className="max-w-sm">
        <div className="mb-1.5 flex justify-between text-xs text-muted">
          <span>Storage used (all subjects)</span>
          <span className="tabular-nums">
            {formatBytes(usage.usedBytes)} of {formatBytes(usage.quotaBytes)}
          </span>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-subtle"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={usage.quotaBytes}
          aria-valuenow={usage.usedBytes}
          aria-label="Storage used"
        >
          <div
            className={usedFraction > 0.9 ? 'h-full rounded-full bg-danger' : 'h-full rounded-full bg-brand-400'}
            style={{ width: `${Math.max(usedFraction * 100, usage.usedBytes > 0 ? 1 : 0)}%` }}
          />
        </div>
      </div>
    </div>
  );
}
