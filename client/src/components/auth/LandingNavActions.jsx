import { ArrowRight } from 'lucide-react';
import { useMe } from '@/hooks/useAuth';
import { ButtonLink } from '../ui/Button';

export function LandingNavActions() {
  const { data: user, isPending } = useMe();
  if (isPending) return <div className="h-10 w-40" aria-hidden />;
  if (user) {
    return (
      <ButtonLink href="/dashboard" icon={<ArrowRight className="size-4" />} className="flex-row-reverse">
        Go to dashboard
      </ButtonLink>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <ButtonLink href="/login" variant="ghost">
        Sign in
      </ButtonLink>
      <ButtonLink href="/register">Get started</ButtonLink>
    </div>
  );
}
