import { FormEvent, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import Modal from './Modal';
import Spinner from './Spinner';
import AssigneePicker from './AssigneePicker';
import ConfirmDialog from './ConfirmDialog';
import Comments from './Comments';
import { Task, TaskStatus, TaskPriority } from '../types';
import { api, ApiError } from '../api/client';

interface TaskModalProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  task?: Task | null;
  initialStatus?: TaskStatus;
  onSaved: (task: Task) => void;
  onDeleted?: (id: string) => void;
}

const STATUSES: { value: TaskStatus; label: string }[] = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
];

const PRIORITIES: { value: TaskPriority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

export default function TaskModal({
  open,
  onClose,
  projectId,
  task,
  initialStatus,
  onSaved,
  onDeleted,
}: TaskModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setFieldErrors({});
    if (task) {
      setTitle(task.title);
      setDescription(task.description || '');
      setStatus(task.status);
      setPriority(task.priority);
      setAssigneeId(task.assignee_id);
      setDueDate(task.due_date ? task.due_date.slice(0, 10) : '');
    } else {
      setTitle('');
      setDescription('');
      setStatus(initialStatus || 'todo');
      setPriority('medium');
      setAssigneeId(null);
      setDueDate('');
    }
  }, [open, task, initialStatus]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSaving(true);
    try {
      const payload = {
        title,
        description: description || null,
        status,
        priority,
        assignee_id: assigneeId,
        due_date: dueDate || null,
      };
      let saved: Task;
      if (task) {
        saved = await api<Task>(`/tasks/${task.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        saved = await api<Task>(`/projects/${projectId}/tasks`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.fields) setFieldErrors(err.fields);
      } else {
        setError('Failed to save');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!task) return;
    await api(`/tasks/${task.id}`, { method: 'DELETE' });
    onDeleted?.(task.id);
    onClose();
  }

  return (
    <>
      <Modal
        open={open && !confirmDelete}
        onClose={onClose}
        title={task ? 'Edit task' : 'New task'}
        description={task ? 'Update the task details below.' : 'Enter the task details below.'}
        maxWidth={task ? 'max-w-2xl' : 'max-w-xl'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="input"
              placeholder="Enter task title"
              required
              autoFocus
            />
            {fieldErrors.title && <p className="text-red-600 dark:text-red-400 text-xs mt-1">{fieldErrors.title}</p>}
          </div>

          <div>
            <label className="label">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input resize-none"
              rows={3}
              placeholder="Additional details, acceptance criteria, or references"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="input"
              >
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value} className="bg-bg-soft">
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="input"
              >
                {PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value} className="bg-bg-soft">
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Assignee</label>
              <AssigneePicker value={assigneeId} onChange={setAssigneeId} />
              {fieldErrors.assignee_id && (
                <p className="text-red-600 dark:text-red-400 text-xs mt-1">{fieldErrors.assignee_id}</p>
              )}
            </div>
            <div>
              <label className="label">Due date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="input"
              />
              {fieldErrors.due_date && (
                <p className="text-red-600 dark:text-red-400 text-xs mt-1">{fieldErrors.due_date}</p>
              )}
            </div>
          </div>

          {error && (
            <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 text-sm">
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 pt-2">
            {task ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="btn-danger whitespace-nowrap justify-center"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
            ) : (
              <span className="hidden sm:block" />
            )}
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={onClose} className="btn-ghost whitespace-nowrap">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary whitespace-nowrap">
                {saving ? <Spinner size={16} /> : task ? 'Save changes' : 'Create task'}
              </button>
            </div>
          </div>
        </form>

        {task && (
          <div className="mt-6 pt-6 border-t border-fg/10">
            <Comments taskId={task.id} projectId={projectId} />
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={handleDelete}
        title="Delete this task?"
        description="This will permanently remove the task. This action cannot be undone."
        confirmLabel="Delete task"
      />
    </>
  );
}
