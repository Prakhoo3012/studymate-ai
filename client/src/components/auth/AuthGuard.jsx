import { useLocation, useNavigate } from 'react-router';
import { useEffect } from 'react';
import { useMe } from '@/hooks/useAuth';
import { errorMessage } from '@/lib/api';
import { AppShell } from '../layout/AppShell';
import { ErrorState } from '../ui/States';
import { PageLoader } from '../ui/Spinner';

/**
 * Protects every page in the (app) group. The API enforces auth on every
 * request; this guard only decides what to render.
 */
export function AuthGuard({ children }) {
  const { data: user, isPending, isError, error, refetch, isRefetching } = useMe();
  const navigate = useNavigate();
  const location = useLocation();
  // Come back to the exact page (including ?doc=…&slide=…) after signing in.
  const returnTo = location.pathname + location.search;

  useEffect(() => {
    if (!isPending && user === null) {
      navigate(`/login?next=${encodeURIComponent(returnTo)}`, { replace: true });
    }
  }, [isPending, user, returnTo, navigate]);

  if (isError) {
    return (
      <div className="mx-auto max-w-md px-4 py-24">
        <ErrorState
          title="Can't reach StudyMate"
          message={errorMessage(error)}
          onRetry={() => refetch()}
          retrying={isRefetching}
        />
      </div>
    );
  }
  if (isPending || !user) return <PageLoader label="Checking your session" />;

  return <AppShell user={user}>{children}</AppShell>;
}
