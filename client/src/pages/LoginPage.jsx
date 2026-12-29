import { LoginForm } from '@/components/auth/LoginForm';
import { RedirectIfSignedIn } from '@/components/auth/RedirectIfSignedIn';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export default function LoginPage() {
  useDocumentTitle('Sign in');
  return (
    <RedirectIfSignedIn>
      <LoginForm />
    </RedirectIfSignedIn>
  );
}
