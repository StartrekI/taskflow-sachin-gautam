import { EventEmitter } from 'events';
import type { TaskStatus, TaskPriority } from './constants';

export interface Viewer {
  user_id: string;
  name: string;
}

// Shapes that flow through the SSE bus. These match the JSON wire format the
// browser receives, so changing them requires a matching frontend change.
export interface TaskEventPayload {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  project_id: string;
  assignee_id: string | null;
  assignee_name?: string | null;
  assignee_email?: string | null;
  created_by: string;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectEventPayload {
  id: string;
  name: string;
  description: string | null;
  owner_id: string;
  created_at: string;
}

export interface CommentEventPayload {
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

export interface NotificationEventPayload {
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

export type ProjectEvent =
  | { type: 'task.created'; payload: { task: TaskEventPayload } }
  | { type: 'task.updated'; payload: { task: TaskEventPayload } }
  | { type: 'task.deleted'; payload: { task_id: string } }
  | { type: 'project.updated'; payload: { project: ProjectEventPayload } }
  | { type: 'presence'; payload: { viewers: Viewer[] } }
  | { type: 'comment.created'; payload: { comment: CommentEventPayload } }
  | { type: 'comment.updated'; payload: { comment: CommentEventPayload } }
  | { type: 'comment.deleted'; payload: { comment_id: string; task_id: string } };

export type UserEvent =
  | { type: 'task.assigned'; payload: { task: TaskEventPayload; project_id: string } }
  | { type: 'task.unassigned'; payload: { task_id: string; project_id: string } }
  | { type: 'project.presence'; payload: { project_id: string; viewers: Viewer[] } }
  | { type: 'notification.created'; payload: { notification: NotificationEventPayload } }
  | { type: 'notification.updated'; payload: { notification: NotificationEventPayload } };

const bus = new EventEmitter();
bus.setMaxListeners(500);

function projectChannel(projectId: string) {
  return `project:${projectId}`;
}

function userChannel(userId: string) {
  return `user:${userId}`;
}

export function publish(projectId: string, event: ProjectEvent): void {
  bus.emit(projectChannel(projectId), event);
}

export function subscribe(
  projectId: string,
  handler: (event: ProjectEvent) => void
): () => void {
  bus.on(projectChannel(projectId), handler);
  return () => bus.off(projectChannel(projectId), handler);
}

export function publishUser(userId: string, event: UserEvent): void {
  bus.emit(userChannel(userId), event);
}

export function subscribeUser(
  userId: string,
  handler: (event: UserEvent) => void
): () => void {
  bus.on(userChannel(userId), handler);
  return () => bus.off(userChannel(userId), handler);
}

// refCount dedupes leave events when a single user has multiple tabs open.
const presence = new Map<string, Map<string, { name: string; count: number }>>();

function snapshotViewers(projectId: string): Viewer[] {
  const users = presence.get(projectId);
  if (!users) return [];
  return Array.from(users.entries()).map(([user_id, { name }]) => ({ user_id, name }));
}

export function getViewers(projectId: string): Viewer[] {
  return snapshotViewers(projectId);
}

// Global fan-out channel so the Projects listing page can show per-card
// presence without subscribing to every project's SSE stream individually.
const PRESENCE_BROADCAST = 'presence:broadcast';

export function subscribePresenceBroadcast(
  handler: (event: { project_id: string; viewers: Viewer[] }) => void
): () => void {
  bus.on(PRESENCE_BROADCAST, handler);
  return () => bus.off(PRESENCE_BROADCAST, handler);
}

function broadcastPresence(projectId: string): void {
  const viewers = snapshotViewers(projectId);
  publish(projectId, { type: 'presence', payload: { viewers } });
  bus.emit(PRESENCE_BROADCAST, { project_id: projectId, viewers });
}

export function addViewer(projectId: string, viewer: Viewer): void {
  let users = presence.get(projectId);
  if (!users) {
    users = new Map();
    presence.set(projectId, users);
  }
  const existing = users.get(viewer.user_id);
  if (existing) {
    existing.count += 1;
  } else {
    users.set(viewer.user_id, { name: viewer.name, count: 1 });
  }
  broadcastPresence(projectId);
}

export function removeViewer(projectId: string, userId: string): void {
  const users = presence.get(projectId);
  if (!users) return;
  const existing = users.get(userId);
  if (!existing) return;
  existing.count -= 1;
  if (existing.count <= 0) users.delete(userId);
  if (users.size === 0) presence.delete(projectId);
  broadcastPresence(projectId);
}

export function getAllPresence(): Array<{ project_id: string; viewers: Viewer[] }> {
  return Array.from(presence.keys()).map((project_id) => ({
    project_id,
    viewers: snapshotViewers(project_id),
  }));
}
