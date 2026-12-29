import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';

import { semesterKeys } from './useSemesters';
import { subjectKeys } from './useSubjects';

export const documentKeys = {
  bySubject: (subjectId) => ['documents', 'subject', subjectId],
};

export function useDocuments(subjectId) {
  return useQuery({
    queryKey: documentKeys.bySubject(subjectId),
    queryFn: () => api(`/subjects/${subjectId}/documents`),
    // Poll while anything is waiting for or going through processing.
    refetchInterval: (query) =>
      query.state.data?.documents.some(
        (doc) => doc.status === 'QUEUED' || doc.status === 'PROCESSING' || doc.status === 'UPLOADED',
      )
        ? 2500
        : false,
  });
}

export function useReprocessDocument(subjectId) {
  const invalidate = useInvalidateDocuments(subjectId);
  return useMutation({
    mutationFn: (documentId) => api(`/documents/${documentId}/reprocess`, { method: 'POST' }),
    onSuccess: invalidate,
  });
}

/** Refresh everything that shows document counts. */
export function useInvalidateDocuments(subjectId) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: documentKeys.bySubject(subjectId) }),
      queryClient.invalidateQueries({ queryKey: subjectKeys.all }),
      queryClient.invalidateQueries({ queryKey: semesterKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['outline', subjectId] }),
    ]);
}

export function useDeleteDocument(subjectId) {
  const invalidate = useInvalidateDocuments(subjectId);
  return useMutation({
    mutationFn: (documentId) => api(`/documents/${documentId}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

/**
 * Upload one file with progress reporting. Uses XMLHttpRequest because fetch
 * cannot report upload progress.
 */
export function uploadDocument(subjectId, file, { onProgress, signal } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/subjects/${subjectId}/documents`);
    xhr.responseType = 'json';
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      const body = xhr.response;
      if (xhr.status >= 200 && xhr.status < 300 && body?.document) return resolve(body.document);
      reject(
        new ApiError(
          xhr.status,
          body?.error?.code ?? 'UPLOAD_FAILED',
          body?.error?.message ??
            (xhr.status >= 500 ? 'The server could not store this file. Please try again.' : 'Upload failed.'),
        ),
      );
    };
    xhr.onerror = () =>
      reject(new ApiError(0, 'NETWORK_ERROR', 'Upload interrupted. Check your connection and try again.'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });

    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}
