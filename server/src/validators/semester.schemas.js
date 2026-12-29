import { z } from 'zod';

const dateOnly = z.iso.date('Use the YYYY-MM-DD date format.');

const fields = {
  name: z.string().trim().min(1, 'Name is required.').max(80, 'Name is too long.'),
  description: z.string().trim().max(500, 'Description is too long.'),
  startDate: dateOnly.nullable(),
  endDate: dateOnly.nullable(),
  isArchived: z.boolean(),
};

const datesInOrder = (value) => !value.startDate || !value.endDate || value.endDate >= value.startDate;

const datesMessage = { message: 'End date must be on or after the start date.', path: ['endDate'] };

export const createSemesterSchema = z
  .strictObject({
    name: fields.name,
    description: fields.description.optional(),
    startDate: fields.startDate.optional(),
    endDate: fields.endDate.optional(),
  })
  .refine(datesInOrder, datesMessage);

export const updateSemesterSchema = z
  .strictObject({
    name: fields.name.optional(),
    description: fields.description.optional(),
    startDate: fields.startDate.optional(),
    endDate: fields.endDate.optional(),
    isArchived: fields.isArchived.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update.')
  .refine(datesInOrder, datesMessage);

export const listSemestersQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});
