import { FileText, Pencil, Trash2, UserRound } from 'lucide-react';
import { Link } from 'react-router';
import { pluralize } from '@/lib/format';

import { Badge } from '../ui/Badge';

export function SubjectCard({ subject, onEdit, onDelete, showSemester }) {
  return (
    <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-brand-500/5">
      <div className="h-1.5" style={{ backgroundColor: subject.color }} aria-hidden />
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start gap-3">
          <span
            className="grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold"
            style={{ backgroundColor: `${subject.color}1f`, color: subject.color }}
            aria-hidden
          >
            {subject.name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            {/* The stretched link makes the whole card clickable while keeping action buttons separate. */}
            <Link
              to={`/subjects/${subject.id}`}
              className="block font-semibold leading-snug after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-brand-400/60"
            >
              {subject.name}
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {subject.code && <Badge tone="brand">{subject.code}</Badge>}
              {showSemester && subject.semesterName && (
                <span className="truncate text-xs text-muted">{subject.semesterName}</span>
              )}
            </div>
          </div>
        </div>
        {subject.description && <p className="mt-3 line-clamp-2 text-sm text-muted">{subject.description}</p>}
        <div className="mt-auto flex items-center justify-between pt-4">
          <span className="flex min-w-0 items-center gap-3 text-xs text-muted">
            {subject.documentCount !== undefined && (
              <span className="inline-flex shrink-0 items-center gap-1.5">
                <FileText className="size-3.5" /> {pluralize(subject.documentCount, 'file')}
              </span>
            )}
            {subject.professor && (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <UserRound className="size-3.5 shrink-0" />
                <span className="truncate">{subject.professor}</span>
              </span>
            )}
          </span>
          {(onEdit || onDelete) && (
            <div className="relative z-10 flex gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
              {onEdit && (
                <button
                  type="button"
                  onClick={onEdit}
                  aria-label={`Edit ${subject.name}`}
                  className="grid size-8 place-items-center rounded-lg text-muted hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60"
                >
                  <Pencil className="size-3.5" />
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  aria-label={`Delete ${subject.name}`}
                  className="grid size-8 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
