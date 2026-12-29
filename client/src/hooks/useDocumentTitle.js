import { useEffect } from 'react';

export const APP_TITLE = 'StudyMate AI';
const DEFAULT_TITLE = 'StudyMate AI — your AI personal teacher';

/** Sets the browser tab title while the calling page is mounted. */
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_TITLE}` : DEFAULT_TITLE;
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [title]);
}
