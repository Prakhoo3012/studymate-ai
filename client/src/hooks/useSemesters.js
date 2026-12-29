import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const semesterKeys = {
  all: ['semesters'],
  list: (includeArchived) => ['semesters', 'list', { includeArchived }],
  detail: (id) => ['semesters', 'detail', id],
};

export function useSemesters(includeArchived = false) {
  return useQuery({
    queryKey: semesterKeys.list(includeArchived),
    queryFn: async () => (await api(`/semesters${includeArchived ? '?includeArchived=true' : ''}`)).semesters,
  });
}

export function useSemester(id) {
  return useQuery({
    queryKey: semesterKeys.detail(id),
    queryFn: async () => (await api(`/semesters/${id}`)).semester,
  });
}

function useInvalidateSemesters() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: semesterKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
}

export function useCreateSemester() {
  const invalidate = useInvalidateSemesters();
  return useMutation({
    mutationFn: async (input) => (await api('/semesters', { method: 'POST', body: input })).semester,
    onSuccess: invalidate,
  });
}

export function useUpdateSemester(id) {
  const invalidate = useInvalidateSemesters();
  return useMutation({
    mutationFn: async (input) => (await api(`/semesters/${id}`, { method: 'PATCH', body: input })).semester,
    onSuccess: invalidate,
  });
}

export function useDeleteSemester(id) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateSemesters();
  return useMutation({
    mutationFn: () => api(`/semesters/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: semesterKeys.detail(id) });
      await Promise.all([invalidate(), queryClient.invalidateQueries({ queryKey: ['subjects'] })]);
    },
  });
}
