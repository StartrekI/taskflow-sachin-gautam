import { motion } from 'framer-motion';
import { Calendar, UserRound } from 'lucide-react';
import { Task, TaskStatus, PRIORITY_META, STATUS_META } from '../types';
import { gradientFor, initialsOf } from '../utils/avatars';

interface TaskCardProps {
  task: Task;
  onClick: () => void;
  onStatusChange?: (s: TaskStatus) => void;
}

function formatDate(d: string | null): string | null {
  if (!d) return null;
  const date = new Date(d);
  if (isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function isOverdue(dueDate: string | null, status: string): boolean {
  if (!dueDate || status === 'done') return false;
  const d = new Date(dueDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d < today;
}

const STATUSES: TaskStatus[] = ['todo', 'in_progress', 'done'];

export default function TaskCard({ task, onClick, onStatusChange }: TaskCardProps) {
  const priority = PRIORITY_META[task.priority];
  const due = formatDate(task.due_date);
  const overdue = isOverdue(task.due_date, task.status);

  // Plain div, not a button — button pointer semantics interfere with the @dnd-kit sensor.
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      role="button"
      tabIndex={0}
      className="group relative rounded-xl glass glass-hover shadow-card cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60"
    >
      <div className="p-4">
        <h4 className="font-medium text-fg leading-snug line-clamp-2 mb-2 pr-10">
          {task.title}
        </h4>

        {task.description && (
          <p className="text-xs text-fg/45 line-clamp-2 mb-3 leading-relaxed">
            {task.description}
          </p>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className={`chip ${priority.classes}`}>{priority.label}</span>
          {due && (
            <div
              className={`flex items-center gap-1 text-[11px] ${
                overdue ? 'text-red-600 dark:text-red-400' : 'text-fg/40'
              }`}
            >
              <Calendar className="w-3 h-3" />
              <span>{due}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-fg/[0.06]">
          {task.assignee_id && task.assignee_name ? (
            <>
              <span
                className={`w-5 h-5 rounded-full bg-gradient-to-br ${gradientFor(task.assignee_id)} flex items-center justify-center text-[9px] font-bold text-white shrink-0`}
                title={task.assignee_name}
              >
                {initialsOf(task.assignee_name)}
              </span>
              <span className="text-[11px] text-fg/65 truncate" title={task.assignee_name}>
                {task.assignee_name}
              </span>
            </>
          ) : (
            <>
              <span className="w-5 h-5 rounded-full bg-fg/8 flex items-center justify-center shrink-0">
                <UserRound className="w-3 h-3 text-fg/35" />
              </span>
              <span className="text-[11px] text-fg/40 italic">Unassigned</span>
            </>
          )}
        </div>
      </div>

      {onStatusChange && (
        <div
          className="absolute top-3 right-3 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (s !== task.status) onStatusChange(s);
              }}
              className={`w-2 h-2 rounded-full transition-all ${
                s === task.status ? STATUS_META[s].dot : 'bg-fg/20 hover:bg-fg/50'
              }`}
              title={STATUS_META[s].label}
              aria-label={`set ${STATUS_META[s].label}`}
            />
          ))}
        </div>
      )}
    </motion.div>
  );
}
