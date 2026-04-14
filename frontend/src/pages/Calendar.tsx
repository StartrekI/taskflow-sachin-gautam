import { useCallback, useMemo, useState } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { motion } from 'framer-motion';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  GanttChartSquare,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Spinner from '../components/Spinner';
import EmptyState from '../components/EmptyState';
import TaskModal from '../components/TaskModal';
import { useApi } from '../hooks/useApi';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { Task, TaskPriority } from '../types';

type ViewMode = 'month' | 'timeline';
type ScopeFilter = 'all' | 'mine' | 'delegated';

interface CalendarTask extends Task {
  project_name: string;
  project_owner_id: string;
  assignee_name?: string | null;
  assignee_email?: string | null;
}

function shortName(name?: string | null): string {
  if (!name) return '';
  const first = name.split(' ')[0];
  return first.length > 12 ? first.slice(0, 11) + '…' : first;
}

interface TasksResponse {
  tasks: CalendarTask[];
}

const PRIORITY_TINT: Record<TaskPriority, string> = {
  high: 'bg-red-500/15 border-red-500/40 text-red-700 dark:text-red-200',
  medium: 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-200',
  low: 'bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-200',
};

const PRIORITY_BAR: Record<TaskPriority, string> = {
  high: 'bg-gradient-to-r from-red-500 to-rose-500',
  medium: 'bg-gradient-to-r from-amber-500 to-orange-500',
  low: 'bg-gradient-to-r from-sky-500 to-cyan-500',
};

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function ymd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function buildMonthMatrix(anchor: Date): Date[] {
  const first = startOfMonth(anchor);
  // Offset so Monday is column 0. JS: Sun=0..Sat=6 → Mon=0..Sun=6.
  const firstDay = (first.getDay() + 6) % 7;
  const start = new Date(first);
  start.setDate(1 - firstDay);
  const days: Date[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    days.push(d);
  }
  return days;
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export default function Calendar() {
  const { data, loading, error, refetch, setData } = useApi<TasksResponse>('/me/tasks');
  const { user } = useAuth();
  const [anchor, setAnchor] = useState(() => new Date());
  const [view, setView] = useState<ViewMode>('month');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [scope, setScope] = useState<ScopeFilter>('mine');
  const [editing, setEditing] = useState<CalendarTask | null>(null);
  const [activeDrag, setActiveDrag] = useState<CalendarTask | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } })
  );

  const tasks = useMemo(() => data?.tasks ?? [], [data]);

  const projectOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const t of tasks) if (!seen.has(t.project_id)) seen.set(t.project_id, t.project_name);
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (projectFilter !== 'all' && t.project_id !== projectFilter) return false;
      if (scope === 'mine' && t.assignee_id !== user?.id) return false;
      if (scope === 'delegated') {
        if (t.created_by !== user?.id) return false;
        if (!t.assignee_id || t.assignee_id === user?.id) return false;
      }
      return true;
    });
  }, [tasks, projectFilter, scope, user]);

  const tasksByDay = useMemo(() => {
    const map = new Map<string, CalendarTask[]>();
    for (const t of filteredTasks) {
      if (!t.due_date) continue;
      const key = t.due_date.slice(0, 10);
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    // Sort within a day: priority high→low, then title
    const rank: Record<TaskPriority, number> = { high: 3, medium: 2, low: 1 };
    for (const list of map.values()) {
      list.sort((a, b) => {
        if (a.status === 'done' && b.status !== 'done') return 1;
        if (b.status === 'done' && a.status !== 'done') return -1;
        const diff = rank[b.priority] - rank[a.priority];
        return diff !== 0 ? diff : a.title.localeCompare(b.title);
      });
    }
    return map;
  }, [filteredTasks]);

  const matrix = useMemo(() => buildMonthMatrix(anchor), [anchor]);

  const monthLabel = anchor.toLocaleString(undefined, { month: 'long', year: 'numeric' });

  const handleDragStart = (e: DragStartEvent) => {
    const t = tasks.find((x) => x.id === e.active.id);
    if (t) setActiveDrag(t);
  };

  const handleDragEnd = useCallback(
    async (e: DragEndEvent) => {
      setActiveDrag(null);
      const taskId = e.active.id as string;
      const targetDay = e.over?.id as string | undefined;
      if (!targetDay) return;
      const t = tasks.find((x) => x.id === taskId);
      if (!t) return;
      if (t.due_date && t.due_date.slice(0, 10) === targetDay) return;
      // Optimistic update
      setData((prev) =>
        prev
          ? {
              ...prev,
              tasks: prev.tasks.map((x) =>
                x.id === taskId ? { ...x, due_date: targetDay } : x
              ),
            }
          : prev
      );
      try {
        await api(`/tasks/${taskId}`, {
          method: 'PATCH',
          body: JSON.stringify({ due_date: targetDay }),
        });
      } catch {
        refetch();
      }
    },
    [tasks, setData, refetch]
  );

  const today = new Date();

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8"
        >
          <div className="text-sm text-violet-600 dark:text-violet-300 font-medium mb-2">
            Schedule
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight">Calendar</h1>
          <p className="text-fg/50 mt-2 max-w-xl">
            All scheduled tasks arranged by due date across the current month.
          </p>
        </motion.div>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-full bg-fg/5 border border-fg/10 p-0.5">
            <button
              onClick={() =>
                setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1))
              }
              className="w-8 h-8 rounded-full flex items-center justify-center text-fg/60 hover:text-fg hover:bg-fg/10 transition-colors"
              aria-label="previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setAnchor(new Date())}
              className="px-3 h-8 rounded-full text-xs font-medium text-fg/70 hover:text-fg hover:bg-fg/10 transition-colors"
            >
              Today
            </button>
            <button
              onClick={() =>
                setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1))
              }
              className="w-8 h-8 rounded-full flex items-center justify-center text-fg/60 hover:text-fg hover:bg-fg/10 transition-colors"
              aria-label="next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="text-xl font-semibold tracking-tight mr-2">{monthLabel}</div>

          <div className="flex items-center gap-1 rounded-full bg-fg/5 border border-fg/10 p-0.5">
            <button
              onClick={() => setView('month')}
              className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-full text-xs font-medium transition-all ${
                view === 'month'
                  ? 'bg-bg-card text-fg shadow-sm'
                  : 'text-fg/55 hover:text-fg'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Month
            </button>
            <button
              onClick={() => setView('timeline')}
              className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-full text-xs font-medium transition-all ${
                view === 'timeline'
                  ? 'bg-bg-card text-fg shadow-sm'
                  : 'text-fg/55 hover:text-fg'
              }`}
            >
              <GanttChartSquare className="w-3.5 h-3.5" />
              Timeline
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-full bg-fg/5 border border-fg/10 p-0.5">
            <ScopeBtn active={scope === 'mine'} onClick={() => setScope('mine')}>
              Mine
            </ScopeBtn>
            <ScopeBtn active={scope === 'delegated'} onClick={() => setScope('delegated')}>
              Delegated
            </ScopeBtn>
            <ScopeBtn active={scope === 'all'} onClick={() => setScope('all')}>
              All
            </ScopeBtn>
          </div>

          {projectOptions.length > 1 && (
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="appearance-none px-3 h-8 rounded-full text-xs font-medium bg-fg/5 border border-fg/10 text-fg hover:bg-fg/10 focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-bg-soft">All projects</option>
              {projectOptions.map((p) => (
                <option key={p.id} value={p.id} className="bg-bg-soft">
                  {p.name}
                </option>
              ))}
            </select>
          )}

          <div className="ml-auto text-xs text-fg/50">
            {filteredTasks.filter((t) => t.due_date).length} scheduled ·{' '}
            {filteredTasks.filter((t) => !t.due_date).length} undated
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Spinner />
          </div>
        ) : error ? (
          <div className="glass rounded-2xl p-6 text-red-600 dark:text-red-300">{error}</div>
        ) : tasks.length === 0 ? (
          <div className="glass rounded-2xl">
            <EmptyState
              icon={<CalendarDays className="w-7 h-7" />}
              title="No tasks yet"
              description="Create a task with a due date from any project and it'll appear here."
            />
          </div>
        ) : view === 'month' ? (
          <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
            <MonthGrid
              matrix={matrix}
              anchor={anchor}
              today={today}
              tasksByDay={tasksByDay}
              onOpenTask={setEditing}
              currentUserId={user?.id ?? null}
            />
            <DragOverlay dropAnimation={null}>
              {activeDrag && (
                <div className={`px-2 py-1 rounded-md border text-[11px] font-medium shadow-lg ${PRIORITY_TINT[activeDrag.priority]}`}>
                  {activeDrag.title}
                </div>
              )}
            </DragOverlay>
          </DndContext>
        ) : (
          <TimelineView
            tasks={filteredTasks}
            anchor={anchor}
            onOpenTask={setEditing}
            currentUserId={user?.id ?? null}
          />
        )}

        <div className="mt-6 flex items-center gap-4 text-xs text-fg/50">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-500" /> High
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500" /> Medium
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-sky-500" /> Low
          </span>
          {view === 'month' && (
            <span className="text-fg/40 hidden sm:inline">
              · Drag a task onto another day to reschedule
            </span>
          )}
        </div>
      </main>

      {editing && (
        <TaskModal
          open={!!editing}
          onClose={() => setEditing(null)}
          projectId={editing.project_id}
          task={editing}
          onSaved={(saved) => {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    tasks: prev.tasks.map((t) =>
                      t.id === saved.id ? { ...t, ...saved } : t
                    ),
                  }
                : prev
            );
            setEditing(null);
          }}
          onDeleted={(id) => {
            setData((prev) =>
              prev ? { ...prev, tasks: prev.tasks.filter((t) => t.id !== id) } : prev
            );
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function ScopeBtn({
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
      className={`px-3 h-8 rounded-full text-xs font-medium transition-all ${
        active ? 'bg-bg-card text-fg shadow-sm' : 'text-fg/55 hover:text-fg'
      }`}
    >
      {children}
    </button>
  );
}

function MonthGrid({
  matrix,
  anchor,
  today,
  tasksByDay,
  onOpenTask,
  currentUserId,
}: {
  matrix: Date[];
  anchor: Date;
  today: Date;
  tasksByDay: Map<string, CalendarTask[]>;
  onOpenTask: (t: CalendarTask) => void;
  currentUserId: string | null;
}) {
  return (
    <div className="rounded-2xl border border-fg/10 bg-fg/[0.02] overflow-hidden">
      <div className="grid grid-cols-7 border-b border-fg/10">
        {WEEKDAYS.map((w, i) => (
          <div
            key={w}
            className={`px-1 sm:px-3 py-2 text-center sm:text-left text-[9px] sm:text-[11px] font-semibold uppercase tracking-[0.08em] ${
              i >= 5 ? 'text-fg/35' : 'text-fg/50'
            }`}
          >
            <span className="sm:hidden">{w.slice(0, 1)}</span>
            <span className="hidden sm:inline">{w}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 grid-rows-6">
        {matrix.map((d, i) => {
          const key = ymd(d);
          const list = tasksByDay.get(key) ?? [];
          const inMonth = d.getMonth() === anchor.getMonth();
          const isToday = sameDay(d, today);
          const isWeekend = i % 7 >= 5;
          return (
            <DayCell
              key={key + i}
              date={d}
              id={key}
              tasks={list}
              inMonth={inMonth}
              isToday={isToday}
              isWeekend={isWeekend}
              onOpenTask={onOpenTask}
              currentUserId={currentUserId}
            />
          );
        })}
      </div>
    </div>
  );
}

function DayCell({
  date,
  id,
  tasks,
  inMonth,
  isToday,
  isWeekend,
  onOpenTask,
  currentUserId,
}: {
  date: Date;
  id: string;
  tasks: CalendarTask[];
  inMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
  onOpenTask: (t: CalendarTask) => void;
  currentUserId: string | null;
}) {
  const { isOver, setNodeRef } = useDroppable({ id });
  const visible = tasks.slice(0, 3);
  const overflow = tasks.length - visible.length;
  return (
    <div
      ref={setNodeRef}
      className={`relative min-h-[72px] sm:min-h-[104px] border-r border-b border-fg/5 p-1 sm:p-1.5 transition-colors ${
        isOver ? 'bg-violet-500/10 ring-1 ring-inset ring-violet-400/50' : ''
      } ${isWeekend ? 'bg-fg/[0.015]' : ''}`}
    >
      <div className="flex items-center justify-between mb-1">
        <span
          className={`inline-flex items-center justify-center text-[11px] sm:text-xs rounded-full w-5 h-5 sm:w-6 sm:h-6 ${
            isToday
              ? 'bg-gradient-to-br from-violet-500 to-pink-500 text-white font-semibold shadow-sm'
              : inMonth
                ? 'text-fg/80 font-medium'
                : 'text-fg/25'
          }`}
        >
          {date.getDate()}
        </span>
        {tasks.length > 0 && !isToday && (
          <span className="text-[9px] sm:text-[10px] text-fg/40">{tasks.length}</span>
        )}
      </div>
      <div className="space-y-1 hidden sm:block">
        {visible.map((t) => (
          <TaskChip
            key={t.id}
            task={t}
            onClick={() => onOpenTask(t)}
            currentUserId={currentUserId}
          />
        ))}
        {overflow > 0 && (
          <button
            type="button"
            onClick={() => onOpenTask(tasks[3])}
            className="w-full text-left text-[10px] font-medium text-fg/50 hover:text-fg px-1"
          >
            +{overflow} more
          </button>
        )}
      </div>
      {tasks.length > 0 && (
        <div className="sm:hidden flex items-center gap-0.5 mt-0.5 flex-wrap">
          {tasks.slice(0, 3).map((t) => {
            const colorClass =
              t.priority === 'high'
                ? 'bg-red-500'
                : t.priority === 'medium'
                  ? 'bg-amber-500'
                  : 'bg-sky-500';
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onOpenTask(t)}
                className={`w-1.5 h-1.5 rounded-full ${colorClass} ${
                  t.status === 'done' ? 'opacity-40' : ''
                }`}
                aria-label={t.title}
              />
            );
          })}
          {tasks.length > 3 && (
            <span className="text-[8px] text-fg/40 font-semibold">+{tasks.length - 3}</span>
          )}
        </div>
      )}
    </div>
  );
}

function TaskChip({
  task,
  onClick,
  currentUserId,
}: {
  task: CalendarTask;
  onClick: () => void;
  currentUserId: string | null;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id });
  const tint = PRIORITY_TINT[task.priority];
  const done = task.status === 'done';
  const isOther = task.assignee_id && task.assignee_id !== currentUserId;
  const tooltip = `${task.title} — ${task.project_name}${
    isOther && task.assignee_name ? ` · assigned to ${task.assignee_name}` : ''
  }`;
  return (
    <button
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={(e) => {
        if (isDragging) return;
        e.stopPropagation();
        onClick();
      }}
      className={`w-full flex items-center gap-1 text-left px-2 py-1 rounded-md border text-[11px] font-medium leading-tight transition-opacity ${tint} ${
        done ? 'opacity-50 line-through' : ''
      } ${isDragging ? 'opacity-0' : ''} hover:brightness-110`}
      title={tooltip}
    >
      <span className="truncate flex-1">{task.title}</span>
      {isOther && task.assignee_name && (
        <span className="shrink-0 text-[9px] font-semibold opacity-70">
          · {shortName(task.assignee_name)}
        </span>
      )}
    </button>
  );
}

const LABEL_W = 180; // px — must stay in sync with label column classes below
const LANE_H = 26;   // px per lane
const ROW_PAD_Y = 14;

interface LaneBar {
  task: CalendarTask;
  lane: number;
  leftPct: number;
  widthPct: number;
  clampedStart: number;
  clampedEnd: number;
}

function packLanes(
  tasks: CalendarTask[],
  rangeStart: Date,
  rangeEnd: Date,
  totalMs: number
): { bars: LaneBar[]; laneCount: number } {
  // Sort by start, then pack into the first lane that's free.
  const prepared = tasks
    .map((t) => {
      const due = new Date(t.due_date!);
      const start = new Date(t.created_at);
      const cs = Math.max(start.getTime(), rangeStart.getTime());
      const ce = Math.min(due.getTime(), rangeEnd.getTime());
      return { task: t, cs, ce };
    })
    .filter((x) => x.ce >= x.cs)
    .sort((a, b) => a.cs - b.cs);

  const laneLastEnd: number[] = [];
  const bars: LaneBar[] = [];
  for (const { task, cs, ce } of prepared) {
    let lane = laneLastEnd.findIndex((end) => end <= cs);
    if (lane === -1) {
      lane = laneLastEnd.length;
      laneLastEnd.push(ce);
    } else {
      laneLastEnd[lane] = ce;
    }
    bars.push({
      task,
      lane,
      leftPct: ((cs - rangeStart.getTime()) / totalMs) * 100,
      widthPct: Math.max(2, ((ce - cs) / totalMs) * 100),
      clampedStart: cs,
      clampedEnd: ce,
    });
  }
  return { bars, laneCount: Math.max(laneLastEnd.length, 1) };
}

function TimelineView({
  tasks,
  anchor,
  onOpenTask,
  currentUserId,
}: {
  tasks: CalendarTask[];
  anchor: Date;
  onOpenTask: (t: CalendarTask) => void;
  currentUserId: string | null;
}) {
  const rangeStart = useMemo(() => {
    const s = startOfMonth(anchor);
    const offset = (s.getDay() + 6) % 7;
    const d = new Date(s);
    d.setDate(1 - offset);
    d.setHours(0, 0, 0, 0);
    return d;
  }, [anchor]);
  const rangeEnd = useMemo(() => {
    const d = new Date(rangeStart);
    d.setDate(d.getDate() + 42);
    return d;
  }, [rangeStart]);

  const totalMs = rangeEnd.getTime() - rangeStart.getTime();

  const groups = useMemo(() => {
    const map = new Map<string, { project_id: string; project_name: string; tasks: CalendarTask[] }>();
    for (const t of tasks) {
      if (!t.due_date) continue;
      const due = new Date(t.due_date);
      if (due < rangeStart || due > rangeEnd) continue;
      const g = map.get(t.project_id) ?? {
        project_id: t.project_id,
        project_name: t.project_name,
        tasks: [],
      };
      g.tasks.push(t);
      map.set(t.project_id, g);
    }
    return Array.from(map.values())
      .map((g) => {
        const packed = packLanes(g.tasks, rangeStart, rangeEnd, totalMs);
        return { ...g, ...packed };
      })
      .sort((a, b) => a.project_name.localeCompare(b.project_name));
  }, [tasks, rangeStart, rangeEnd, totalMs]);

  const weekMarkers = useMemo(() => {
    const out: { label: string; leftPct: number }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(rangeStart);
      d.setDate(d.getDate() + i * 7);
      const leftPct = ((i * 7 * 24 * 60 * 60 * 1000) / totalMs) * 100;
      out.push({
        label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        leftPct,
      });
    }
    return out;
  }, [rangeStart, totalMs]);

  if (groups.length === 0) {
    return (
      <div className="glass rounded-2xl">
        <EmptyState
          icon={<Clock className="w-7 h-7" />}
          title="Nothing on the timeline"
          description="No tasks with due dates in this window — try navigating to another month."
        />
      </div>
    );
  }

  const todayMs = Date.now();
  const todayInRange = todayMs >= rangeStart.getTime() && todayMs <= rangeEnd.getTime();
  const todayLeftPct = ((todayMs - rangeStart.getTime()) / totalMs) * 100;

  const HEADER_H = 40;

  return (
    <div className="relative rounded-2xl border border-fg/10 bg-fg/[0.02] overflow-hidden">
      {/* DESKTOP — Gantt with fixed label column */}
      <div className="hidden sm:block relative">
        {todayInRange && (
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-20"
            style={{ left: LABEL_W, right: 0 }}
          >
            <span
              className="absolute -translate-x-1/2 px-1.5 py-0.5 rounded-full bg-violet-500 text-white text-[9px] font-semibold shadow-sm uppercase tracking-[0.06em]"
              style={{ left: `${todayLeftPct}%`, top: 11 }}
            >
              Today
            </span>
            <div
              className="absolute w-px bg-violet-500/60"
              style={{ left: `${todayLeftPct}%`, top: HEADER_H, bottom: 0 }}
            />
          </div>
        )}

        <div className="flex border-b border-fg/10">
          <div style={{ width: LABEL_W }} className="shrink-0" />
          <div className="relative flex-1" style={{ height: HEADER_H }}>
            {weekMarkers.map((m) => (
              <span
                key={m.leftPct}
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg/45 whitespace-nowrap px-1"
                style={{ left: `${m.leftPct}%` }}
              >
                {m.label}
              </span>
            ))}
            {weekMarkers.map((m, i) =>
              i === 0 ? null : (
                <span
                  key={`g${i}`}
                  className="absolute top-0 bottom-0 w-px bg-fg/5"
                  style={{ left: `${m.leftPct}%` }}
                />
              )
            )}
          </div>
        </div>

        <div>
          {groups.map((g) => {
            const rowH = ROW_PAD_Y * 2 + g.laneCount * LANE_H;
            return (
              <div
                key={g.project_id}
                className="flex border-b border-fg/5 last:border-b-0"
              >
                <div
                  style={{ width: LABEL_W }}
                  className="shrink-0 px-4 py-3 border-r border-fg/10 flex flex-col justify-center"
                >
                  <div className="text-sm font-semibold text-fg truncate" title={g.project_name}>
                    {g.project_name}
                  </div>
                  <div className="text-[11px] text-fg/40">
                    {g.tasks.length} task{g.tasks.length === 1 ? '' : 's'}
                  </div>
                </div>
                <div className="relative flex-1" style={{ height: rowH }}>
                  {weekMarkers.map((m, i) =>
                    i === 0 ? null : (
                      <span
                        key={`rg${i}`}
                        className="absolute top-0 bottom-0 w-px bg-fg/5"
                        style={{ left: `${m.leftPct}%` }}
                      />
                    )
                  )}
                  {g.bars.map((b) => {
                    const isOther = b.task.assignee_id && b.task.assignee_id !== currentUserId;
                    const label =
                      isOther && b.task.assignee_name
                        ? `${b.task.title} — ${b.task.assignee_name}`
                        : b.task.title;
                    const tooltip = `${b.task.title}${
                      b.task.assignee_name ? ' · ' + b.task.assignee_name : ''
                    } · due ${new Date(b.task.due_date!).toLocaleDateString()}`;
                    return (
                      <button
                        key={b.task.id}
                        type="button"
                        onClick={() => onOpenTask(b.task)}
                        className={`absolute rounded-md ${PRIORITY_BAR[b.task.priority]} text-white text-[11px] font-medium px-2 truncate hover:brightness-110 transition shadow-sm ${
                          b.task.status === 'done' ? 'opacity-50 line-through' : ''
                        }`}
                        style={{
                          left: `${b.leftPct}%`,
                          width: `${b.widthPct}%`,
                          minWidth: 80,
                          height: LANE_H - 6,
                          top: ROW_PAD_Y + b.lane * LANE_H,
                        }}
                        title={tooltip}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* MOBILE — vertical week-grouped list. Clean, scannable, tappable. */}
      <div className="sm:hidden">
        <MobileTimeline
          tasks={tasks}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          onOpenTask={onOpenTask}
          currentUserId={currentUserId}
        />
      </div>
    </div>
  );
}

function MobileTimeline({
  tasks,
  rangeStart,
  rangeEnd,
  onOpenTask,
  currentUserId,
}: {
  tasks: CalendarTask[];
  rangeStart: Date;
  rangeEnd: Date;
  onOpenTask: (t: CalendarTask) => void;
  currentUserId: string | null;
}) {
  const weeks = useMemo(() => {
    const inRange = tasks
      .filter((t) => {
        if (!t.due_date) return false;
        const d = new Date(t.due_date);
        return d >= rangeStart && d <= rangeEnd;
      })
      .sort((a, b) => +new Date(a.due_date!) - +new Date(b.due_date!));

    const buckets = new Map<string, { start: Date; end: Date; tasks: CalendarTask[] }>();
    for (const t of inRange) {
      const due = new Date(t.due_date!);
      due.setHours(0, 0, 0, 0);
      const weekStart = new Date(due);
      const dow = (weekStart.getDay() + 6) % 7;
      weekStart.setDate(weekStart.getDate() - dow);
      const key = ymd(weekStart);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 6);
      const bucket = buckets.get(key) ?? { start: weekStart, end: weekEnd, tasks: [] };
      bucket.tasks.push(t);
      buckets.set(key, bucket);
    }
    return Array.from(buckets.values()).sort((a, b) => +a.start - +b.start);
  }, [tasks, rangeStart, rangeEnd]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <div className="divide-y divide-fg/5">
      {weeks.map((w) => {
        const isCurrentWeek = today >= w.start && today <= w.end;
        const monthLabel =
          w.start.getMonth() === w.end.getMonth()
            ? w.start.toLocaleDateString(undefined, { month: 'short' })
            : `${w.start.toLocaleDateString(undefined, { month: 'short' })}–${w.end.toLocaleDateString(undefined, { month: 'short' })}`;
        return (
          <section key={+w.start}>
            <div
              className={`px-3 py-2 flex items-baseline justify-between gap-2 border-y border-fg/5 ${
                isCurrentWeek ? 'bg-violet-500/5' : 'bg-fg/[0.02]'
              }`}
            >
              <div className="flex items-baseline gap-2 min-w-0">
                <h4 className="text-[11px] font-bold uppercase tracking-[0.1em] text-fg/70">
                  {isCurrentWeek ? 'This week' : `Week of ${w.start.getDate()} ${monthLabel}`}
                </h4>
                {isCurrentWeek && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-violet-500 text-white text-[9px] font-bold uppercase tracking-wider">
                    Now
                  </span>
                )}
              </div>
              <span className="text-[10px] text-fg/40 shrink-0 tabular-nums">
                {w.tasks.length} task{w.tasks.length === 1 ? '' : 's'}
              </span>
            </div>
            <ul>
              {w.tasks.map((t) => (
                <MobileTimelineRow
                  key={t.id}
                  task={t}
                  isToday={sameDay(new Date(t.due_date!), today)}
                  isPast={new Date(t.due_date!) < today}
                  onOpen={() => onOpenTask(t)}
                  currentUserId={currentUserId}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function MobileTimelineRow({
  task,
  isToday,
  isPast,
  onOpen,
  currentUserId,
}: {
  task: CalendarTask;
  isToday: boolean;
  isPast: boolean;
  onOpen: () => void;
  currentUserId: string | null;
}) {
  const due = new Date(task.due_date!);
  const weekday = due.toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase();
  const day = due.getDate();
  const isOther = task.assignee_id && task.assignee_id !== currentUserId;
  const done = task.status === 'done';
  const priorityClass =
    task.priority === 'high'
      ? 'bg-red-500'
      : task.priority === 'medium'
        ? 'bg-amber-500'
        : 'bg-sky-500';

  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="w-full flex items-stretch gap-3 px-3 py-3 text-left active:bg-fg/[0.04] transition-colors"
      >
        <div
          className={`shrink-0 w-12 flex flex-col items-center justify-center rounded-lg ${
            isToday
              ? 'bg-gradient-to-br from-violet-500 to-pink-500 text-white'
              : isPast && !done
                ? 'bg-red-500/10 text-red-600 dark:text-red-300 border border-red-500/30'
                : 'bg-fg/5 text-fg/70 border border-fg/10'
          }`}
        >
          <span className="text-[9px] font-semibold uppercase tracking-wider opacity-80 leading-none pt-1">
            {weekday}
          </span>
          <span className="text-lg font-bold leading-tight tabular-nums">{day}</span>
        </div>
        <div className="flex-1 min-w-0 py-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${priorityClass}`} />
            <span
              className={`text-sm text-fg truncate flex-1 min-w-0 ${done ? 'line-through opacity-50' : ''}`}
            >
              {task.title}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-fg/50 min-w-0">
            <span className="truncate">{task.project_name}</span>
            {isOther && task.assignee_name && (
              <>
                <span className="text-fg/25">·</span>
                <span className="truncate">{task.assignee_name}</span>
              </>
            )}
          </div>
        </div>
      </button>
    </li>
  );
}
