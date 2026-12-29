import { RegisterForm } from '@/components/auth/RegisterForm';
import { RedirectIfSignedIn } from '@/components/auth/RedirectIfSignedIn';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export default function RegisterPage() {
  useDocumentTitle('Create account');
  return (
    <RedirectIfSignedIn>
      <RegisterForm />
    </RedirectIfSignedIn>
  );
}
