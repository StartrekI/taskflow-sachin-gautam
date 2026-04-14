import { useDroppable } from '@dnd-kit/core';
import { Plus } from 'lucide-react';
import DraggableTaskCard from './DraggableTaskCard';
import { Task, TaskStatus, STATUS_META } from '../types';

interface KanbanColumnProps {
  status: TaskStatus;
  tasks: Task[];
  onAddTask: (status: TaskStatus) => void;
  onOpenTask: (task: Task) => void;
  onStatusChange: (task: Task, status: TaskStatus) => void;
}

export default function KanbanColumn({
  status,
  tasks,
  onAddTask,
  onOpenTask,
  onStatusChange,
}: KanbanColumnProps) {
  const meta = STATUS_META[status];
  const { setNodeRef, isOver } = useDroppable({ id: status });

  return (
    <div
      ref={setNodeRef}
      className={`rounded-2xl border ${meta.border} ${meta.bg} p-4 transition-all flex flex-col max-h-[calc(100vh-20rem)] ${
        isOver ? 'ring-2 ring-violet-400/60 scale-[1.01]' : ''
      }`}
    >
      <div className="flex items-center justify-between mb-4 px-1 shrink-0">
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${meta.dot}`} />
          <h3 className="text-sm font-semibold text-fg">{meta.label}</h3>
          <span className="text-xs text-fg/40 font-mono">{tasks.length}</span>
        </div>
        <button
          onClick={() => onAddTask(status)}
          className="w-7 h-7 rounded-lg hover:bg-fg/10 flex items-center justify-center text-fg/50 hover:text-fg transition-all"
          aria-label={`add task to ${meta.label}`}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-3 min-h-[80px] flex-1 overflow-y-auto -mx-1 px-1 kanban-scroll">
        {tasks.length === 0 ? (
          <button
            onClick={() => onAddTask(status)}
            className="w-full py-6 rounded-xl border border-dashed border-fg/10 text-xs text-fg/35 hover:text-fg/70 hover:border-fg/20 transition-all"
          >
            + Add a task
          </button>
        ) : (
          tasks.map((task) => (
            <DraggableTaskCard
              key={task.id}
              task={task}
              onClick={() => onOpenTask(task)}
              onStatusChange={(s) => onStatusChange(task, s)}
            />
          ))
        )}
      </div>
    </div>
  );
}
