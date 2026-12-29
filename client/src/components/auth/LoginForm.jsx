import { Link, useNavigate, useSearchParams } from 'react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { useLogin } from '@/hooks/useAuth';
import { errorMessage, fieldErrorsFromApi } from '@/lib/api';
import { safeRedirect } from '@/lib/format';
import { loginSchema, validate } from '@/lib/validation';
import { Button } from '../ui/Button';
import { InputField } from '../ui/Field';

export function LoginForm() {
  const navigate = useNavigate();
  const nextParam = useSearchParams()[0].get('next');
  const login = useLogin();
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);

  const onSubmit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const result = validate(loginSchema, values);
    if (result.errors) return setErrors(result.errors);
    setErrors({});
    try {
      const { user } = await login.mutateAsync(result.data);
      toast.success(`Welcome back, ${user.name.split(' ')[0]}!`);
      navigate(safeRedirect(nextParam), { replace: true });
    } catch (error) {
      const fieldErrors = fieldErrorsFromApi(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      else setFormError(errorMessage(error));
    }
  };

  return (
    <>
      <h1 className="text-2xl font-bold">Welcome back</h1>
      <p className="mt-1.5 text-sm text-muted">Sign in to continue learning.</p>

      <form onSubmit={onSubmit} noValidate className="mt-8 space-y-4">
        {formError && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">
            {formError}
          </p>
        )}
        <InputField
          label="Email"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={(event) => setValues((v) => ({ ...v, email: event.target.value }))}
          error={errors.email}
          autoFocus
        />
        <InputField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={values.password}
          onChange={(event) => setValues((v) => ({ ...v, password: event.target.value }))}
          error={errors.password}
        />
        <Button type="submit" className="w-full" loading={login.isPending}>
          Sign in
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        New to StudyMate?{' '}
        <Link
          to={nextParam ? `/register?next=${encodeURIComponent(safeRedirect(nextParam))}` : '/register'}
          className="font-medium text-accent hover:underline"
        >
          Create an account
        </Link>
      </p>
    </>
  );
}
