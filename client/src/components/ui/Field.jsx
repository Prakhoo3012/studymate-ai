import { useId } from 'react';
import { cn } from './cn';

const control =
  'w-full rounded-lg border bg-surface px-3 text-sm text-ink placeholder:text-muted/70 transition-colors ' +
  'focus:outline-none focus:ring-2 focus:ring-brand-400/40 focus:border-brand-400 ' +
  'disabled:cursor-not-allowed disabled:opacity-60';

function FieldShell({ label, error, hint, optional, children }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="flex items-baseline justify-between text-sm font-medium text-ink">
        {label}
        {optional && <span className="text-xs font-normal text-muted">Optional</span>}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {error ? (
        <p id={errorId} className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function InputField({ label, error, hint, optional, className, ...props }) {
  return (
    <FieldShell label={label} error={error} hint={hint} optional={optional}>
      {({ id, describedBy, invalid }) => (
        <input
          id={id}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={cn(control, 'h-10', invalid ? 'border-danger' : 'border-line', className)}
          {...props}
        />
      )}
    </FieldShell>
  );
}

export function TextareaField({ label, error, hint, optional, className, rows = 3, ...props }) {
  return (
    <FieldShell label={label} error={error} hint={hint} optional={optional}>
      {({ id, describedBy, invalid }) => (
        <textarea
          id={id}
          rows={rows}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={cn(control, 'resize-y py-2', invalid ? 'border-danger' : 'border-line', className)}
          {...props}
        />
      )}
    </FieldShell>
  );
}

export function SelectField({ label, error, hint, className, children, ...props }) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {({ id, describedBy, invalid }) => (
        <select
          id={id}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={cn(control, 'h-10', invalid ? 'border-danger' : 'border-line', className)}
          {...props}
        >
          {children}
        </select>
      )}
    </FieldShell>
  );
}
