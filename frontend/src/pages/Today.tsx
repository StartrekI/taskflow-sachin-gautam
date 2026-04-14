import { useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlarmClock,
  ArrowRight,
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  Circle,
  HelpCircle,
  PartyPopper,
  Share2,
  Sparkles,
  Sun,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Spinner from '../components/Spinner';
import { useApi } from '../hooks/useApi';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { Task, TaskPriority, PRIORITY_META } from '../types';

interface TodayTask extends Task {
  project_name: string;
  assignee_name?: string | null;
}

interface TodayResponse {
  overdue: TodayTask[];
  due_today: TodayTask[];
  this_week: TodayTask[];
  later: TodayTask[];
  no_due_date: TodayTask[];
  delegated: TodayTask[];
}

function greeting(name?: string) {
  const h = new Date().getHours();
  const timeOfDay = h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const first = name?.split(' ')[0];
  return first ? `${timeOfDay}, ${first}` : timeOfDay;
}

function formatDue(iso: string | null): string {
  if (!iso) return 'no date';
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cmp = new Date(iso);
  cmp.setHours(0, 0, 0, 0);
  const diffDays = Math.round((cmp.getTime() - today.getTime()) / 86400000);
  if (diffDays === 0) return 'today';
  if (diffDays === 1) return 'tomorrow';
  if (diffDays === -1) return 'yesterday';
  if (diffDays < 0) return `${-diffDays} days ago`;
  if (diffDays < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const PRIORITY_DOT: Record<TaskPriority, string> = {
  high: 'bg-red-500',
  medium: 'bg-amber-500',
  low: 'bg-sky-500',
};

export default function Today() {
  const { user } = useAuth();
  const { data, loading, error, refetch, setData } = useApi<TodayResponse>('/me/today');

  const counts = useMemo(() => {
    const o = data?.overdue.length ?? 0;
    const t = data?.due_today.length ?? 0;
    const w = data?.this_week.length ?? 0;
    const l = data?.later.length ?? 0;
    const n = data?.no_due_date.length ?? 0;
    const d = data?.delegated.length ?? 0;
    return {
      overdue: o,
      today: t,
      week: w,
      later: l,
      noDue: n,
      delegated: d,
      total: o + t + w + l + n + d,
    };
  }, [data]);

  const handleMarkDone = useCallback(
    async (task: TodayTask) => {
      // Optimistically remove from whichever bucket it sits in.
      setData((prev) => {
        if (!prev) return prev;
        return {
          overdue: prev.overdue.filter((x) => x.id !== task.id),
          due_today: prev.due_today.filter((x) => x.id !== task.id),
          this_week: prev.this_week.filter((x) => x.id !== task.id),
          later: prev.later.filter((x) => x.id !== task.id),
          no_due_date: prev.no_due_date.filter((x) => x.id !== task.id),
          delegated: prev.delegated.filter((x) => x.id !== task.id),
        };
      });
      try {
        await api(`/tasks/${task.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'done' }),
        });
      } catch {
        refetch();
      }
    },
    [setData, refetch]
  );

  const handleReschedule = useCallback(
    async (task: TodayTask, days: number) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      const newDate = d.toISOString().slice(0, 10);
      try {
        await api(`/tasks/${task.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ due_date: newDate }),
        });
        refetch();
      } catch {
        refetch();
      }
    },
    [refetch]
  );

  const userName = user?.name;

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-14">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8 sm:mb-10"
        >
          <div className="text-sm text-violet-600 dark:text-violet-300 font-medium mb-2 inline-flex items-center gap-1.5">
            <Sun className="w-4 h-4" />
            Today
          </div>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
            {greeting(userName)}
          </h1>
          <p className="text-fg/50 mt-2 max-w-xl text-sm sm:text-base">
            Your open tasks for the next seven days, grouped by urgency.
          </p>

          {counts.total > 0 && (
            <div className="mt-4 sm:mt-6 flex flex-wrap items-center gap-x-4 sm:gap-x-6 gap-y-2 text-sm">
              <Stat icon={<AlarmClock className="w-4 h-4 text-red-500" />} n={counts.overdue} label="overdue" tone="red" />
              <Stat icon={<Sparkles className="w-4 h-4 text-violet-500" />} n={counts.today} label="due today" tone="violet" />
              <Stat icon={<CalendarClock className="w-4 h-4 text-amber-500" />} n={counts.week} label="this week" tone="amber" />
            </div>
          )}
        </motion.div>

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Spinner />
          </div>
        ) : error ? (
          <div className="glass rounded-2xl p-6 text-red-600 dark:text-red-300">{error}</div>
        ) : !data || counts.total === 0 ? (
          <AllClearState />
        ) : (
          <div className="space-y-8">
            {data.overdue.length > 0 && (
              <Section
                title="Overdue"
                subtitle="Tasks past their due date. Action or reschedule."
                tone="red"
                icon={<AlarmClock className="w-4 h-4" />}
                tasks={data.overdue}
                onDone={handleMarkDone}
                onReschedule={handleReschedule}
              />
            )}
            {data.due_today.length > 0 && (
              <Section
                title="Due today"
                subtitle="Tasks scheduled to complete today."
                tone="violet"
                icon={<Sparkles className="w-4 h-4" />}
                tasks={data.due_today}
                onDone={handleMarkDone}
                onReschedule={handleReschedule}
              />
            )}
            {data.this_week.length > 0 && (
              <Section
                title="Later this week"
                subtitle="Scheduled for completion within the next 7 days."
                tone="amber"
                icon={<CalendarClock className="w-4 h-4" />}
                tasks={data.this_week}
                onDone={handleMarkDone}
                onReschedule={handleReschedule}
              />
            )}
            {data.later.length > 0 && (
              <Section
                title="Further out"
                subtitle="Due more than a week from now."
                tone="slate"
                icon={<CalendarRange className="w-4 h-4" />}
                tasks={data.later}
                onDone={handleMarkDone}
                onReschedule={handleReschedule}
              />
            )}
            {data.no_due_date.length > 0 && (
              <Section
                title="No due date"
                subtitle="Assigned to you without a scheduled due date."
                tone="slate"
                icon={<HelpCircle className="w-4 h-4" />}
                tasks={data.no_due_date}
                onDone={handleMarkDone}
                onReschedule={handleReschedule}
              />
            )}
            {data.delegated.length > 0 && (
              <Section
                title="Delegated"
                subtitle="Tasks you created and assigned to other team members."
                tone="violet"
                icon={<Share2 className="w-4 h-4" />}
                tasks={data.delegated}
                onDone={handleMarkDone}
                onReschedule={handleReschedule}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function Stat({
  icon,
  n,
  label,
  tone,
}: {
  icon: React.ReactNode;
  n: number;
  label: string;
  tone: 'red' | 'violet' | 'amber';
}) {
  const toneMap = {
    red: 'text-red-600 dark:text-red-300',
    violet: 'text-violet-600 dark:text-violet-300',
    amber: 'text-amber-700 dark:text-amber-300',
  };
  return (
    <span className="inline-flex items-center gap-2">
      {icon}
      <span className={`text-2xl font-bold tabular-nums ${toneMap[tone]}`}>{n}</span>
      <span className="text-fg/50">{label}</span>
    </span>
  );
}

function Section({
  title,
  subtitle,
  tone,
  icon,
  tasks,
  onDone,
  onReschedule,
}: {
  title: string;
  subtitle: string;
  tone: 'red' | 'violet' | 'amber' | 'slate';
  icon: React.ReactNode;
  tasks: TodayTask[];
  onDone: (t: TodayTask) => void;
  onReschedule: (t: TodayTask, days: number) => void;
}) {
  const toneMap = {
    red: 'from-red-500/20 to-rose-500/10 text-red-600 dark:text-red-300',
    violet: 'from-violet-500/20 to-fuchsia-500/10 text-violet-600 dark:text-violet-300',
    amber: 'from-amber-500/20 to-orange-500/10 text-amber-700 dark:text-amber-300',
    slate: 'from-fg/10 to-fg/5 text-fg/70',
  };
  const grouped = useMemo(() => {
    const m = new Map<string, { project_id: string; project_name: string; tasks: TodayTask[] }>();
    for (const t of tasks) {
      const g = m.get(t.project_id) ?? { project_id: t.project_id, project_name: t.project_name, tasks: [] };
      g.tasks.push(t);
      m.set(t.project_id, g);
    }
    return Array.from(m.values()).sort((a, b) => a.project_name.localeCompare(b.project_name));
  }, [tasks]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 mb-3">
        <div className={`self-start inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gradient-to-br ${toneMap[tone]} text-xs font-semibold uppercase tracking-[0.08em]`}>
          {icon}
          {title}
          <span className="text-fg/40">· {tasks.length}</span>
        </div>
        <p className="text-xs sm:text-sm text-fg/50">{subtitle}</p>
      </div>

      <div className="space-y-4">
        {grouped.map((g) => (
          <div
            key={g.project_id}
            className="rounded-2xl border border-fg/10 bg-fg/[0.02] overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-fg/5">
              <Link
                to={`/projects/${g.project_id}`}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-fg hover:text-violet-500 dark:hover:text-violet-300 transition-colors"
              >
                {g.project_name}
                <ArrowRight className="w-3.5 h-3.5 opacity-40" />
              </Link>
              <span className="text-[11px] text-fg/40">
                {g.tasks.length} task{g.tasks.length === 1 ? '' : 's'}
              </span>
            </div>
            <ul>
              {g.tasks.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  onDone={() => onDone(t)}
                  onReschedule={(days) => onReschedule(t, days)}
                />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </motion.section>
  );
}

function TaskRow({
  task,
  onDone,
  onReschedule,
}: {
  task: TodayTask;
  onDone: () => void;
  onReschedule: (days: number) => void;
}) {
  return (
    <li className="flex items-start gap-3 px-3 sm:px-4 py-2.5 border-b border-fg/5 last:border-b-0 group hover:bg-fg/[0.02] transition-colors">
      <button
        type="button"
        onClick={onDone}
        className="shrink-0 text-fg/30 hover:text-emerald-500 active:text-emerald-500 transition-colors mt-0.5"
        title="Mark done"
        aria-label="mark done"
      >
        <Circle className="w-5 h-5 sm:group-hover:hidden" />
        <CheckCircle2 className="w-5 h-5 hidden sm:group-hover:block" />
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${PRIORITY_DOT[task.priority]}`} />
          <span className="text-sm text-fg truncate flex-1 min-w-0">{task.title}</span>
          <span
            className={`hidden sm:inline-flex shrink-0 items-center text-[10px] font-semibold uppercase tracking-[0.08em] px-1.5 py-0.5 rounded-full ${PRIORITY_META[task.priority].classes}`}
          >
            {task.priority}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-[11px] text-fg/50 min-w-0">
            <span className="tabular-nums">{formatDue(task.due_date)}</span>
            {task.assignee_name && (
              <>
                <span className="text-fg/25">·</span>
                <span className="truncate">→ {task.assignee_name}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
            <SmallBtn onClick={() => onReschedule(1)} title="Reschedule to tomorrow">+1d</SmallBtn>
            <SmallBtn onClick={() => onReschedule(7)} title="Reschedule to next week">+1w</SmallBtn>
          </div>
        </div>
      </div>
    </li>
  );
}

function SmallBtn({
  onClick,
  children,
  title,
}: {
  onClick: () => void;
  children: React.ReactNode;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="px-2 py-0.5 rounded-md text-[11px] font-medium text-fg/60 hover:text-fg bg-fg/5 hover:bg-fg/10 border border-fg/10 hover:border-fg/20 transition-colors"
    >
      {children}
    </button>
  );
}

function AllClearState() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="rounded-2xl border border-fg/10 bg-gradient-to-br from-emerald-500/5 via-fg/[0.02] to-violet-500/5 p-6 sm:p-10 text-center"
    >
      <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white mb-4 shadow-lg shadow-emerald-500/30">
        <PartyPopper className="w-7 h-7" />
      </div>
      <h2 className="text-2xl font-bold tracking-tight">All caught up</h2>
      <p className="text-fg/50 mt-2 max-w-md mx-auto">
        No pending or upcoming work assigned to you at this time.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
        <Link to="/" className="btn-secondary whitespace-nowrap">Browse projects</Link>
        <Link to="/calendar" className="btn-ghost whitespace-nowrap">Open calendar</Link>
      </div>
    </motion.div>
  );
}
