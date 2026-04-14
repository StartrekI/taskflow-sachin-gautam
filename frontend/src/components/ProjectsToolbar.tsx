import { ChangeEvent, useState } from 'react';
import {
  Search,
  ArrowDownUp,
  AlarmClock,
  User as UserIcon,
  Radio,
  Flame,
  CalendarClock,
  EyeOff,
  RotateCcw,
  SlidersHorizontal,
  ChevronDown,
} from 'lucide-react';

export type RoleFilter = 'all' | 'owned' | 'shared';
export type ActivityFilter = 'all' | 'active' | 'stale';
export type ProgressFilter = 'all' | 'not_started' | 'in_progress' | 'completed';

export type SortKey =
  | 'newest'
  | 'oldest'
  | 'name_asc'
  | 'most_tasks'
  | 'nearest_deadline'
  | 'highest_priority'
  | 'recently_active'
  | 'most_open';

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'most_tasks', label: 'Most tasks' },
  { value: 'most_open', label: 'Most open work' },
  { value: 'nearest_deadline', label: 'Nearest deadline' },
  { value: 'highest_priority', label: 'Highest priority' },
  { value: 'recently_active', label: 'Recently active' },
];

interface ProjectsToolbarProps {
  query: string;
  onQueryChange: (v: string) => void;
  role: RoleFilter;
  onRoleChange: (r: RoleFilter) => void;
  sort: SortKey;
  onSortChange: (s: SortKey) => void;
  activity: ActivityFilter;
  onActivityChange: (a: ActivityFilter) => void;
  progress: ProgressFilter;
  onProgressChange: (p: ProgressFilter) => void;
  hasOverdue: boolean;
  onHasOverdueChange: (v: boolean) => void;
  myWorkOnly: boolean;
  onMyWorkOnlyChange: (v: boolean) => void;
  liveOnly: boolean;
  onLiveOnlyChange: (v: boolean) => void;
  highPriorityOnly: boolean;
  onHighPriorityOnlyChange: (v: boolean) => void;
  dueSoonOnly: boolean;
  onDueSoonOnlyChange: (v: boolean) => void;
  hideEmpty: boolean;
  onHideEmptyChange: (v: boolean) => void;
  onReset: () => void;
  isFiltered: boolean;
  totalCount: number;
  visibleCount: number;
}

export default function ProjectsToolbar(props: ProjectsToolbarProps) {
  const {
    query, onQueryChange,
    role, onRoleChange,
    sort, onSortChange,
    activity, onActivityChange,
    progress, onProgressChange,
    hasOverdue, onHasOverdueChange,
    myWorkOnly, onMyWorkOnlyChange,
    liveOnly, onLiveOnlyChange,
    highPriorityOnly, onHighPriorityOnlyChange,
    dueSoonOnly, onDueSoonOnlyChange,
    hideEmpty, onHideEmptyChange,
    onReset, isFiltered, totalCount, visibleCount,
  } = props;

  const advancedActiveCount =
    (activity !== 'all' ? 1 : 0) +
    (progress !== 'all' ? 1 : 0) +
    (hasOverdue ? 1 : 0) +
    (myWorkOnly ? 1 : 0) +
    (liveOnly ? 1 : 0) +
    (highPriorityOnly ? 1 : 0) +
    (dueSoonOnly ? 1 : 0) +
    (hideEmpty ? 1 : 0);

  const [expanded, setExpanded] = useState(advancedActiveCount > 0);

  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg/40 pointer-events-none" />
          <input
            value={query}
            onChange={(e: ChangeEvent<HTMLInputElement>) => onQueryChange(e.target.value)}
            placeholder="Search projects…"
            className="input pl-9"
          />
        </div>

        <div className="flex items-center rounded-full bg-fg/5 border border-fg/10 p-0.5">
          <Segment active={role === 'all'} onClick={() => onRoleChange('all')}>All</Segment>
          <Segment active={role === 'owned'} onClick={() => onRoleChange('owned')}>Owned</Segment>
          <Segment active={role === 'shared'} onClick={() => onRoleChange('shared')}>Shared</Segment>
        </div>

        <label className="relative inline-flex items-center">
          <ArrowDownUp className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-fg/40 pointer-events-none" />
          <select
            value={sort}
            onChange={(e) => onSortChange(e.target.value as SortKey)}
            className="appearance-none pl-9 pr-8 py-2 rounded-full text-xs font-medium bg-fg/5 border border-fg/10 text-fg hover:bg-fg/10 focus:outline-none focus:border-violet-400/60 cursor-pointer"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value} className="bg-bg-soft">
                Sort · {o.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium border transition-colors ${
            advancedActiveCount > 0
              ? 'bg-violet-500/10 border-violet-400/40 text-fg'
              : 'bg-fg/5 border-fg/10 text-fg/70 hover:bg-fg/10'
          }`}
          aria-expanded={expanded}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Filters
          {advancedActiveCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-violet-500 text-white text-[10px] font-semibold">
              {advancedActiveCount}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
          />
        </button>

        {isFiltered && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium text-fg/60 hover:text-fg hover:bg-fg/5 transition-colors"
            title="Clear all filters"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        )}

        <div className="ml-auto text-xs text-fg/50 shrink-0">
          {visibleCount === totalCount
            ? `${totalCount} project${totalCount === 1 ? '' : 's'}`
            : `${visibleCount} of ${totalCount}`}
        </div>
      </div>

      {expanded && (
        <div className="mt-3 p-4 rounded-2xl border border-fg/10 bg-fg/[0.02]">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <FilterGroup label="Activity">
              <Pill active={activity === 'all'} onClick={() => onActivityChange('all')}>All</Pill>
              <Pill active={activity === 'active'} onClick={() => onActivityChange('active')}>Active</Pill>
              <Pill active={activity === 'stale'} onClick={() => onActivityChange('stale')}>Stale</Pill>
            </FilterGroup>

            <FilterGroup label="Progress">
              <Pill active={progress === 'all'} onClick={() => onProgressChange('all')}>All</Pill>
              <Pill active={progress === 'not_started'} onClick={() => onProgressChange('not_started')}>Not started</Pill>
              <Pill active={progress === 'in_progress'} onClick={() => onProgressChange('in_progress')}>In progress</Pill>
              <Pill active={progress === 'completed'} onClick={() => onProgressChange('completed')}>Completed</Pill>
            </FilterGroup>
          </div>

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg/45 mb-2">
              Quick filters
            </div>
            <div className="flex flex-wrap gap-2">
              <Toggle
                active={myWorkOnly}
                onClick={() => onMyWorkOnlyChange(!myWorkOnly)}
                icon={<UserIcon className="w-3 h-3" />}
                tone="violet"
              >
                My work only
              </Toggle>
              <Toggle
                active={hasOverdue}
                onClick={() => onHasOverdueChange(!hasOverdue)}
                icon={<AlarmClock className="w-3 h-3" />}
                tone="red"
              >
                Has overdue
              </Toggle>
              <Toggle
                active={dueSoonOnly}
                onClick={() => onDueSoonOnlyChange(!dueSoonOnly)}
                icon={<CalendarClock className="w-3 h-3" />}
                tone="amber"
              >
                Due this week
              </Toggle>
              <Toggle
                active={highPriorityOnly}
                onClick={() => onHighPriorityOnlyChange(!highPriorityOnly)}
                icon={<Flame className="w-3 h-3" />}
                tone="red"
              >
                High priority
              </Toggle>
              <Toggle
                active={liveOnly}
                onClick={() => onLiveOnlyChange(!liveOnly)}
                icon={<Radio className="w-3 h-3" />}
                tone="emerald"
              >
                Live now
              </Toggle>
              <Toggle
                active={hideEmpty}
                onClick={() => onHideEmptyChange(!hideEmpty)}
                icon={<EyeOff className="w-3 h-3" />}
                tone="slate"
              >
                Hide empty
              </Toggle>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg/45 mb-2">
        {label}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

function Segment({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
        active
          ? 'bg-bg-card text-fg shadow-sm'
          : 'text-fg/55 hover:text-fg'
      }`}
    >
      {children}
    </button>
  );
}

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
        active
          ? 'bg-violet-500/20 border border-violet-400/40 text-fg'
          : 'bg-fg/5 border border-fg/10 text-fg/60 hover:bg-fg/10 hover:border-fg/20 hover:text-fg'
      }`}
    >
      {children}
    </button>
  );
}

function Toggle({
  active,
  onClick,
  icon,
  tone,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  tone: 'red' | 'violet' | 'emerald' | 'amber' | 'slate';
  children: React.ReactNode;
}) {
  const ACTIVE_TONES: Record<typeof tone, string> = {
    red: 'bg-red-500/15 border-red-500/40 text-red-600 dark:text-red-300',
    violet: 'bg-violet-500/20 border-violet-400/40 text-fg',
    emerald: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300',
    amber: 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300',
    slate: 'bg-fg/10 border-fg/25 text-fg',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
        active
          ? ACTIVE_TONES[tone]
          : 'bg-fg/5 border-fg/10 text-fg/60 hover:bg-fg/10 hover:border-fg/20 hover:text-fg'
      }`}
    >
      {icon}
      {children}
    </button>
  );
}
