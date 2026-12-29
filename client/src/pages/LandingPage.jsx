import {
  ArrowRight,
  BookOpenCheck,
  Calculator,
  FileStack,
  Layers3,
  MessageCircleQuestion,
  Presentation,
  Quote,
  Sparkles,
} from 'lucide-react';
import { LandingNavActions } from '@/components/auth/LandingNavActions';
import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { ButtonLink } from '@/components/ui/Button';

const features = [
  {
    icon: Presentation,
    title: 'Slide-by-slide teaching',
    body: 'Open any slide and get its bullets, formulas and diagrams explained in plain language, with examples, citing the slide it came from.',
  },
  {
    icon: Layers3,
    title: 'Topic-wise lessons',
    body: 'Related slides across every deck are grouped into topics, ordered by prerequisites and taught as one connected lesson.',
  },
  {
    icon: MessageCircleQuestion,
    title: 'A doubt solver that read your notes',
    body: 'Ask follow-up questions and get answers grounded in your own course material, with the exact slides referenced.',
  },
  {
    icon: Calculator,
    title: 'Numericals, worked out',
    body: 'Practice problems generated from your syllabus, solved step by step, with answers checked rather than guessed.',
  },
];

const steps = [
  { icon: FileStack, title: 'Upload', body: "Add your professor's PPTX and PDF files to a subject." },
  {
    icon: Sparkles,
    title: 'StudyMate reads them',
    body: 'Slides are extracted, topics identified and a course outline built.',
  },
  {
    icon: BookOpenCheck,
    title: 'Learn and practise',
    body: 'Study at beginner, intermediate or advanced depth, then test yourself.',
  },
];

export default function LandingPage() {
  return (
    <div className="relative overflow-hidden">
      {/* Soft light-blue wash behind the hero */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[640px] bg-[radial-gradient(60%_60%_at_50%_0%,var(--color-brand-100),transparent_70%)] dark:bg-[radial-gradient(60%_60%_at_50%_0%,rgba(55,144,240,0.18),transparent_70%)]"
      />

      <header className="mx-auto flex h-20 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LandingNavActions />
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-4xl px-4 pb-20 pt-16 text-center sm:px-6 sm:pt-24">
          <p className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-brand-200 bg-surface/80 px-3 py-1 text-xs font-medium text-accent dark:border-brand-800">
            <Sparkles className="size-3.5" /> An AI teacher built around your course
          </p>
          <h1 className="text-4xl font-bold leading-[1.1] sm:text-6xl">
            Your professor&apos;s slides,
            <br />
            <span className="bg-linear-to-r from-brand-500 to-brand-700 bg-clip-text text-transparent dark:from-brand-300 dark:to-brand-500">
              finally explained.
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-muted">
            Upload the PPTs and PDFs from class. StudyMate AI teaches them slide by slide or topic by topic, solves
            numericals with you and quizzes you until it sticks.
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <ButtonLink
              href="/register"
              size="lg"
              className="flex-row-reverse"
              icon={<ArrowRight className="size-4" />}
            >
              Create a free account
            </ButtonLink>
            <ButtonLink href="/login" size="lg" variant="secondary">
              I already have an account
            </ButtonLink>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-6" aria-labelledby="features">
          <h2 id="features" className="sr-only">
            Features
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {features.map(({ icon: Icon, title, body }) => (
              <div key={title} className="rounded-2xl border border-line bg-surface p-6">
                <div className="mb-4 grid size-11 place-items-center rounded-xl bg-accent-soft text-accent">
                  <Icon className="size-5" />
                </div>
                <h3 className="text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-y border-line bg-surface" aria-labelledby="how">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <h2 id="how" className="text-center text-3xl font-bold">
              How it works
            </h2>
            <ol className="mt-12 grid gap-8 sm:grid-cols-3">
              {steps.map(({ icon: Icon, title, body }, index) => (
                <li key={title} className="text-center">
                  <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-linear-to-br from-brand-400 to-brand-600 text-white shadow-md shadow-brand-500/25">
                    <Icon className="size-6" />
                  </div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-accent">Step {index + 1}</p>
                  <h3 className="mt-1 text-lg font-semibold">{title}</h3>
                  <p className="mx-auto mt-2 max-w-xs text-sm text-muted">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
          <Quote className="mx-auto size-8 text-brand-300" aria-hidden />
          <p className="mt-4 text-xl font-medium leading-relaxed">
            Everything StudyMate teaches is anchored to your own course material. Professor content and AI-added
            explanations are always labelled, so you know exactly what came from class.
          </p>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-muted sm:flex-row sm:px-6">
          <Logo />
          <p>Built for students who want to understand, not just memorise.</p>
        </div>
      </footer>
    </div>
  );
}
