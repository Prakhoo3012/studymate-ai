import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

import { semesterKeys } from './useSemesters';

export const subjectKeys = {
  all: ['subjects'],
  bySemester: (semesterId) => ['subjects', 'semester', semesterId],
  detail: (id) => ['subjects', 'detail', id],
};

export function useSubjects(semesterId) {
  return useQuery({
    queryKey: subjectKeys.bySemester(semesterId),
    queryFn: async () => (await api(`/semesters/${semesterId}/subjects`)).subjects,
  });
}

export function useSubject(id) {
  return useQuery({
    queryKey: subjectKeys.detail(id),
    queryFn: () => api(`/subjects/${id}`),
  });
}

function useInvalidateSubjects() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: subjectKeys.all }),
      // Subject counts live on semesters.
      queryClient.invalidateQueries({ queryKey: semesterKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
}

export function useCreateSubject(semesterId) {
  const invalidate = useInvalidateSubjects();
  return useMutation({
    mutationFn: async (input) =>
      (await api(`/semesters/${semesterId}/subjects`, { method: 'POST', body: input })).subject,
    onSuccess: invalidate,
  });
}

export function useUpdateSubject(id) {
  const invalidate = useInvalidateSubjects();
  return useMutation({
    mutationFn: async (input) => (await api(`/subjects/${id}`, { method: 'PATCH', body: input })).subject,
    onSuccess: invalidate,
  });
}

export function useDeleteSubject(id) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateSubjects();
  return useMutation({
    mutationFn: () => api(`/subjects/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: subjectKeys.detail(id) });
      await invalidate();
    },
  });
}
