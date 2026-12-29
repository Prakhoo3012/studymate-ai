import { Archive, CalendarDays, ChevronRight, Layers } from 'lucide-react';
import { Link } from 'react-router';
import { formatDateRange, pluralize } from '@/lib/format';

import { Badge } from '../ui/Badge';

export function SemesterCard({ semester }) {
  const range = formatDateRange(semester.startDate, semester.endDate);
  return (
    <Link
      to={`/semesters/${semester.id}`}
      className="group flex flex-col rounded-2xl border border-line bg-surface p-5 transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg hover:shadow-brand-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60 dark:hover:border-brand-700"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold leading-snug">{semester.name}</h3>
        <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
      </div>
      {semester.description && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{semester.description}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-5 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Layers className="size-3.5" /> {pluralize(semester.subjectCount ?? 0, 'subject')}
        </span>
        {range && (
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-3.5" /> {range}
          </span>
        )}
        {semester.isArchived && (
          <Badge>
            <Archive className="size-3" /> Archived
          </Badge>
        )}
      </div>
    </Link>
  );
}
