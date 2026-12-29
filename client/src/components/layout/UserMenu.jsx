import { ChevronsUpDown, LogOut, ShieldOff } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useLogout, useLogoutAll } from '@/hooks/useAuth';
import { errorMessage } from '@/lib/api';

import { cn } from '../ui/cn';

export function UserMenu({ user }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const navigate = useNavigate();
  const logout = useLogout();
  const logoutAll = useLogoutAll();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const signOut = async (everywhere) => {
    try {
      await (everywhere ? logoutAll : logout).mutateAsync();
      toast.success(everywhere ? 'Signed out on every device.' : 'Signed out.');
      navigate('/login', { replace: true });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const initials = user.name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const itemClass =
    'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-subtle disabled:opacity-60';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent">
          {initials}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{user.name}</span>
          <span className="block truncate text-xs text-muted">{user.email}</span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted" aria-hidden />
      </button>

      <div
        role="menu"
        className={cn(
          'absolute bottom-full left-0 right-0 mb-2 rounded-xl border border-line bg-surface p-1.5 shadow-lg shadow-brand-950/10',
          open ? 'block' : 'hidden',
        )}
      >
        <button
          role="menuitem"
          type="button"
          className={itemClass}
          disabled={logout.isPending}
          onClick={() => signOut(false)}
        >
          <LogOut className="size-4 text-muted" /> Sign out
        </button>
        <button
          role="menuitem"
          type="button"
          className={itemClass}
          disabled={logoutAll.isPending}
          onClick={() => signOut(true)}
        >
          <ShieldOff className="size-4 text-muted" /> Sign out of all devices
        </button>
      </div>
    </div>
  );
}
