import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AtSign,
  ChevronDown,
  Filter as FilterIcon,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { useProjectEvents } from '../hooks/useProjectEvents';
import { gradientFor, initialsOf } from '../utils/avatars';
import { timeShort as relative } from '../utils/time';

export interface ActivityComment {
  id: string;
  task_id: string;
  task_title: string;
  task_status: string;
  author_id: string;
  author_name: string;
  author_email: string;
  body: string;
  mentions: string[];
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
}

interface Props {
  projectId: string;
  onOpenTask?: (taskId: string) => void;
}

type FeedFilter = 'all' | 'mentions';
const PAGE_SIZE = 20;

export default function ProjectActivity({ projectId, onOpenTask }: Props) {
  const { user } = useAuth();
  const [comments, setComments] = useState<ActivityComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [shown, setShown] = useState(PAGE_SIZE);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    api<{ comments: ActivityComment[] }>(`/projects/${projectId}/activity`)
      .then((r) => {
        if (mounted) setComments(r.comments);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [projectId]);

  useProjectEvents(projectId, {
    onEvent: useCallback((event) => {
      if (event.type === 'comment.created') {
        setComments((prev) => {
          if (prev.find((c) => c.id === event.payload.comment.id)) return prev;
          // The SSE comment lacks task_title/task_status; refetch tail in the
          // background to fill it in. For the optimistic insert we use the
          // body and stub the task fields so the UI doesn't tear.
          return [
            { ...(event.payload.comment as ActivityComment), task_title: 'Task', task_status: '' },
            ...prev,
          ];
        });
        // Backfill the missing task fields once.
        api<{ comments: ActivityComment[] }>(`/projects/${projectId}/activity`)
          .then((r) => setComments(r.comments))
          .catch(() => {});
      } else if (event.type === 'comment.updated') {
        setComments((prev) =>
          prev.map((c) =>
            c.id === event.payload.comment.id
              ? { ...c, ...event.payload.comment }
              : c
          )
        );
      } else if (event.type === 'comment.deleted') {
        setComments((prev) =>
          prev.map((c) =>
            c.id === event.payload.comment_id
              ? { ...c, body: '[removed]', deleted_at: new Date().toISOString() }
              : c
          )
        );
      }
    }, [projectId]),
  });

  const filtered = useMemo(() => {
    if (filter === 'all') return comments;
    return comments.filter((c) => user && c.mentions.includes(user.id));
  }, [comments, filter, user]);

  const visible = filtered.slice(0, shown);
  const remaining = filtered.length - visible.length;

  // Group by date label so the feed reads like a journal.
  const grouped = useMemo(() => {
    const groups: { label: string; items: ActivityComment[] }[] = [];
    let lastLabel = '';
    for (const c of visible) {
      const label = dayLabel(new Date(c.created_at));
      if (label !== lastLabel) {
        groups.push({ label, items: [] });
        lastLabel = label;
      }
      groups[groups.length - 1].items.push(c);
    }
    return groups;
  }, [visible]);

  return (
    <section className="rounded-2xl border border-fg/10 bg-fg/[0.02] overflow-hidden">
      <header className="flex items-center justify-between px-5 py-3 border-b border-fg/10">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-300 flex items-center justify-center">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-fg leading-tight">Discussion</h3>
            <p className="text-[11px] text-fg/45 leading-tight">
              Every comment across this project, newest first.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 rounded-full bg-fg/5 border border-fg/10 p-0.5">
          <FeedTab active={filter === 'all'} onClick={() => setFilter('all')} icon={<FilterIcon className="w-3 h-3" />}>
            All
          </FeedTab>
          <FeedTab active={filter === 'mentions'} onClick={() => setFilter('mentions')} icon={<AtSign className="w-3 h-3" />}>
            Mentions
          </FeedTab>
        </div>
      </header>

      {loading ? (
        <div className="py-10 text-center text-xs text-fg/40">Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center px-6">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 text-white mb-3">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="text-sm font-medium text-fg/70">
            {filter === 'mentions' ? 'No mentions yet' : 'No conversation yet'}
          </div>
          <div className="text-xs text-fg/40 mt-1 max-w-xs mx-auto">
            {filter === 'mentions'
              ? 'Comments where someone @-mentions you will appear here.'
              : 'Open any task and drop the first comment to get the team talking.'}
          </div>
        </div>
      ) : (
        <div className="divide-y divide-fg/5">
          <AnimatePresence initial={false}>
            {grouped.map((g) => (
              <div key={g.label}>
                <div className="px-5 py-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg/40 bg-fg/[0.02]">
                  {g.label}
                </div>
                {g.items.map((c) => (
                  <motion.div
                    key={c.id}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.14 }}
                  >
                    <ActivityRow
                      comment={c}
                      currentUserId={user?.id ?? null}
                      onOpenTask={onOpenTask}
                    />
                  </motion.div>
                ))}
              </div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {remaining > 0 && (
        <div className="px-5 py-3 border-t border-fg/10 text-center">
          <button
            type="button"
            onClick={() => setShown((s) => s + PAGE_SIZE)}
            className="inline-flex items-center gap-1.5 text-xs text-fg/55 hover:text-fg"
          >
            Show {Math.min(PAGE_SIZE, remaining)} more
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>
      )}
    </section>
  );
}

function ActivityRow({
  comment,
  currentUserId,
  onOpenTask,
}: {
  comment: ActivityComment;
  currentUserId: string | null;
  onOpenTask?: (taskId: string) => void;
}) {
  const mentionedMe = !!currentUserId && comment.mentions.includes(currentUserId);
  const deleted = !!comment.deleted_at;
  return (
    <div
      className={`flex items-start gap-3 px-5 py-3 transition-colors ${
        deleted ? 'opacity-60' : 'hover:bg-fg/[0.02]'
      } ${mentionedMe ? 'bg-violet-500/5' : ''}`}
    >
      <div
        className={`shrink-0 w-8 h-8 rounded-full bg-gradient-to-br ${gradientFor(comment.author_id)} flex items-center justify-center text-[11px] font-bold text-white`}
        title={comment.author_name}
      >
        {initialsOf(comment.author_name)}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-fg">{comment.author_name}</span>
          <span className="text-fg/40">commented on</span>
          <button
            type="button"
            onClick={() => onOpenTask?.(comment.task_id)}
            className="font-medium text-violet-600 dark:text-violet-300 hover:underline truncate"
            title={comment.task_title}
          >
            {comment.task_title}
          </button>
          <span className="text-fg/35">·</span>
          <span className="text-fg/40">{relative(comment.created_at)}</span>
          {comment.edited_at && !deleted && (
            <span className="text-fg/35 italic">edited</span>
          )}
          {mentionedMe && (
            <span className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold uppercase tracking-wider bg-violet-500/15 text-violet-600 dark:text-violet-300">
              <AtSign className="w-2.5 h-2.5" />
              you
            </span>
          )}
        </div>
        <p className="text-[13px] text-fg/85 leading-relaxed mt-0.5 whitespace-pre-wrap break-words line-clamp-4">
          {comment.body}
        </p>
      </div>
    </div>
  );
}

function FeedTab({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 px-2.5 h-7 rounded-full text-[11px] font-medium transition-all ${
        active ? 'bg-bg-card text-fg shadow-sm' : 'text-fg/55 hover:text-fg'
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

function dayLabel(d: Date): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  const diffDays = Math.round((today.getTime() - target.getTime()) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
