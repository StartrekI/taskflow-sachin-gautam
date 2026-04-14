import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Search,
  CornerDownLeft,
  Hash,
  FolderKanban,
  CheckSquare,
  UserRound,
  Sun,
  CalendarDays,
  Sparkles,
  Sunrise,
  History,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';

interface SearchResult {
  projects: { id: string; name: string; description: string | null; owner_id: string }[];
  tasks: {
    id: string;
    title: string;
    description: string | null;
    status: string;
    priority: string;
    due_date: string | null;
    project_id: string;
    project_name: string;
  }[];
  users: { id: string; name: string; email: string }[];
}

interface PaletteItem {
  key: string;
  group: 'Actions' | 'Recent' | 'Projects' | 'Tasks' | 'People';
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  hint?: string;
  run: () => void;
}

const RECENT_KEY = 'tf_palette_recent_v1';
const MAX_RECENT = 6;

function readRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}
function pushRecent(q: string) {
  if (!q.trim()) return;
  const cur = readRecent().filter((x) => x.toLowerCase() !== q.toLowerCase());
  cur.unshift(q);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(cur.slice(0, MAX_RECENT)));
  } catch {
    /* ignore quota errors */
  }
}

const PRIORITY_DOT: Record<string, string> = {
  high: 'bg-red-500',
  medium: 'bg-amber-500',
  low: 'bg-sky-500',
};

export default function CommandPalette() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { toggle: toggleTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult>({ projects: [], tasks: [], users: [] });
  const [recent, setRecent] = useState<string[]>(readRecent);
  const [highlight, setHighlight] = useState(0);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Cmd/Ctrl+K toggles, Escape closes, 'tf:open-palette' event opens.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
      }
    };
    const onCustom = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('tf:open-palette', onCustom);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('tf:open-palette', onCustom);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setHighlight(0);
    setResults({ projects: [], tasks: [], users: [] });
    setRecent(readRecent());
    setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (!q) {
      setResults({ projects: [], tasks: [], users: [] });
      setLoading(false);
      return;
    }
    const handle = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await api<SearchResult>(`/me/search?q=${encodeURIComponent(q)}`);
        setResults(r);
      } catch {
        setResults({ projects: [], tasks: [], users: [] });
      } finally {
        setLoading(false);
      }
    }, 120);
    return () => clearTimeout(handle);
  }, [query, open]);

  const close = useCallback(() => setOpen(false), []);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim();
    const list: PaletteItem[] = [];

    const allActions: PaletteItem[] = [
      {
        key: 'go-today',
        group: 'Actions',
        icon: <Sunrise className="w-4 h-4 text-violet-500" />,
        title: 'Go to Today',
        subtitle: 'Your personal dashboard',
        run: () => {
          navigate('/today');
          close();
        },
      },
      {
        key: 'go-projects',
        group: 'Actions',
        icon: <FolderKanban className="w-4 h-4 text-violet-500" />,
        title: 'Go to Projects',
        subtitle: 'Workspace overview',
        run: () => {
          navigate('/');
          close();
        },
      },
      {
        key: 'go-calendar',
        group: 'Actions',
        icon: <CalendarDays className="w-4 h-4 text-violet-500" />,
        title: 'Go to Calendar',
        subtitle: 'Month and timeline views',
        run: () => {
          navigate('/calendar');
          close();
        },
      },
      {
        key: 'theme-toggle',
        group: 'Actions',
        icon: <Sun className="w-4 h-4 text-amber-500" />,
        title: 'Toggle theme',
        subtitle: 'Switch between light and dark',
        run: () => {
          toggleTheme();
          close();
        },
      },
      {
        key: 'logout',
        group: 'Actions',
        icon: <X className="w-4 h-4 text-fg/50" />,
        title: 'Sign out',
        subtitle: user?.email,
        run: () => {
          logout();
          close();
        },
      },
    ];
    const actions = allActions.filter(
      (a) => !q || a.title.toLowerCase().includes(q.toLowerCase())
    );
    list.push(...actions);

    if (!q) {
      // Recent searches — only when the input is empty.
      for (const r of recent) {
        list.push({
          key: `recent-${r}`,
          group: 'Recent',
          icon: <History className="w-4 h-4 text-fg/40" />,
          title: r,
          run: () => setQuery(r),
        });
      }
    } else {
      for (const p of results.projects) {
        list.push({
          key: `p-${p.id}`,
          group: 'Projects',
          icon: <FolderKanban className="w-4 h-4 text-violet-500" />,
          title: p.name,
          subtitle: p.description ?? 'Project',
          hint: 'Open',
          run: () => {
            pushRecent(q);
            navigate(`/projects/${p.id}`);
            close();
          },
        });
      }
      for (const t of results.tasks) {
        list.push({
          key: `t-${t.id}`,
          group: 'Tasks',
          icon: (
            <div className="flex items-center gap-1.5">
              <CheckSquare className="w-4 h-4 text-emerald-500" />
              <span className={`w-1.5 h-1.5 rounded-full ${PRIORITY_DOT[t.priority] ?? 'bg-fg/30'}`} />
            </div>
          ),
          title: t.title,
          subtitle: `${t.project_name} · ${t.status.replace('_', ' ')}${t.due_date ? ' · due ' + new Date(t.due_date).toLocaleDateString() : ''}`,
          hint: 'Open project',
          run: () => {
            pushRecent(q);
            navigate(`/projects/${t.project_id}`);
            close();
          },
        });
      }
      for (const u of results.users) {
        list.push({
          key: `u-${u.id}`,
          group: 'People',
          icon: <UserRound className="w-4 h-4 text-pink-500" />,
          title: u.name,
          subtitle: u.email,
          hint: 'Show projects',
          run: () => {
            pushRecent(q);
            navigate(
              `/?member=${encodeURIComponent(u.id)}&member_name=${encodeURIComponent(u.name)}`
            );
            close();
          },
        });
      }
      // No results hint
      if (
        !loading &&
        results.projects.length === 0 &&
        results.tasks.length === 0 &&
        results.users.length === 0 &&
        actions.length === 0
      ) {
        list.push({
          key: 'no-results',
          group: 'Actions',
          icon: <Hash className="w-4 h-4 text-fg/40" />,
          title: `No matches for "${q}"`,
          subtitle: 'Try a different keyword.',
          run: () => {},
        });
      }
    }
    return list;
  }, [query, results, recent, loading, user, navigate, close, logout, toggleTheme]);

  const grouped = useMemo(() => {
    const map = new Map<string, PaletteItem[]>();
    for (const it of items) {
      const arr = map.get(it.group) ?? [];
      arr.push(it);
      map.set(it.group, arr);
    }
    return Array.from(map.entries());
  }, [items]);

  useEffect(() => {
    if (highlight >= items.length) setHighlight(Math.max(0, items.length - 1));
  }, [items.length, highlight]);

  useEffect(() => {
    if (!open) return;
    const node = listRef.current?.querySelector<HTMLElement>(
      `[data-palette-idx="${highlight}"]`
    );
    node?.scrollIntoView({ block: 'nearest' });
  }, [highlight, open]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((h) => Math.min(items.length - 1, h + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(0, h - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = items[highlight];
      if (target) target.run();
    }
  };

  if (!open) return null;
  let runningIdx = -1;

  return createPortal(
    <AnimatePresence>
      <motion.div
        key="palette"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.12 }}
        className="fixed inset-0 z-[100] flex items-start justify-center pt-[6vh] sm:pt-[12vh] px-3 sm:px-4"
      >
        <div
          className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm"
          onClick={close}
        />

        <motion.div
          initial={{ opacity: 0, y: -10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-2xl rounded-2xl bg-bg-card border border-fg/10 shadow-2xl shadow-black/40 overflow-hidden"
        >
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/50 to-transparent" />

          <div className="flex items-center gap-3 px-4 py-3 border-b border-fg/10">
            <Search className="w-4 h-4 text-fg/40 shrink-0" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlight(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search or run a command…"
              className="flex-1 bg-transparent text-fg placeholder-fg/40 focus:outline-none text-sm"
            />
            {loading && (
              <span className="w-3 h-3 rounded-full border-2 border-fg/20 border-t-violet-500 animate-spin" />
            )}
            <kbd className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-fg/5 text-fg/50 border border-fg/10">
              ESC
            </kbd>
          </div>

          <div ref={listRef} className="max-h-[60vh] overflow-y-auto py-1">
            {grouped.length === 0 ? (
              <EmptyState query={query} />
            ) : (
              grouped.map(([group, list]) => (
                <div key={group} className="py-1">
                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg/40">
                    {group}
                  </div>
                  {list.map((it) => {
                    runningIdx += 1;
                    const idx = runningIdx;
                    const active = idx === highlight;
                    return (
                      <button
                        key={it.key}
                        type="button"
                        data-palette-idx={idx}
                        onMouseEnter={() => setHighlight(idx)}
                        onClick={() => it.run()}
                        className={`w-full flex items-center gap-3 px-3 py-2 text-left transition-colors ${
                          active ? 'bg-violet-500/15' : 'hover:bg-fg/[0.03]'
                        }`}
                      >
                        <span className="w-7 h-7 rounded-lg bg-fg/5 flex items-center justify-center shrink-0">
                          {it.icon}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm text-fg truncate leading-tight">
                            {it.title}
                          </span>
                          {it.subtitle && (
                            <span className="block text-[11px] text-fg/45 truncate leading-tight mt-0.5">
                              {it.subtitle}
                            </span>
                          )}
                        </span>
                        {active && (
                          <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-medium text-fg/55">
                            {it.hint ?? 'Open'}
                            <CornerDownLeft className="w-3 h-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <div className="hidden sm:flex items-center justify-between px-4 py-2 border-t border-fg/10 text-[10px] text-fg/45">
            <div className="flex items-center gap-3">
              <KeyHint k="↑↓">navigate</KeyHint>
              <KeyHint k="↵">open</KeyHint>
              <KeyHint k="esc">close</KeyHint>
            </div>
            <div className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-violet-500" />
              <span>TaskFlow command palette</span>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
}

function KeyHint({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      <kbd className="px-1 py-0.5 rounded bg-fg/5 border border-fg/10 text-fg/55 text-[9px] font-semibold">
        {k}
      </kbd>
      <span>{children}</span>
    </span>
  );
}

function EmptyState({ query }: { query: string }) {
  if (query.trim()) {
    return (
      <div className="py-10 text-center">
        <div className="text-sm text-fg/60 font-medium">No matches</div>
        <div className="text-xs text-fg/40 mt-1">
          Nothing matched "{query}". Try fewer words or a different keyword.
        </div>
      </div>
    );
  }
  return (
    <div className="py-10 text-center">
      <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 text-white mb-3">
        <Sparkles className="w-4 h-4" />
      </div>
      <div className="text-sm text-fg/70 font-medium">Search anything</div>
      <div className="text-xs text-fg/40 mt-1 max-w-xs mx-auto">
        Find a project, jump to a task, or run a command. Try{' '}
        <kbd className="px-1 py-0.5 rounded bg-fg/5 border border-fg/10 text-fg/60 text-[9px]">
          theme
        </kbd>{' '}
        or{' '}
        <kbd className="px-1 py-0.5 rounded bg-fg/5 border border-fg/10 text-fg/60 text-[9px]">
          today
        </kbd>
        .
      </div>
    </div>
  );
}

