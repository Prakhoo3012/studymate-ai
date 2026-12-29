import { z } from 'zod';

// Mirrors the API's rules so users get instant feedback; the API remains the
// authority and re-validates everything.

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required.').pipe(z.email('Enter a valid email address.')),
  password: z.string().min(1, 'Password is required.'),
});

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required.').max(80, 'Name is too long.'),
  email: z.string().trim().min(1, 'Email is required.').pipe(z.email('Enter a valid email address.')),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .refine((value) => new TextEncoder().encode(value).length <= 72, 'Password is too long (max 72 bytes).')
    .refine((value) => /[a-zA-Z]/.test(value) && /\d/.test(value), 'Use at least one letter and one number.'),
});

export const semesterSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required.').max(80, 'Name is too long.'),
    description: z.string().trim().max(500, 'Description is too long.'),
    startDate: z.string(),
    endDate: z.string(),
  })
  .refine((value) => !value.startDate || !value.endDate || value.endDate >= value.startDate, {
    message: 'End date must be on or after the start date.',
    path: ['endDate'],
  });

export const subjectSchema = z.object({
  name: z.string().trim().min(1, 'Name is required.').max(120, 'Name is too long.'),
  code: z.string().trim().max(20, 'Course code is too long.'),
  professor: z.string().trim().max(100, 'Professor name is too long.'),
  description: z.string().trim().max(1000, 'Description is too long.'),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, 'Pick a color.'),
  semesterId: z.string(),
});

/** Run a zod schema and return either the data or a field → message map. */
export function validate(schema, values) {
  const result = schema.safeParse(values);
  if (result.success) return { data: result.data, errors: null };
  const errors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.');
    if (!errors[key]) errors[key] = issue.message;
  }
  return { data: null, errors };
}
