import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AtSign,
  Bell,
  CheckCheck,
  Clock3,
  MessageSquare,
  UserRound,
  CalendarClock,
  MailOpen,
  MoonStar,
} from 'lucide-react';
import { api } from '../api/client';
import { useUserEvents, Notification, UserEvent } from '../hooks/useUserEvents';
import { timeShort as relative } from '../utils/time';

interface Payload {
  notifications: Notification[];
  unread_count: number;
}

const ICON_MAP: Record<string, React.ReactNode> = {
  'task.assigned': <UserRound className="w-4 h-4 text-violet-500" />,
  'task.due_today': <CalendarClock className="w-4 h-4 text-amber-500" />,
  'task.commented': <MessageSquare className="w-4 h-4 text-cyan-500" />,
  'task.mentioned': <AtSign className="w-4 h-4 text-pink-500" />,
};

function iconFor(n: Notification) {
  return ICON_MAP[n.type] ?? <Bell className="w-4 h-4 text-fg/60" />;
}

function linkFor(n: Notification): string | null {
  const projectId = n.data?.project_id as string | undefined;
  return projectId ? `/projects/${projectId}` : null;
}

export default function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const mergeNotification = useCallback((incoming: Notification) => {
    setItems((prev) => {
      const existing = prev.find((n) => n.id === incoming.id);
      if (existing) {
        return prev.map((n) => (n.id === incoming.id ? incoming : n));
      }
      return [incoming, ...prev].slice(0, 100);
    });
  }, []);

  const recomputeUnread = useCallback((list: Notification[]) => {
    const now = Date.now();
    const count = list.filter(
      (n) =>
        !n.read_at && (!n.snoozed_until || +new Date(n.snoozed_until) <= now)
    ).length;
    setUnread(count);
  }, []);

  useEffect(() => {
    recomputeUnread(items);
  }, [items, recomputeUnread]);

  const fetchList = useCallback(async () => {
    try {
      const res = await api<Payload>('/me/notifications');
      setItems(res.notifications);
      setUnread(res.unread_count);
      setLoaded(true);
    } catch {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useUserEvents({
    onEvent: useCallback(
      (event: UserEvent) => {
        if (event.type === 'notification.created' || event.type === 'notification.updated') {
          mergeNotification(event.payload.notification);
        }
      },
      [mergeNotification]
    ),
  });

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (buttonRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [open]);

  const computePos = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setPos({ top: rect.bottom + 8, right: window.innerWidth - rect.right });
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

  async function markRead(id: string, read: boolean) {
    const optimistic: Notification | undefined = items.find((n) => n.id === id);
    if (optimistic) {
      mergeNotification({
        ...optimistic,
        read_at: read ? new Date().toISOString() : null,
      });
    }
    try {
      const updated = await api<Notification>(`/me/notifications/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ read }),
      });
      mergeNotification(updated);
    } catch {
      fetchList();
    }
  }

  async function snoozeUntilTomorrow(id: string) {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    try {
      const updated = await api<Notification>(`/me/notifications/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ snooze_until: d.toISOString() }),
      });
      mergeNotification(updated);
    } catch {
      fetchList();
    }
  }

  async function markAllRead() {
    try {
      await api('/me/notifications/read_all', { method: 'POST' });
      setItems((prev) =>
        prev.map((n) => (n.read_at ? n : { ...n, read_at: new Date().toISOString() }))
      );
    } catch {
      fetchList();
    }
  }

  const visible = items.filter((n) => {
    if (!n.snoozed_until) return true;
    return +new Date(n.snoozed_until) <= Date.now();
  });

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative w-9 h-9 rounded-xl glass glass-hover flex items-center justify-center"
        aria-label="notifications"
        title="Notifications"
      >
        <Bell className="w-4 h-4 text-fg/70" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-br from-violet-500 to-pink-500 text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && pos &&
        createPortal(
          <AnimatePresence>
            <motion.div
              ref={panelRef}
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.15 }}
              style={{ position: 'fixed', top: pos.top, right: pos.right, width: 380, zIndex: 100 }}
              className="rounded-2xl bg-bg-card border border-fg/10 shadow-2xl shadow-black/30 overflow-hidden"
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-fg/10">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-fg/60" />
                  <span className="text-sm font-semibold text-fg">Notifications</span>
                  {unread > 0 && (
                    <span className="text-[10px] text-fg/50">{unread} unread</span>
                  )}
                </div>
                {unread > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="inline-flex items-center gap-1.5 text-xs text-fg/55 hover:text-fg"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Mark all read
                  </button>
                )}
              </div>

              <div className="max-h-[60vh] overflow-y-auto">
                {!loaded ? (
                  <div className="py-10 text-center text-xs text-fg/40">Loading…</div>
                ) : visible.length === 0 ? (
                  <div className="py-12 text-center">
                    <div className="w-10 h-10 rounded-full bg-fg/5 mx-auto mb-3 flex items-center justify-center">
                      <MailOpen className="w-4 h-4 text-fg/40" />
                    </div>
                    <div className="text-sm font-medium text-fg/70">All caught up</div>
                    <div className="text-xs text-fg/40 mt-1">
                      No notifications right now.
                    </div>
                  </div>
                ) : (
                  <ul>
                    {visible.map((n) => {
                      const isUnread = !n.read_at;
                      const href = linkFor(n);
                      const content = (
                        <div
                          className={`flex items-start gap-3 px-4 py-3 border-b border-fg/5 last:border-b-0 transition-colors ${
                            isUnread ? 'bg-violet-500/5' : 'hover:bg-fg/[0.03]'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-fg/5 flex items-center justify-center shrink-0 mt-0.5">
                            {iconFor(n)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-sm font-medium text-fg leading-tight truncate">
                                {n.title}
                              </div>
                              {isUnread && (
                                <span className="w-2 h-2 rounded-full bg-violet-500 shrink-0 mt-1.5" />
                              )}
                            </div>
                            {n.body && (
                              <div className="text-xs text-fg/55 leading-snug mt-0.5 line-clamp-2">
                                {n.body}
                              </div>
                            )}
                            <div className="flex items-center gap-3 mt-1.5 text-[10px] text-fg/40">
                              <span className="inline-flex items-center gap-1">
                                <Clock3 className="w-3 h-3" /> {relative(n.created_at)}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  markRead(n.id, isUnread);
                                }}
                                className="hover:text-fg transition-colors"
                              >
                                {isUnread ? 'Mark read' : 'Mark unread'}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  snoozeUntilTomorrow(n.id);
                                }}
                                className="inline-flex items-center gap-1 hover:text-fg transition-colors"
                                title="Snooze until tomorrow 9am"
                              >
                                <MoonStar className="w-3 h-3" /> Snooze
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                      return (
                        <li key={n.id}>
                          {href ? (
                            <Link
                              to={href}
                              onClick={() => {
                                if (isUnread) markRead(n.id, true);
                                setOpen(false);
                              }}
                              className="block"
                            >
                              {content}
                            </Link>
                          ) : (
                            content
                          )}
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
