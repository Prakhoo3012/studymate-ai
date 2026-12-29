import { Check } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useSemesters } from '@/hooks/useSemesters';
import { useCreateSubject, useUpdateSubject } from '@/hooks/useSubjects';
import { errorMessage, fieldErrorsFromApi } from '@/lib/api';
import { DEFAULT_SUBJECT_COLOR, SUBJECT_COLORS } from '@/lib/colors';

import { subjectSchema, validate } from '@/lib/validation';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { InputField, SelectField, TextareaField } from '../ui/Field';
import { Modal } from '../ui/Modal';

export function SubjectFormDialog({ open, onClose, semesterId, subject }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={subject ? 'Edit subject' : 'New subject'}
      description={subject ? undefined : 'Add a course. You will upload its slides and PDFs here.'}
    >
      {open && <SubjectForm semesterId={semesterId} subject={subject} onClose={onClose} />}
    </Modal>
  );
}

function SubjectForm({ semesterId, subject, onClose }) {
  const [values, setValues] = useState({
    name: subject?.name ?? '',
    code: subject?.code ?? '',
    professor: subject?.professor ?? '',
    description: subject?.description ?? '',
    color: subject?.color ?? DEFAULT_SUBJECT_COLOR,
    semesterId: subject?.semesterId ?? semesterId,
  });
  const [errors, setErrors] = useState({});
  const create = useCreateSubject(semesterId);
  const update = useUpdateSubject(subject?.id ?? '');
  // Moving a subject is only offered when editing.
  const semesters = useSemesters(true);
  const saving = create.isPending || update.isPending;

  const set = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }));

  const onSubmit = async (event) => {
    event.preventDefault();
    const result = validate(subjectSchema, values);
    if (result.errors) return setErrors(result.errors);
    setErrors({});
    const { semesterId: targetSemester, ...fields } = result.data;

    try {
      if (subject) {
        await update.mutateAsync({
          ...fields,
          ...(targetSemester !== subject.semesterId ? { semesterId: targetSemester } : {}),
        });
        toast.success('Subject updated.');
      } else {
        const created = await create.mutateAsync(fields);
        toast.success(`“${created.name}” added.`);
      }
      onClose();
    } catch (error) {
      const fieldErrors = fieldErrorsFromApi(error);
      if (Object.keys(fieldErrors).length > 0) setErrors(fieldErrors);
      else if (error.code === 'SUBJECT_NAME_TAKEN') setErrors({ name: errorMessage(error) });
      else toast.error(errorMessage(error));
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <InputField
        label="Subject name"
        placeholder="e.g. Digital Signal Processing"
        value={values.name}
        onChange={set('name')}
        error={errors.name}
        maxLength={120}
        autoFocus
        required
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <InputField
          label="Course code"
          placeholder="e.g. EC-302"
          value={values.code}
          onChange={set('code')}
          error={errors.code}
          maxLength={20}
          optional
        />
        <InputField
          label="Professor"
          placeholder="e.g. Dr. Mehta"
          value={values.professor}
          onChange={set('professor')}
          error={errors.professor}
          maxLength={100}
          optional
        />
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Color</legend>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Subject color">
          {SUBJECT_COLORS.map((color) => {
            const selected = values.color.toLowerCase() === color.value;
            return (
              <button
                key={color.value}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={color.label}
                title={color.label}
                onClick={() => setValues((current) => ({ ...current, color: color.value }))}
                className={cn(
                  'grid size-8 place-items-center rounded-full text-white ring-offset-2 ring-offset-surface transition-shadow',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                  selected && 'ring-2 ring-ink/70',
                )}
                style={{ backgroundColor: color.value }}
              >
                {selected && <Check className="size-4" />}
              </button>
            );
          })}
        </div>
        {errors.color && <p className="mt-1.5 text-xs font-medium text-danger">{errors.color}</p>}
      </fieldset>

      {subject && semesters.data && semesters.data.length > 1 && (
        <SelectField label="Semester" value={values.semesterId} onChange={set('semesterId')} error={errors.semesterId}>
          {semesters.data.map((semester) => (
            <option key={semester.id} value={semester.id}>
              {semester.name}
              {semester.isArchived ? ' (archived)' : ''}
            </option>
          ))}
        </SelectField>
      )}

      <TextareaField
        label="Description"
        placeholder="What this course covers"
        value={values.description}
        onChange={set('description')}
        error={errors.description}
        maxLength={1000}
        optional
      />

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {subject ? 'Save changes' : 'Add subject'}
        </Button>
      </div>
    </form>
  );
}
