import { Compass } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export default function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <div className="mb-5 grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
        <Compass className="size-6" />
      </div>
      <p className="text-sm font-semibold text-accent">404</p>
      <h1 className="mt-1 text-3xl font-bold">This page wandered off</h1>
      <p className="mt-2 max-w-sm text-muted">The page you are looking for does not exist or has been moved.</p>
      <ButtonLink href="/" className="mt-8">
        Back to StudyMate
      </ButtonLink>
    </main>
  );
}
