import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import TaskCard from './TaskCard';
import { Task, TaskStatus } from '../types';

interface DraggableTaskCardProps {
  task: Task;
  onClick: () => void;
  onStatusChange: (s: TaskStatus) => void;
}

export default function DraggableTaskCard({ task, onClick, onStatusChange }: DraggableTaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    data: { task },
  });

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.4 : 1,
    touchAction: 'none',
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <TaskCard task={task} onClick={onClick} onStatusChange={onStatusChange} />
    </div>
  );
}
