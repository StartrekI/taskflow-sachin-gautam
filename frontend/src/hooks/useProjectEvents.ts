import { useEffect, useRef, useState } from 'react';
import { Task, Project } from '../types';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export interface Viewer {
  user_id: string;
  name: string;
}

export interface CommentEvent {
  id: string;
  task_id: string;
  author_id: string;
  author_name: string;
  author_email: string;
  body: string;
  mentions: string[];
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
}

export type ProjectEvent =
  | { type: 'task.created'; payload: { task: Task } }
  | { type: 'task.updated'; payload: { task: Task } }
  | { type: 'task.deleted'; payload: { task_id: string } }
  | { type: 'project.updated'; payload: { project: Project } }
  | { type: 'presence'; payload: { viewers: Viewer[] } }
  | { type: 'comment.created'; payload: { comment: CommentEvent } }
  | { type: 'comment.updated'; payload: { comment: CommentEvent } }
  | { type: 'comment.deleted'; payload: { comment_id: string; task_id: string } };

interface UseProjectEventsOptions {
  onEvent: (event: ProjectEvent) => void;
  enabled?: boolean;
}

export type ConnectionState = 'connecting' | 'open' | 'closed';

/**
 * Opens an EventSource against /projects/:id/events and forwards every
 * server event to the caller. Auth is done via ?token= query param because
 * EventSource has no header API. Reconnects automatically if the server
 * drops the pipe (EventSource does this for us with exponential backoff).
 */
export function useProjectEvents(
  projectId: string | null,
  { onEvent, enabled = true }: UseProjectEventsOptions
): ConnectionState {
  const [state, setState] = useState<ConnectionState>('closed');
  // Keep the latest handler in a ref so we don't tear down the connection
  // every time the parent re-renders.
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!enabled || !projectId) return;
    const token = localStorage.getItem('tf_token');
    if (!token) return;

    setState('connecting');
    const url = `${API_URL}/projects/${projectId}/events?token=${encodeURIComponent(token)}`;
    const es = new EventSource(url);

    es.addEventListener('hello', () => {
      setState('open');
    });

    es.onmessage = (msg) => {
      try {
        const event = JSON.parse(msg.data) as ProjectEvent;
        handlerRef.current(event);
      } catch {
        /* ignore malformed frames */
      }
    };

    es.onerror = () => {
      // EventSource will retry automatically; reflect current state.
      setState(es.readyState === EventSource.CLOSED ? 'closed' : 'connecting');
    };

    return () => {
      es.close();
      setState('closed');
    };
  }, [projectId, enabled]);

  return state;
}
