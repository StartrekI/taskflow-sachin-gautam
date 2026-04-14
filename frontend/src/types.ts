export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface ProjectStats {
  total: number;
  by_status: Record<TaskStatus, number>;
  by_assignee: { assignee_id: string; assignee_name: string; count: number }[];
}

export interface Task {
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

export interface Project {
  id: string;
  name: string;
  description: string | null;
  owner_id: string;
  created_at: string;
  task_count?: number;
  open_task_count?: number;
  my_open_task_count?: number;
  my_task_count?: number;
  overdue_count?: number;
  todo_count?: number;
  in_progress_count?: number;
  done_count?: number;
  next_due_date?: string | null;
  max_priority?: TaskPriority | null;
  last_activity_at?: string;
  member_ids?: string[];
  members?: { id: string; name: string }[];
  my_next_task?: {
    id: string;
    title: string;
    due_date: string | null;
    priority: TaskPriority;
  } | null;
  tasks?: Task[];
}

export const STATUS_META: Record<TaskStatus, { label: string; dot: string; bg: string; border: string }> = {
  todo: {
    label: 'To Do',
    dot: 'bg-fg/40',
    bg: 'bg-fg/[0.04]',
    border: 'border-fg/10',
  },
  in_progress: {
    label: 'In Progress',
    dot: 'bg-violet-400',
    bg: 'bg-violet-500/[0.06]',
    border: 'border-violet-500/20',
  },
  done: {
    label: 'Done',
    dot: 'bg-emerald-400',
    bg: 'bg-emerald-500/[0.06]',
    border: 'border-emerald-500/20',
  },
};

export const PRIORITY_META: Record<TaskPriority, { label: string; classes: string }> = {
  low: {
    label: 'Low',
    classes: 'bg-sky-500/10 text-sky-600 dark:text-sky-300 border border-sky-500/20',
  },
  medium: {
    label: 'Medium',
    classes: 'bg-amber-500/10 text-amber-600 dark:text-amber-300 border border-amber-500/20',
  },
  high: {
    label: 'High',
    classes: 'bg-red-500/10 text-red-600 dark:text-red-300 border border-red-500/20',
  },
};
