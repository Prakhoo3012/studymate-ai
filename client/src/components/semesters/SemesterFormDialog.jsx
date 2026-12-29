import { useState } from 'react';
import { toast } from 'sonner';
import { useCreateSemester, useUpdateSemester } from '@/hooks/useSemesters';
import { errorMessage, fieldErrorsFromApi } from '@/lib/api';

import { semesterSchema, validate } from '@/lib/validation';
import { Button } from '../ui/Button';
import { InputField, TextareaField } from '../ui/Field';
import { Modal } from '../ui/Modal';

export function SemesterFormDialog({ open, onClose, semester, onSaved }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={semester ? 'Edit semester' : 'New semester'}
      description={semester ? undefined : 'Group the subjects you are taking this term.'}
    >
      {/* Remount on open so the form always starts from the current values. */}
      {open && <SemesterForm semester={semester} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function SemesterForm({ semester, onClose, onSaved }) {
  const [values, setValues] = useState({
    name: semester?.name ?? '',
    description: semester?.description ?? '',
    startDate: semester?.startDate ?? '',
    endDate: semester?.endDate ?? '',
  });
  const [errors, setErrors] = useState({});
  const create = useCreateSemester();
  const update = useUpdateSemester(semester?.id ?? '');
  const saving = create.isPending || update.isPending;

  const set = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }));

  const onSubmit = async (event) => {
    event.preventDefault();
    const result = validate(semesterSchema, values);
    if (result.errors) return setErrors(result.errors);
    setErrors({});

    const payload = {
      name: result.data.name,
      description: result.data.description,
      startDate: result.data.startDate || null,
      endDate: result.data.endDate || null,
    };

    try {
      const saved = semester ? await update.mutateAsync(payload) : await create.mutateAsync(payload);
      toast.success(semester ? 'Semester updated.' : `“${saved.name}” created.`);
      onSaved?.(saved);
      onClose();
    } catch (error) {
      const fieldErrors = fieldErrorsFromApi(error);
      if (Object.keys(fieldErrors).length > 0) setErrors(fieldErrors);
      else if (error.code === 'SEMESTER_NAME_TAKEN') setErrors({ name: errorMessage(error) });
      else toast.error(errorMessage(error));
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <InputField
        label="Name"
        placeholder="e.g. Semester 5 — Fall 2026"
        value={values.name}
        onChange={set('name')}
        error={errors.name}
        maxLength={80}
        autoFocus
        required
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <InputField
          label="Start date"
          type="date"
          value={values.startDate}
          onChange={set('startDate')}
          error={errors.startDate}
          optional
        />
        <InputField
          label="End date"
          type="date"
          value={values.endDate}
          onChange={set('endDate')}
          error={errors.endDate}
          optional
        />
      </div>
      <TextareaField
        label="Notes"
        placeholder="Anything worth remembering about this term"
        value={values.description}
        onChange={set('description')}
        error={errors.description}
        maxLength={500}
        optional
      />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {semester ? 'Save changes' : 'Create semester'}
        </Button>
      </div>
    </form>
  );
}
