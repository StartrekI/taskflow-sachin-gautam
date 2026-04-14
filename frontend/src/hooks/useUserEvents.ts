import { useEffect, useRef, useState } from 'react';
import { Task } from '../types';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export interface Viewer {
  user_id: string;
  name: string;
}

export interface Notification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  data: Record<string, unknown>;
  read_at: string | null;
  snoozed_until: string | null;
  created_at: string;
}

export type UserEvent =
  | { type: 'task.assigned'; payload: { task: Task; project_id: string } }
  | { type: 'task.unassigned'; payload: { task_id: string; project_id: string } }
  | { type: 'project.presence'; payload: { project_id: string; viewers: Viewer[] } }
  | { type: 'notification.created'; payload: { notification: Notification } }
  | { type: 'notification.updated'; payload: { notification: Notification } };

interface UseUserEventsOptions {
  onEvent: (event: UserEvent) => void;
  enabled?: boolean;
}

export type ConnectionState = 'connecting' | 'open' | 'closed';

/**
 * Opens an EventSource against /me/events so the caller gets cross-project
 * notifications (task.assigned, task.unassigned) — the project-scoped stream
 * can't reach a user before they have access to that project.
 */
export function useUserEvents({
  onEvent,
  enabled = true,
}: UseUserEventsOptions): ConnectionState {
  const [state, setState] = useState<ConnectionState>('closed');
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!enabled) return;
    const token = localStorage.getItem('tf_token');
    if (!token) return;

    setState('connecting');
    const url = `${API_URL}/me/events?token=${encodeURIComponent(token)}`;
    const es = new EventSource(url);

    es.addEventListener('hello', () => setState('open'));

    es.onmessage = (msg) => {
      try {
        const event = JSON.parse(msg.data) as UserEvent;
        handlerRef.current(event);
      } catch {
        /* ignore malformed frames */
      }
    };

    es.onerror = () => {
      setState(es.readyState === EventSource.CLOSED ? 'closed' : 'connecting');
    };

    return () => {
      es.close();
      setState('closed');
    };
  }, [enabled]);

  return state;
}
