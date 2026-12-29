import { useQueryClient } from '@tanstack/react-query';
import { FileText, MessageSquarePlus, Send, Sparkles, Square, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  askQuestion,
  learningKeys,
  useChatMessages,
  useChatSessions,
  useCreateChat,
  useDeleteChat,
} from '@/hooks/useLearning';
import { errorMessage } from '@/lib/api';

import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { Markdown } from '../ui/Markdown';
import { AINotConfiguredNotice } from '../ui/Notice';
import { Spinner } from '../ui/Spinner';

function Bubble({ message, onOpenSource }) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-600 px-3.5 py-2 text-sm text-white">
          {message.content}
        </p>
      </div>
    );
  }
  return (
    <div className="max-w-[95%]">
      <div
        className={cn(
          'rounded-2xl rounded-bl-md border px-3.5 py-2.5',
          message.status === 'error' ? 'border-warning/40 bg-warning-soft' : 'border-line bg-surface',
        )}
      >
        <Markdown className="text-sm">{message.content}</Markdown>
      </div>
      {message.citations.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {message.citations.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => onOpenSource(c)}
              className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-surface px-2 py-0.5 text-xs text-accent hover:bg-accent-soft dark:border-brand-800"
              title={`Open slide ${c.slideNumber} of ${c.documentName}`}
            >
              <FileText className="size-3" /> [{c.key}] {c.documentName.replace(/\.(pdf|pptx)$/i, '')} · {c.slideNumber}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ChatPanel({ subjectId, focus, aiAvailable, onOpenSource, pendingQuestion }) {
  const queryClient = useQueryClient();
  const sessions = useChatSessions(subjectId);
  const createChat = useCreateChat(subjectId);
  const deleteChat = useDeleteChat(subjectId);
  const [sessionId, setSessionId] = useState(null);
  const [picked, setPicked] = useState(false);
  const messages = useChatMessages(sessionId);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(null);
  const abortRef = useRef(null);
  const bottomRef = useRef(null);

  // Open the most recent conversation by default.
  useEffect(() => {
    if (!picked && sessions.data) {
      setSessionId(sessions.data[0]?.id ?? null);
      setPicked(true);
    }
  }, [sessions.data, picked]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.data, streaming?.answer]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (question) => {
      const text = question.trim();
      if (!text || streaming) return;
      let id = sessionId;
      try {
        if (!id) {
          id = (await createChat.mutateAsync()).id;
          setSessionId(id);
          queryClient.setQueryData(learningKeys.chat(id), []);
        }
      } catch (error) {
        toast.error(errorMessage(error));
        return;
      }
      const conversation = id;
      setInput('');
      setStreaming({ question: text, answer: '' });
      const controller = new AbortController();
      abortRef.current = controller;
      const body = {
        question: text,
        documentId: focus?.documentId,
        slideNumber: focus?.slideNumber,
        topicId: focus?.topicId,
      };
      const append = (message) =>
        queryClient.setQueryData(learningKeys.chat(conversation), (old) => [...(old ?? []), message]);
      try {
        const answer = await askQuestion(
          conversation,
          body,
          {
            onStart: (message) => append(message),
            onDelta: (piece) => setStreaming((s) => (s ? { ...s, answer: s.answer + piece } : s)),
          },
          controller.signal,
        );
        if (answer) append(answer);
      } catch (error) {
        if (error.name !== 'AbortError') {
          toast.error(errorMessage(error));
          setInput(text);
        }
      } finally {
        setStreaming(null);
        abortRef.current = null;
        // Pick up the saved state (including a stopped partial answer and the conversation title).
        void queryClient.invalidateQueries({ queryKey: learningKeys.chat(conversation) });
        void queryClient.invalidateQueries({ queryKey: learningKeys.chats(subjectId) });
      }
    },
    [createChat, focus, queryClient, sessionId, streaming, subjectId],
  );

  const lastNonce = useRef(null);
  useEffect(() => {
    if (pendingQuestion && pendingQuestion.nonce !== lastNonce.current && aiAvailable) {
      lastNonce.current = pendingQuestion.nonce;
      void send(pendingQuestion.text);
    }
  }, [pendingQuestion, send, aiAvailable]);

  const onSubmit = (event) => {
    event.preventDefault();
    void send(input);
  };
  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(input);
    }
  };

  const removeConversation = async () => {
    if (!sessionId) return;
    try {
      await deleteChat.mutateAsync(sessionId);
      setSessionId(null);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const list = messages.data ?? [];
  const showStreamingQuestion =
    streaming &&
    !list.some(
      (m) =>
        m.role === 'user' && m.content === streaming.question && Date.now() - new Date(m.createdAt).getTime() < 120_000,
    );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <select
          aria-label="Conversation"
          className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60"
          value={sessionId ?? ''}
          onChange={(e) => setSessionId(e.target.value || null)}
          disabled={Boolean(streaming)}
        >
          <option value="">New conversation</option>
          {sessions.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setSessionId(null)}
          disabled={Boolean(streaming) || !sessionId}
          aria-label="Start a new conversation"
          title="New conversation"
        >
          <MessageSquarePlus className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={removeConversation}
          disabled={Boolean(streaming) || !sessionId || deleteChat.isPending}
          aria-label="Delete this conversation"
          title="Delete conversation"
          className="hover:text-danger"
        >
          <Trash2 className="size-4" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {messages.isFetching && list.length === 0 && sessionId ? (
          <div className="grid place-items-center py-10">
            <Spinner />
          </div>
        ) : list.length === 0 && !streaming ? (
          <div className="px-2 py-8 text-center text-sm text-muted">
            <Sparkles className="mx-auto mb-3 size-6 text-accent" />
            <p className="font-medium text-ink">Ask anything about this course</p>
            <p className="mt-1">
              Answers come from your professor’s slides first, with the slides cited. Anything beyond them is clearly
              marked.
            </p>
          </div>
        ) : null}
        {list.map((message) => (
          <Bubble key={message.id} message={message} onOpenSource={onOpenSource} />
        ))}
        {streaming && (
          <>
            {showStreamingQuestion && (
              <div className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-600 px-3.5 py-2 text-sm text-white">
                  {streaming.question}
                </p>
              </div>
            )}
            <div className="max-w-[95%] rounded-2xl rounded-bl-md border border-line bg-surface px-3.5 py-2.5">
              {streaming.answer ? (
                <Markdown className="text-sm">{streaming.answer}</Markdown>
              ) : (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <Spinner className="size-3.5" /> Looking through your slides…
                </p>
              )}
            </div>
          </>
        )}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={onSubmit} className="border-t border-line p-3">
        {!aiAvailable ? (
          <AINotConfiguredNotice feature="The doubt solver" />
        ) : (
          <>
            {focus && <p className="mb-1.5 truncate px-1 text-xs text-muted">Asking about {focus.label}</p>}
            <div className="flex items-end gap-2">
              <label htmlFor="chat-input" className="sr-only">
                Your question
              </label>
              <textarea
                id="chat-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                rows={2}
                maxLength={4000}
                placeholder="Ask a doubt, or paste a numerical to solve…"
                className="max-h-40 min-h-11 flex-1 resize-y rounded-xl border border-line bg-surface px-3 py-2 text-sm placeholder:text-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60"
              />
              {streaming ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  onClick={() => abortRef.current?.abort()}
                  aria-label="Stop answering"
                  title="Stop"
                >
                  <Square className="size-4" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  size="icon"
                  disabled={!input.trim() || createChat.isPending}
                  aria-label="Send question"
                >
                  <Send className="size-4" />
                </Button>
              )}
            </div>
          </>
        )}
      </form>
    </div>
  );
}
