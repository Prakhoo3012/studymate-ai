import { GraduationCap } from 'lucide-react';
import { Link } from 'react-router';
import { cn } from '../ui/cn';

export function Logo({ href = '/', className }) {
  return (
    <Link
      to={href}
      className={cn(
        'inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60',
        className,
      )}
    >
      <span className="grid size-9 place-items-center rounded-xl bg-linear-to-br from-brand-400 to-brand-600 text-white shadow-sm shadow-brand-500/30">
        <GraduationCap className="size-5" aria-hidden />
      </span>
      <span className="font-display text-[17px] font-semibold tracking-tight text-ink">
        StudyMate <span className="text-accent">AI</span>
      </span>
    </Link>
  );
}
