import { cn } from './cn';

export function Card({ className, ...props }) {
  return <div className={cn('rounded-2xl border border-line bg-surface', className)} {...props} />;
}
