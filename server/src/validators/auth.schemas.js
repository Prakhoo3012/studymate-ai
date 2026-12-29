import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.').max(254));

// bcrypt only uses the first 72 bytes of a password, so cap by bytes.
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password is too long (max 72 bytes).')
  .refine(
    (value) => /[a-zA-Z]/.test(value) && /\d/.test(value),
    'Password must contain at least one letter and one number.',
  );

export const registerSchema = z.strictObject({
  name: z.string().trim().min(1, 'Name is required.').max(80, 'Name is too long.'),
  email,
  password,
});

export const loginSchema = z.strictObject({
  email,
  // Do not apply the strength rules on login: just require a bounded value.
  password: z.string().min(1, 'Password is required.').max(200),
});
