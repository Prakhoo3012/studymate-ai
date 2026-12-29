import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id.');

const fields = {
  name: z.string().trim().min(1, 'Name is required.').max(120, 'Name is too long.'),
  code: z.string().trim().max(20, 'Course code is too long.'),
  professor: z.string().trim().max(100, 'Professor name is too long.'),
  description: z.string().trim().max(1000, 'Description is too long.'),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, 'Color must be a hex value like #0ea5e9.'),
};

export const createSubjectSchema = z.strictObject({
  name: fields.name,
  code: fields.code.optional(),
  professor: fields.professor.optional(),
  description: fields.description.optional(),
  color: fields.color.optional(),
});

export const updateSubjectSchema = z
  .strictObject({
    name: fields.name.optional(),
    code: fields.code.optional(),
    professor: fields.professor.optional(),
    description: fields.description.optional(),
    color: fields.color.optional(),
    semesterId: objectId.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update.');
