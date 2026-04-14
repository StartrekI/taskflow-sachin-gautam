import { ReactNode } from 'react';
import { Filter } from 'lucide-react';
import { TaskStatus, STATUS_META } from '../types';

export type StatusFilter = TaskStatus | 'all';
export type AssigneeFilter = 'all' | 'mine';

interface FilterBarProps {
  status: StatusFilter;
  assignee: AssigneeFilter;
  onStatusChange: (s: StatusFilter) => void;
  onAssigneeChange: (a: AssigneeFilter) => void;
}

const STATUSES: TaskStatus[] = ['todo', 'in_progress', 'done'];

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
        active
          ? 'bg-violet-500/20 border border-violet-400/40 text-fg'
          : 'bg-fg/5 border border-fg/10 text-fg/60 hover:bg-fg/10 hover:border-fg/20 hover:text-fg'
      }`}
    >
      {children}
    </button>
  );
}

export default function FilterBar({
  status,
  assignee,
  onStatusChange,
  onAssigneeChange,
}: FilterBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1.5 text-xs text-fg/50 mr-1">
        <Filter className="w-3.5 h-3.5" />
        Filter
      </div>
      <Pill active={status === 'all'} onClick={() => onStatusChange('all')}>
        All statuses
      </Pill>
      {STATUSES.map((s) => (
        <Pill
          key={s}
          active={status === s}
          onClick={() => onStatusChange(status === s ? 'all' : s)}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${STATUS_META[s].dot}`} />
          {STATUS_META[s].label}
        </Pill>
      ))}
      <div className="w-px h-5 bg-fg/10 mx-1" />
      <Pill
        active={assignee === 'mine'}
        onClick={() => onAssigneeChange(assignee === 'mine' ? 'all' : 'mine')}
      >
        Assigned to me
      </Pill>
    </div>
  );
}
