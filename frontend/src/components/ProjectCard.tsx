import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  FolderKanban,
  ArrowUpRight,
  Radio,
  AlarmClock,
  Moon,
  Users,
  Crown,
  Sparkles,
  ChevronRight,
} from 'lucide-react';
import { Project } from '../types';
import { Viewer } from '../hooks/useUserEvents';
import { gradientFor, initialsOf } from '../utils/avatars';
import { timeAgo } from '../utils/time';

const STALE_MS = 14 * 24 * 60 * 60 * 1000;
const NEW_MS = 14 * 24 * 60 * 60 * 1000;

const GRADIENTS = [
  'from-violet-500/25 via-fuchsia-500/15 to-pink-500/25',
  'from-cyan-500/25 via-sky-500/15 to-violet-500/25',
  'from-pink-500/25 via-rose-500/15 to-amber-500/25',
  'from-emerald-500/25 via-teal-500/15 to-cyan-500/25',
  'from-fuchsia-500/25 via-violet-500/15 to-indigo-500/25',
  'from-amber-500/25 via-orange-500/15 to-pink-500/25',
];

function formatDueShort(iso: string | null): { label: string; overdue: boolean } {
  if (!iso) return { label: 'no due date', overdue: false };
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cmp = new Date(iso);
  cmp.setHours(0, 0, 0, 0);
  const diff = Math.round((cmp.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return { label: 'today', overdue: false };
  if (diff === 1) return { label: 'tomorrow', overdue: false };
  if (diff === -1) return { label: 'yesterday', overdue: true };
  if (diff < 0) return { label: `${-diff}d overdue`, overdue: true };
  if (diff < 7) return { label: d.toLocaleDateString(undefined, { weekday: 'short' }), overdue: false };
  return { label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), overdue: false };
}

interface ProjectCardProps {
  project: Project;
  index: number;
  viewers?: Viewer[];
  currentUserId?: string | null;
}

export default function ProjectCard({
  project,
  index,
  viewers = [],
  currentUserId,
}: ProjectCardProps) {
  const liveCount = viewers.length;
  const total = project.task_count ?? 0;
  const todo = project.todo_count ?? 0;
  const inProgress = project.in_progress_count ?? 0;
  const done = project.done_count ?? 0;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const overdue = project.overdue_count ?? 0;
  const lastIso = project.last_activity_at ?? project.created_at;
  const stale = Date.now() - +new Date(lastIso) > STALE_MS;
  const isOwner = !!currentUserId && project.owner_id === currentUserId;
  const ageMs = Date.now() - +new Date(project.created_at);
  const isNew = ageMs < NEW_MS;
  const ageDays = Math.max(0, Math.floor(ageMs / 86400000));
  const myOpen = project.my_open_task_count ?? 0;
  const myTotal = project.my_task_count ?? 0;
  const myNext = project.my_next_task ?? null;
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 12 },
        visible: { opacity: 1, y: 0 },
      }}
    >
      <Link
        to={`/projects/${project.id}`}
        className="group block h-full relative rounded-2xl overflow-hidden glass glass-hover shadow-card flex flex-col"
      >
        <div
          className={`relative bg-gradient-to-br ${GRADIENTS[index % GRADIENTS.length]} px-5 py-5`}
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            {isOwner ? (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-200 bg-amber-500/20 border border-amber-500/30 backdrop-blur-sm"
                title="You own this project"
              >
                <Crown className="w-3 h-3" />
                Owner
              </span>
            ) : currentUserId ? (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider text-fg/65 bg-fg/10 border border-fg/15 backdrop-blur-sm"
                title="You're a collaborator on this project"
              >
                <Users className="w-3 h-3" />
                Member
              </span>
            ) : (
              <span />
            )}
            {liveCount > 0 && (
              <span
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-200 bg-emerald-500/20 border-emerald-500/30 backdrop-blur-sm shadow-sm"
                title={`Viewing now: ${viewers.map((v) => v.name).join(', ')}`}
              >
                <Radio className="w-3 h-3 animate-pulse" />
                Live · {liveCount}
              </span>
            )}
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/45 dark:bg-black/25 backdrop-blur-md border border-white/30 dark:border-white/10 flex items-center justify-center text-fg/85 shrink-0">
              <FolderKanban className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-start gap-2">
                <h3
                  className="text-base font-semibold text-fg leading-tight line-clamp-2 flex-1 min-w-0"
                  title={project.name}
                >
                  {project.name}
                </h3>
                <ArrowUpRight className="w-4 h-4 mt-0.5 text-fg/35 group-hover:text-fg group-hover:-translate-y-0.5 group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
              <p className="text-[13px] text-fg/55 line-clamp-2 leading-snug mt-1 min-h-[2.2rem]">
                {project.description || 'No description yet.'}
              </p>
            </div>
          </div>
        </div>

        {/* Body — progress, badges, footer on the neutral card surface. */}
        <div className="p-5 flex-1 flex flex-col">
          {myNext && (
            <div className="mb-3 -mx-1 px-3 py-2 rounded-xl bg-violet-500/8 border border-violet-500/20 flex items-center gap-2 group/cta">
              <span className="shrink-0 text-[9px] font-semibold uppercase tracking-[0.08em] text-violet-600 dark:text-violet-300">
                Your next
              </span>
              <span className="text-[13px] text-fg truncate flex-1 min-w-0" title={myNext.title}>
                {myNext.title}
              </span>
              {(() => {
                const due = formatDueShort(myNext.due_date);
                return (
                  <span
                    className={`shrink-0 text-[11px] font-medium ${
                      due.overdue
                        ? 'text-red-600 dark:text-red-300'
                        : 'text-fg/55'
                    }`}
                  >
                    {due.label}
                  </span>
                );
              })()}
              <ChevronRight className="w-3.5 h-3.5 text-fg/30 group-hover/cta:text-fg/60 group-hover/cta:translate-x-0.5 transition-all shrink-0" />
            </div>
          )}

          {total > 0 && (
            <div className="mb-4">
              <div className="flex items-center justify-between text-[11px] mb-1.5 gap-2">
                <div className="flex items-center gap-2.5 text-fg/55 min-w-0">
                  <StatDot color="bg-fg/30" count={todo} label="to do" />
                  <StatDot color="bg-violet-500" count={inProgress} label="active" />
                  <StatDot color="bg-emerald-500" count={done} label="done" />
                </div>
                <span className="font-semibold text-fg/70 tabular-nums shrink-0">
                  {percent}%
                </span>
              </div>
              <div
                className="h-1.5 rounded-full bg-fg/5 overflow-hidden flex"
                title={`${todo} to do · ${inProgress} in progress · ${done} done`}
              >
                {done > 0 && (
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-cyan-500 transition-all"
                    style={{ width: `${(done / total) * 100}%` }}
                  />
                )}
                {inProgress > 0 && (
                  <div
                    className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all"
                    style={{ width: `${(inProgress / total) * 100}%` }}
                  />
                )}
                {todo > 0 && (
                  <div
                    className="h-full bg-fg/20 transition-all"
                    style={{ width: `${(todo / total) * 100}%` }}
                  />
                )}
              </div>
            </div>
          )}

          {(overdue > 0 || stale || isNew || myOpen > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 mb-4">
              {overdue > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-500/10 text-red-600 dark:text-red-300 border border-red-500/25">
                  <AlarmClock className="w-3 h-3" />
                  {overdue} overdue
                </span>
              )}
              {isNew && !stale && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25"
                  title={`Created ${ageDays === 0 ? 'today' : ageDays + 'd ago'}`}
                >
                  <Sparkles className="w-3 h-3" />
                  {ageDays === 0
                    ? 'New today'
                    : ageDays === 1
                      ? 'Started yesterday'
                      : `Started ${ageDays}d ago`}
                </span>
              )}
              {stale && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-fg/5 text-fg/55 border border-fg/10">
                  <Moon className="w-3 h-3" />
                  Stale
                </span>
              )}
              {myOpen > 0 && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-violet-500/10 text-violet-600 dark:text-violet-300 border border-violet-500/25"
                  title={`${myOpen} of your ${myTotal} assigned tasks are still open`}
                >
                  You: {myOpen}/{myTotal} open
                </span>
              )}
            </div>
          )}

          <div className="mt-auto pt-3 border-t border-fg/[0.06] flex items-center justify-between text-xs gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-1.5 text-fg/60 shrink-0">
                <span className="font-semibold text-fg">{total}</span>
                <span className="text-fg/40">{total === 1 ? 'task' : 'tasks'}</span>
              </div>
              <AvatarStack members={project.members ?? []} />
            </div>
            <span className="text-fg/40 shrink-0">{timeAgo(lastIso)}</span>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

function StatDot({
  color,
  count,
  label,
}: {
  color: string;
  count: number;
  label: string;
}) {
  if (count === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-fg/30">
        <span className={`w-1.5 h-1.5 rounded-full ${color} opacity-40`} />
        <span className="tabular-nums">0</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1" title={`${count} ${label}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${color}`} />
      <span className="tabular-nums">{count}</span>
      <span className="hidden sm:inline text-fg/40">{label}</span>
    </span>
  );
}

function AvatarStack({ members }: { members: { id: string; name: string }[] }) {
  if (members.length === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-fg/40">
        <Users className="w-3 h-3" />
        <span>No collaborators</span>
      </span>
    );
  }
  const visible = members.slice(0, 3);
  const overflow = members.length - visible.length;
  const tooltip = members.map((m) => m.name).join(', ');
  return (
    <span
      className="inline-flex items-center gap-1.5 min-w-0"
      title={tooltip}
    >
      <span className="flex -space-x-1.5">
        {visible.map((m) => (
          <span
            key={m.id}
            className={`w-5 h-5 rounded-full bg-gradient-to-br ${gradientFor(m.id)} ring-2 ring-bg-card flex items-center justify-center text-[8px] font-bold text-white`}
          >
            {initialsOf(m.name)}
          </span>
        ))}
      </span>
      <span className="text-fg/55 truncate">
        {overflow > 0 ? `+${overflow}` : `${members.length}`}
      </span>
    </span>
  );
}
