import { Link, useNavigate, useSearchParams } from 'react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { useRegister } from '@/hooks/useAuth';
import { errorMessage, fieldErrorsFromApi } from '@/lib/api';
import { safeRedirect } from '@/lib/format';
import { registerSchema, validate } from '@/lib/validation';
import { Button } from '../ui/Button';
import { InputField } from '../ui/Field';

export function RegisterForm() {
  const navigate = useNavigate();
  const nextParam = useSearchParams()[0].get('next');
  const register = useRegister();
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);

  const set = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }));

  const onSubmit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const result = validate(registerSchema, values);
    if (result.errors) return setErrors(result.errors);
    setErrors({});
    try {
      await register.mutateAsync(result.data);
      toast.success('Your account is ready.');
      navigate(safeRedirect(nextParam), { replace: true });
    } catch (error) {
      const fieldErrors = fieldErrorsFromApi(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      else if (error.code === 'EMAIL_TAKEN') setErrors({ email: errorMessage(error) });
      else setFormError(errorMessage(error));
    }
  };

  return (
    <>
      <h1 className="text-2xl font-bold">Create your account</h1>
      <p className="mt-1.5 text-sm text-muted">Start turning lecture slides into lessons.</p>

      <form onSubmit={onSubmit} noValidate className="mt-8 space-y-4">
        {formError && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">
            {formError}
          </p>
        )}
        <InputField
          label="Full name"
          autoComplete="name"
          value={values.name}
          onChange={set('name')}
          error={errors.name}
          maxLength={80}
          autoFocus
        />
        <InputField
          label="Email"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={set('email')}
          error={errors.email}
        />
        <InputField
          label="Password"
          type="password"
          autoComplete="new-password"
          value={values.password}
          onChange={set('password')}
          error={errors.password}
          hint="At least 8 characters, with a letter and a number."
        />
        <Button type="submit" className="w-full" loading={register.isPending}>
          Create account
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{' '}
        <Link
          to={nextParam ? `/login?next=${encodeURIComponent(safeRedirect(nextParam))}` : '/login'}
          className="font-medium text-accent hover:underline"
        >
          Sign in
        </Link>
      </p>
    </>
  );
}
