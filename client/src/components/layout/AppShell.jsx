import { BookOpen, LayoutDashboard, Menu, X } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { useEffect, useState } from 'react';
import { useSemesters } from '@/hooks/useSemesters';

import { cn } from '../ui/cn';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';

function NavLink({ href, active, children }) {
  return (
    <Link
      to={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60',
        active ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:bg-subtle hover:text-ink',
      )}
    >
      {children}
    </Link>
  );
}

function Sidebar({ user, pathname }) {
  const semesters = useSemesters();

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-4">
        <Logo href="/dashboard" />
        <ThemeToggle />
      </div>

      <nav aria-label="Main" className="flex-1 space-y-6 overflow-y-auto px-3 py-2">
        <NavLink href="/dashboard" active={pathname === '/dashboard'}>
          <LayoutDashboard className="size-4" /> Dashboard
        </NavLink>

        <div>
          <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-muted/80">Semesters</p>
          {semesters.isPending ? (
            <div className="space-y-1.5 px-3">
              <div className="h-4 w-3/4 animate-pulse rounded bg-subtle" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-subtle" />
            </div>
          ) : semesters.data && semesters.data.length > 0 ? (
            <ul className="space-y-0.5">
              {semesters.data.map((semester) => (
                <li key={semester.id}>
                  <NavLink href={`/semesters/${semester.id}`} active={pathname === `/semesters/${semester.id}`}>
                    <BookOpen className="size-4 shrink-0" />
                    <span className="flex-1 truncate">{semester.name}</span>
                    <span className="text-xs tabular-nums text-muted">{semester.subjectCount ?? 0}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 text-xs text-muted">No active semesters yet.</p>
          )}
        </div>
      </nav>

      <div className="border-t border-line p-3">
        <UserMenu user={user} />
      </div>
    </div>
  );
}

export function AppShell({ user, children }) {
  const pathname = useLocation().pathname;
  const [mobileOpen, setMobileOpen] = useState(false);

  // Close the mobile drawer after navigating.
  useEffect(() => setMobileOpen(false), [pathname]);

  // The learning workspace uses the whole screen and brings its own header.
  if (/^\/subjects\/[^/]+\/learn$/.test(pathname)) {
    return <div className="flex h-dvh flex-col overflow-hidden bg-canvas">{children}</div>;
  }

  return (
    <div className="min-h-dvh lg:pl-72">
      <aside className="fixed inset-y-0 left-0 hidden w-72 border-r border-line bg-surface lg:block">
        <Sidebar user={user} pathname={pathname} />
      </aside>

      {/* Mobile header + drawer */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface/90 px-4 backdrop-blur lg:hidden">
        <Logo href="/dashboard" />
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="grid size-9 place-items-center rounded-lg text-muted hover:bg-subtle"
          aria-label="Open navigation"
        >
          <Menu className="size-5" />
        </button>
      </header>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-brand-950/30"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-line bg-surface shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-14 grid size-8 place-items-center rounded-lg text-muted hover:bg-subtle"
              aria-label="Close navigation"
            >
              <X className="size-4" />
            </button>
            <Sidebar user={user} pathname={pathname} />
          </aside>
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">{children}</main>
    </div>
  );
}
