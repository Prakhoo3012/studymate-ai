import { CheckCircle2 } from 'lucide-react';
import { Outlet } from 'react-router';

import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';

const points = [
  'Explanations for every slide, formula and diagram',
  'Answers that cite the slide they came from',
  'Practice questions and numericals from your syllabus',
];

export default function AuthLayout() {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden overflow-hidden bg-linear-to-br from-brand-500 via-brand-600 to-brand-800 p-12 text-white lg:flex lg:flex-col">
        <div aria-hidden className="absolute -right-24 -top-24 size-96 rounded-full bg-white/10 blur-3xl" />
        <div aria-hidden className="absolute -bottom-32 -left-16 size-96 rounded-full bg-brand-300/20 blur-3xl" />
        <div className="relative">
          <span className="inline-flex rounded-xl bg-white/95 px-3 py-2">
            <Logo />
          </span>
        </div>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-3xl font-bold leading-tight">Study the way your professor teaches, at your own pace.</h2>
          <ul className="mt-8 space-y-3">
            {points.map((point) => (
              <li key={point} className="flex items-start gap-3 text-brand-50">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-brand-200" />
                {point}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <div className="flex flex-col">
        <div className="flex h-20 items-center justify-between px-6 lg:justify-end">
          <Logo className="lg:hidden" />
          <ThemeToggle />
        </div>
        <main className="flex flex-1 items-center justify-center px-6 pb-16">
          <div className="w-full max-w-sm">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
