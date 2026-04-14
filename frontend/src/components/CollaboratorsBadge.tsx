import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Crown, Radio, Users } from 'lucide-react';
import { api } from '../api/client';
import { Viewer } from '../hooks/useProjectEvents';
import { gradientFor, initialsOf } from '../utils/avatars';

interface Collaborator {
  id: string;
  name: string;
  email: string;
  role: 'owner' | 'member';
  task_count: number;
  open_task_count: number;
}

interface Props {
  projectId: string;
  viewers: Viewer[];
  currentUserId?: string | null;
}

export default function CollaboratorsBadge({ projectId, viewers, currentUserId }: Props) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Collaborator[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ collaborators: Collaborator[] }>(`/projects/${projectId}/collaborators`);
      setList(res.collaborators);
    } catch {
      setList([]);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (buttonRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [open]);

  const computePos = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setPos({ top: rect.bottom + 8, left: rect.left });
  }, []);

  useEffect(() => {
    if (!open) return;
    computePos();
    const h = () => computePos();
    window.addEventListener('resize', h);
    window.addEventListener('scroll', h, true);
    return () => {
      window.removeEventListener('resize', h);
      window.removeEventListener('scroll', h, true);
    };
  }, [open, computePos]);

  const liveSet = new Set(viewers.map((v) => v.user_id));
  const stack = (list ?? []).slice(0, 4);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-fg/5 hover:bg-fg/10 border border-fg/10 hover:border-fg/20 transition-colors"
        title="Collaborators"
        aria-haspopup="true"
        aria-expanded={open}
      >
        <div className="flex -space-x-1.5">
          {stack.length === 0 ? (
            <div className="w-6 h-6 rounded-full bg-fg/10 flex items-center justify-center">
              <Users className="w-3.5 h-3.5 text-fg/50" />
            </div>
          ) : (
            stack.map((c) => (
              <div
                key={c.id}
                className={`relative w-6 h-6 rounded-full bg-gradient-to-br ${gradientFor(c.id)} ring-2 ring-bg flex items-center justify-center text-[9px] font-bold text-white`}
                title={c.name}
              >
                {initialsOf(c.name)}
                {liveSet.has(c.id) && c.id !== currentUserId && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-bg" />
                )}
              </div>
            ))
          )}
        </div>
        <span className="text-[11px] font-medium text-fg/70">
          {list === null ? '…' : list.length}{' '}
          {list && list.length === 1 ? 'collaborator' : 'collaborators'}
        </span>
      </button>

      {open && pos &&
        createPortal(
          <AnimatePresence>
            <motion.div
              ref={popoverRef}
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.14 }}
              style={{ position: 'fixed', top: pos.top, left: pos.left, width: 320, zIndex: 100 }}
              className="rounded-2xl bg-bg-card border border-fg/10 shadow-2xl shadow-black/40 overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-fg/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-fg/60" />
                  <span className="text-sm font-semibold text-fg">People on this project</span>
                </div>
                {(list?.length ?? 0) > 0 && (
                  <span className="text-[10px] text-fg/45">{list?.length} total</span>
                )}
              </div>
              <div className="max-h-[60vh] overflow-y-auto py-1">
                {loading ? (
                  <div className="py-8 text-center text-xs text-fg/40">Loading…</div>
                ) : !list || list.length === 0 ? (
                  <div className="py-8 text-center">
                    <div className="text-sm text-fg/60 font-medium">No one here yet</div>
                    <div className="text-xs text-fg/40 mt-1">
                      Assign tasks to teammates to grow this list.
                    </div>
                  </div>
                ) : (
                  <ul>
                    {list.map((c) => {
                      const live = liveSet.has(c.id);
                      const isMe = c.id === currentUserId;
                      return (
                        <li key={c.id}>
                          <div className="flex items-center gap-3 px-4 py-2.5 hover:bg-fg/[0.03] transition-colors">
                            <div className="relative shrink-0">
                              <div
                                className={`w-9 h-9 rounded-xl bg-gradient-to-br ${gradientFor(c.id)} flex items-center justify-center text-xs font-bold text-white`}
                              >
                                {initialsOf(c.name)}
                              </div>
                              {live && !isMe && (
                                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-bg-card" />
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-sm font-medium text-fg truncate">
                                  {c.name}
                                  {isMe && <span className="text-fg/40 font-normal"> (you)</span>}
                                </span>
                                {c.role === 'owner' && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                    <Crown className="w-3 h-3" />
                                    Owner
                                  </span>
                                )}
                                {live && !isMe && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                                    <Radio className="w-3 h-3 animate-pulse" />
                                    Live
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-fg/45 truncate">{c.email}</div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-sm font-semibold text-fg tabular-nums">
                                {c.open_task_count}
                              </div>
                              <div className="text-[10px] text-fg/45">
                                of {c.task_count} open
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </motion.div>
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
