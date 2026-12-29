import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const learningKeys = {
  features: ['features'],
  slides: (documentId) => ['slides', documentId],
  outline: (subjectId) => ['outline', subjectId],
  lessonLookup: (target, difficulty) => ['lesson', 'lookup', target, difficulty],
  lesson: (id) => ['lesson', id],
  chats: (subjectId) => ['chats', subjectId],
  chat: (sessionId) => ['chat', sessionId],
  quizzes: (subjectId) => ['quizzes', subjectId],
  quiz: (id) => ['quiz', id],
};

/** Which AI features the server has keys for. */
export function useFeatures() {
  return useQuery({
    queryKey: learningKeys.features,
    queryFn: async () => (await api('/health')).features,
    staleTime: 5 * 60 * 1000,
  });
}

export function useSlides(documentId) {
  return useQuery({
    queryKey: learningKeys.slides(documentId ?? 'none'),
    queryFn: () => api(`/documents/${documentId}/slides`),
    enabled: Boolean(documentId),
    refetchInterval: (query) => {
      const status = query.state.data?.document.status;
      return status === 'QUEUED' || status === 'PROCESSING' ? 3000 : false;
    },
  });
}

export function useOutline(subjectId) {
  return useQuery({
    queryKey: learningKeys.outline(subjectId),
    queryFn: () => api(`/subjects/${subjectId}/outline`),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      const processing = data.documents.some((d) => d.status === 'QUEUED' || d.status === 'PROCESSING');
      return processing || data.outline.status === 'pending' || data.outline.status === 'building' ? 3000 : false;
    },
  });
}

export function useRebuildOutline(subjectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api(`/subjects/${subjectId}/outline/rebuild`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: learningKeys.outline(subjectId) }),
  });
}

const targetKey = (target) => (target.mode === 'slide' ? `slide:${target.slideId}` : `topic:${target.topicId}`);
const isBusy = (lesson) => lesson?.status === 'PENDING' || lesson?.status === 'GENERATING';

/**
 * The lesson for a slide/topic at a difficulty: shows a stored lesson if one
 * exists, polls while it is being written, and never starts generation by itself.
 */
export function useLesson(target, difficulty) {
  return useQuery({
    queryKey: target ? learningKeys.lessonLookup(targetKey(target), difficulty) : ['lesson', 'none'],
    enabled: Boolean(target),
    queryFn: async () => {
      const params = new URLSearchParams(
        target.mode === 'slide'
          ? { mode: 'slide', slideId: target.slideId, difficulty }
          : { mode: 'topic', topicId: target.topicId, difficulty },
      );
      return (await api(`/lessons?${params}`)).lesson;
    },
    refetchInterval: (query) => (isBusy(query.state.data) ? 2500 : false),
  });
}

export function useGenerateLesson(target, difficulty) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (regenerate) =>
      (await api('/lessons', { method: 'POST', body: { ...target, difficulty, regenerate } })).lesson,
    onSuccess: (lesson) => {
      if (target) queryClient.setQueryData(learningKeys.lessonLookup(targetKey(target), difficulty), lesson);
    },
  });
}

// ─── Chat ─────────────────────────────────────────────────────────────────

export function useChatSessions(subjectId) {
  return useQuery({
    queryKey: learningKeys.chats(subjectId),
    queryFn: async () => (await api(`/subjects/${subjectId}/chats`)).sessions,
  });
}

export function useChatMessages(sessionId) {
  return useQuery({
    queryKey: learningKeys.chat(sessionId ?? 'none'),
    queryFn: async () => (await api(`/chats/${sessionId}`)).messages,
    enabled: Boolean(sessionId),
  });
}

export function useCreateChat(subjectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => (await api(`/subjects/${subjectId}/chats`, { method: 'POST' })).session,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: learningKeys.chats(subjectId) }),
  });
}

export function useDeleteChat(subjectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId) => api(`/chats/${sessionId}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: learningKeys.chats(subjectId) }),
  });
}

/**
 * Ask a question and read the Server-Sent Events answer stream.
 * Calls onStart with the saved question, onDelta for each text piece and
 * resolves with the saved answer.
 */
export async function askQuestion(sessionId, body, handlers, signal) {
  const response = await fetch(`/api/chats/${sessionId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
    credentials: 'same-origin',
    signal,
  });
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message ?? 'Your question could not be sent. Please try again.');
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let answer = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let boundary;
    while ((boundary = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const raw = /^data: (.*)$/m.exec(block)?.[1];
      if (!event || raw === undefined) continue;
      const data = JSON.parse(raw);
      if (event === 'start') handlers.onStart(data.message);
      else if (event === 'delta') handlers.onDelta(data.text);
      else if (event === 'done') answer = data.message;
      else if (event === 'error') throw new Error(data.message);
    }
  }
  return answer;
}

// ─── Practice ─────────────────────────────────────────────────────────────

export function useQuizzes(subjectId) {
  return useQuery({
    queryKey: learningKeys.quizzes(subjectId),
    queryFn: async () => (await api(`/subjects/${subjectId}/quizzes`)).quizzes,
    refetchInterval: (query) =>
      query.state.data?.some((q) => q.status === 'generating' || q.status === 'grading') ? 3000 : false,
  });
}

export function useCreateQuiz(subjectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body) => (await api(`/subjects/${subjectId}/quizzes`, { method: 'POST', body })).quiz,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: learningKeys.quizzes(subjectId) }),
  });
}

export function useQuiz(quizId) {
  return useQuery({
    queryKey: learningKeys.quiz(quizId),
    queryFn: () => api(`/quizzes/${quizId}`),
    refetchInterval: (query) => {
      const status = query.state.data?.quiz.status;
      return status === 'generating' || status === 'grading' ? 2000 : false;
    },
  });
}

export function useSubmitQuiz(quizId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (answers) => api(`/quizzes/${quizId}/submit`, { method: 'POST', body: { answers } }),
    onSuccess: (data) => {
      queryClient.setQueryData(learningKeys.quiz(quizId), data);
      void queryClient.invalidateQueries({ queryKey: learningKeys.quizzes(data.quiz.subjectId) });
    },
  });
}
