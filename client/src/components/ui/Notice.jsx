import { AlertTriangle, Info } from 'lucide-react';

import { cn } from './cn';
import { useFeatures } from '@/hooks/useLearning';

export function Notice({ tone = 'info', title, children, className }) {
  const Icon = tone === 'warning' ? AlertTriangle : Info;
  return (
    <div
      role={tone === 'warning' ? 'alert' : 'note'}
      className={cn(
        'flex gap-3 rounded-xl border px-4 py-3 text-sm',
        tone === 'warning'
          ? 'border-warning/30 bg-warning-soft text-ink'
          : 'border-brand-200 bg-accent-soft text-ink dark:border-brand-800',
        className,
      )}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', tone === 'warning' ? 'text-warning' : 'text-accent')} />
      <div className="min-w-0">
        {title && <p className="font-medium">{title}</p>}
        <div className={cn(title && 'mt-0.5', 'text-muted')}>{children}</div>
      </div>
    </div>
  );
}

/** Shown where a feature needs an AI key the server does not have. */
export function AINotConfiguredNotice({ feature = 'AI teaching' }) {
  const features = useFeatures();
  const keyName = features.data?.aiKeyName ?? 'GEMINI_API_KEY';
  return (
    <Notice tone="warning" title={`${feature} is not set up on this server`}>
      Add <code className="rounded bg-surface px-1">{keyName}</code> to{' '}
      <code className="rounded bg-surface px-1">server/.env</code> and restart the API. Your files and slides still work
      without it.
    </Notice>
  );
}
