import { toast } from 'sonner';
import { useDeleteSubject } from '@/hooks/useSubjects';
import { errorMessage } from '@/lib/api';
import { pluralize } from '@/lib/format';

import { ConfirmDialog } from '../ui/ConfirmDialog';

export function DeleteSubjectDialog({ subject, onClose, onDeleted }) {
  const remove = useDeleteSubject(subject?.id ?? '');

  const confirm = async () => {
    if (!subject) return;
    try {
      const { deletedDocuments } = await remove.mutateAsync();
      toast.success(
        deletedDocuments > 0
          ? `“${subject.name}” and ${pluralize(deletedDocuments, 'file')} deleted.`
          : `“${subject.name}” deleted.`,
      );
      onClose();
      onDeleted?.();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <ConfirmDialog
      open={subject !== null}
      onClose={onClose}
      onConfirm={confirm}
      loading={remove.isPending}
      title={subject ? `Delete “${subject.name}”?` : 'Delete subject?'}
      description={
        subject?.documentCount
          ? `This permanently deletes the subject and its ${pluralize(subject.documentCount, 'uploaded file')}. This cannot be undone.`
          : 'This permanently deletes the subject and any files uploaded to it. This cannot be undone.'
      }
      confirmLabel="Delete subject"
    />
  );
}
