export const SSE_HEARTBEAT_MS = 25_000;

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export const NOTIFICATIONS_LIMIT = 100;
export const ACTIVITY_LIMIT = 100;

export const DUE_TODAY_SWEEP_MS = 10 * 60 * 1000;

export const DELETED_COMMENT_BODY = '[removed]';

export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['low', 'medium', 'high'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

// Priority rank for ORDER BY / client-side sort. Higher is more urgent.
export const PRIORITY_RANK: Record<TaskPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
};
