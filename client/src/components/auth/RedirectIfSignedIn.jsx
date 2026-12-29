import { useNavigate, useSearchParams } from 'react-router';
import { useEffect } from 'react';
import { useMe } from '@/hooks/useAuth';
import { safeRedirect } from '@/lib/format';
import { PageLoader } from '../ui/Spinner';

/** Auth pages: send students who are already signed in straight on. */
export function RedirectIfSignedIn({ children }) {
  const { data: user, isPending } = useMe();
  const navigate = useNavigate();
  const next = safeRedirect(useSearchParams()[0].get('next'));

  useEffect(() => {
    if (user) navigate(next, { replace: true });
  }, [user, next, navigate]);

  if (isPending || user) return <PageLoader />;
  return <>{children}</>;
}
