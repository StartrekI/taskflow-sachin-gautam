import { motion } from 'framer-motion';
import { CheckCircle2, CircleDot, Inbox, Users } from 'lucide-react';
import { ProjectStats, STATUS_META } from '../types';

interface ProjectStatsStripProps {
  stats: ProjectStats | null;
}

export default function ProjectStatsStrip({ stats }: ProjectStatsStripProps) {
  const items = [
    {
      label: 'Total tasks',
      value: stats?.total ?? 0,
      icon: <Inbox className="w-4 h-4" />,
      accent: 'text-fg/70',
    },
    {
      label: STATUS_META.todo.label,
      value: stats?.by_status.todo ?? 0,
      icon: <Inbox className="w-4 h-4" />,
      accent: 'text-fg/70',
    },
    {
      label: STATUS_META.in_progress.label,
      value: stats?.by_status.in_progress ?? 0,
      icon: <CircleDot className="w-4 h-4" />,
      accent: 'text-violet-600 dark:text-violet-300',
    },
    {
      label: STATUS_META.done.label,
      value: stats?.by_status.done ?? 0,
      icon: <CheckCircle2 className="w-4 h-4" />,
      accent: 'text-emerald-600 dark:text-emerald-300',
    },
    {
      label: 'Collaborators',
      value: stats?.by_assignee.filter((a) => a.assignee_id !== 'unassigned').length ?? 0,
      icon: <Users className="w-4 h-4" />,
      accent: 'text-cyan-600 dark:text-cyan-300',
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="grid grid-cols-2 sm:grid-cols-5 gap-3"
    >
      {items.map((it) => (
        <div key={it.label} className="glass rounded-xl px-4 py-3">
          <div className={`flex items-center gap-1.5 ${it.accent}`}>
            {it.icon}
            <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-fg/40">
              {it.label}
            </span>
          </div>
          <div className="text-2xl font-bold text-fg mt-1 tabular-nums">{it.value}</div>
        </div>
      ))}
    </motion.div>
  );
}
