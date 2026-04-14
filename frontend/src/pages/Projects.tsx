import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { FolderPlus, FolderKanban, Plus } from 'lucide-react';
import Navbar from '../components/Navbar';
import Spinner from '../components/Spinner';
import EmptyState from '../components/EmptyState';
import ProjectCard from '../components/ProjectCard';
import ProjectFormModal from '../components/ProjectFormModal';
import ProjectsToolbar, {
  RoleFilter,
  SortKey,
  ActivityFilter,
  ProgressFilter,
} from '../components/ProjectsToolbar';
import { useApi } from '../hooks/useApi';
import { useUserEvents, UserEvent, Viewer } from '../hooks/useUserEvents';
import { useAuth } from '../contexts/AuthContext';
import { Project, Pagination } from '../types';

const FILTER_STORAGE_KEY = 'tf_projects_filters_v1';
const STALE_MS = 14 * 24 * 60 * 60 * 1000;
const DUE_SOON_MS = 7 * 24 * 60 * 60 * 1000;

interface FilterState {
  q: string;
  role: RoleFilter;
  sort: SortKey;
  activity: ActivityFilter;
  progress: ProgressFilter;
  overdue: boolean;
  mine: boolean;
  live: boolean;
  priority: boolean;
  due_soon: boolean;
  hide_empty: boolean;
  member: string;
  member_name: string;
}

const DEFAULT_FILTERS: FilterState = {
  q: '',
  role: 'all',
  sort: 'newest',
  activity: 'all',
  progress: 'all',
  overdue: false,
  mine: false,
  live: false,
  priority: false,
  due_soon: false,
  hide_empty: false,
  member: '',
  member_name: '',
};

function parseBool(v: string | null): boolean {
  return v === '1' || v === 'true';
}

function readFromStorage(): Partial<FilterState> | null {
  try {
    const raw = localStorage.getItem(FILTER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<FilterState>) : null;
  } catch {
    return null;
  }
}

const PRIORITY_RANK: Record<string, number> = { high: 3, medium: 2, low: 1 };

function compareProjects(a: Project, b: Project, sort: SortKey): number {
  switch (sort) {
    case 'newest':
      return +new Date(b.created_at) - +new Date(a.created_at);
    case 'oldest':
      return +new Date(a.created_at) - +new Date(b.created_at);
    case 'name_asc':
      return a.name.localeCompare(b.name);
    case 'most_tasks':
      return (b.task_count ?? 0) - (a.task_count ?? 0);
    case 'most_open':
      return (b.open_task_count ?? 0) - (a.open_task_count ?? 0);
    case 'nearest_deadline': {
      // Projects with no open deadline sort to the bottom.
      const ad = a.next_due_date ? +new Date(a.next_due_date) : Infinity;
      const bd = b.next_due_date ? +new Date(b.next_due_date) : Infinity;
      return ad - bd;
    }
    case 'highest_priority': {
      const ap = a.max_priority ? PRIORITY_RANK[a.max_priority] : 0;
      const bp = b.max_priority ? PRIORITY_RANK[b.max_priority] : 0;
      if (ap !== bp) return bp - ap;
      // Tie-breaker: nearer deadline wins.
      const ad = a.next_due_date ? +new Date(a.next_due_date) : Infinity;
      const bd = b.next_due_date ? +new Date(b.next_due_date) : Infinity;
      return ad - bd;
    }
    case 'recently_active': {
      const aa = a.last_activity_at ?? a.created_at;
      const bb = b.last_activity_at ?? b.created_at;
      return +new Date(bb) - +new Date(aa);
    }
  }
}

interface ProjectsResponse {
  projects: Project[];
  pagination: Pagination;
}

export default function Projects() {
  const { data, error, loading, setData, refetch } = useApi<ProjectsResponse>('/projects');
  const { user } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [presence, setPresence] = useState<Record<string, Viewer[]>>({});

  const [searchParams, setSearchParams] = useSearchParams();

  // Seed the URL once on first mount if it's empty but localStorage has a
  // remembered view — gives users their last session back while keeping the
  // URL as the single source of truth once they start interacting. The
  // `member` filter is intentionally excluded from the seed: it's a
  // transient "look at someone else's projects" jump from the palette and
  // shouldn't survive a page refresh.
  useEffect(() => {
    if ([...searchParams.keys()].length > 0) return;
    const stored = readFromStorage();
    if (!stored) return;
    const seeded = new URLSearchParams();
    Object.entries(stored).forEach(([k, v]) => {
      if (k === 'member' || k === 'member_name') return;
      if (v === undefined || v === null || v === '' || v === false) return;
      seeded.set(k, String(v));
    });
    if ([...seeded.keys()].length > 0) setSearchParams(seeded, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filters: FilterState = {
    q: searchParams.get('q') ?? DEFAULT_FILTERS.q,
    role: (searchParams.get('role') as RoleFilter) || DEFAULT_FILTERS.role,
    sort: (searchParams.get('sort') as SortKey) || DEFAULT_FILTERS.sort,
    activity: (searchParams.get('activity') as ActivityFilter) || DEFAULT_FILTERS.activity,
    progress: (searchParams.get('progress') as ProgressFilter) || DEFAULT_FILTERS.progress,
    overdue: parseBool(searchParams.get('overdue')),
    mine: parseBool(searchParams.get('mine')),
    live: parseBool(searchParams.get('live')),
    priority: parseBool(searchParams.get('priority')),
    due_soon: parseBool(searchParams.get('due_soon')),
    hide_empty: parseBool(searchParams.get('hide_empty')),
    member: searchParams.get('member') ?? DEFAULT_FILTERS.member,
    member_name: searchParams.get('member_name') ?? DEFAULT_FILTERS.member_name,
  };

  const updateFilter = useCallback(
    <K extends keyof FilterState>(key: K, value: FilterState[K]) => {
      const next = new URLSearchParams(searchParams);
      const isDefault =
        value === DEFAULT_FILTERS[key] ||
        value === '' ||
        value === false ||
        value === undefined;
      if (isDefault) next.delete(key);
      else next.set(key, String(value));
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  // Mirror every URL change into localStorage so the next visit/tab reloads
  // with the same view. `member` / `member_name` are deliberately excluded —
  // they're a transient "show me X's projects" jump, not a saved preference.
  useEffect(() => {
    try {
      const { member: _m, member_name: _mn, ...persistable } = filters;
      void _m;
      void _mn;
      localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(persistable));
    } catch {
      /* storage disabled — fall through */
    }
  }, [filters.q, filters.role, filters.sort, filters.activity, filters.progress,
      filters.overdue, filters.mine, filters.live, filters.priority,
      filters.due_soon, filters.hide_empty]);

  const resetFilters = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  function handleCreated(project: Project) {
    setData(
      data
        ? { ...data, projects: [project, ...data.projects] }
        : { projects: [project], pagination: { page: 1, limit: 20, total: 1, total_pages: 1 } }
    );
  }

  const handleUserEvent = useCallback(
    (event: UserEvent) => {
      if (event.type === 'task.assigned' || event.type === 'task.unassigned') {
        refetch();
      } else if (event.type === 'project.presence') {
        setPresence((prev) => ({
          ...prev,
          [event.payload.project_id]: event.payload.viewers,
        }));
      }
    },
    [refetch]
  );

  useUserEvents({ onEvent: handleUserEvent });

  const projects = data?.projects ?? [];

  const visibleProjects = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    const now = Date.now();
    const filtered = projects.filter((p) => {
      if (filters.role === 'owned' && (!user || p.owner_id !== user.id)) return false;
      if (filters.role === 'shared' && user && p.owner_id === user.id) return false;
      if (q) {
        const inName = p.name.toLowerCase().includes(q);
        const inDesc = (p.description ?? '').toLowerCase().includes(q);
        if (!inName && !inDesc) return false;
      }
      if (filters.activity !== 'all') {
        const last = p.last_activity_at ?? p.created_at;
        const isStale = now - +new Date(last) > STALE_MS;
        if (filters.activity === 'active' && isStale) return false;
        if (filters.activity === 'stale' && !isStale) return false;
      }
      if (filters.progress !== 'all') {
        const total = p.task_count ?? 0;
        const done = p.done_count ?? 0;
        if (filters.progress === 'not_started' && !(total === 0 || done === 0)) return false;
        if (filters.progress === 'in_progress' && !(total > 0 && done > 0 && done < total)) return false;
        if (filters.progress === 'completed' && !(total > 0 && done === total)) return false;
      }
      if (filters.overdue && !((p.overdue_count ?? 0) > 0)) return false;
      if (filters.mine && !((p.my_open_task_count ?? 0) > 0)) return false;
      if (filters.live) {
        const others = (presence[p.id] ?? []).filter(
          (v) => !user || v.user_id !== user.id
        );
        if (others.length === 0) return false;
      }
      if (filters.priority && p.max_priority !== 'high') return false;
      if (filters.due_soon) {
        if (!p.next_due_date) return false;
        const diff = +new Date(p.next_due_date) - now;
        if (diff < 0 || diff > DUE_SOON_MS) return false;
      }
      if (filters.hide_empty && (p.task_count ?? 0) === 0) return false;
      if (filters.member) {
        const memberIds = p.member_ids ?? [];
        if (!memberIds.includes(filters.member)) return false;
      }
      return true;
    });
    return [...filtered].sort((a, b) => compareProjects(a, b, filters.sort));
  }, [projects, filters, user, presence]);

  const isFiltered = useMemo(() => {
    return (Object.keys(DEFAULT_FILTERS) as (keyof FilterState)[]).some(
      (k) => filters[k] !== DEFAULT_FILTERS[k]
    );
  }, [filters]);

  return (
    <div className="min-h-screen">
      <Navbar />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-10"
        >
          <div>
            <div className="text-sm text-violet-600 dark:text-violet-300 font-medium mb-2">Workspace</div>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight">Projects</h1>
            <p className="text-fg/50 mt-2 max-w-xl">
              Active projects across your teams. Select one to view tasks and ongoing work.
            </p>
          </div>
          <button onClick={() => setModalOpen(true)} className="btn-primary">
            <Plus className="w-4 h-4" />
            New project
          </button>
        </motion.div>

        {error && (
          <div className="mb-6 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 text-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Spinner />
          </div>
        ) : projects.length === 0 ? (
          <div className="glass rounded-2xl">
            <EmptyState
              icon={<FolderKanban className="w-7 h-7" />}
              title="No projects yet"
              description="Create your first project to start organizing your tasks and collaborating with your team."
              action={
                <button onClick={() => setModalOpen(true)} className="btn-primary">
                  <FolderPlus className="w-4 h-4" />
                  Create your first project
                </button>
              }
            />
          </div>
        ) : (
          <>
            {filters.member && (
              <div className="mb-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-violet-500/10 border border-violet-400/30 text-xs">
                <span className="text-fg/60">Filtered by person:</span>
                <span className="font-semibold text-fg">
                  {filters.member_name || 'Selected user'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchParams(
                      (current) => {
                        const next = new URLSearchParams(current);
                        next.delete('member');
                        next.delete('member_name');
                        return next;
                      },
                      { replace: true }
                    );
                  }}
                  className="text-fg/40 hover:text-fg"
                  title="Clear person filter"
                >
                  ×
                </button>
              </div>
            )}
            <ProjectsToolbar
              query={filters.q}
              onQueryChange={(v) => updateFilter('q', v)}
              role={filters.role}
              onRoleChange={(v) => updateFilter('role', v)}
              sort={filters.sort}
              onSortChange={(v) => updateFilter('sort', v)}
              activity={filters.activity}
              onActivityChange={(v) => updateFilter('activity', v)}
              progress={filters.progress}
              onProgressChange={(v) => updateFilter('progress', v)}
              hasOverdue={filters.overdue}
              onHasOverdueChange={(v) => updateFilter('overdue', v)}
              myWorkOnly={filters.mine}
              onMyWorkOnlyChange={(v) => updateFilter('mine', v)}
              liveOnly={filters.live}
              onLiveOnlyChange={(v) => updateFilter('live', v)}
              highPriorityOnly={filters.priority}
              onHighPriorityOnlyChange={(v) => updateFilter('priority', v)}
              dueSoonOnly={filters.due_soon}
              onDueSoonOnlyChange={(v) => updateFilter('due_soon', v)}
              hideEmpty={filters.hide_empty}
              onHideEmptyChange={(v) => updateFilter('hide_empty', v)}
              onReset={resetFilters}
              isFiltered={isFiltered}
              totalCount={projects.length}
              visibleCount={visibleProjects.length}
            />
            {visibleProjects.length === 0 ? (
              <div className="glass rounded-2xl">
                <EmptyState
                  icon={<FolderKanban className="w-7 h-7" />}
                  title="No projects match"
                  description="Nothing fits the current filters — try loosening them or clearing everything."
                  action={
                    isFiltered && (
                      <button onClick={resetFilters} className="btn-secondary">
                        Clear filters
                      </button>
                    )
                  }
                />
              </div>
            ) : (
              <motion.div
                initial="hidden"
                animate="visible"
                variants={{
                  hidden: {},
                  visible: { transition: { staggerChildren: 0.05 } },
                }}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
              >
                {visibleProjects.map((p, i) => {
                  const others = (presence[p.id] ?? []).filter(
                    (v) => !user || v.user_id !== user.id
                  );
                  return (
                    <ProjectCard
                      key={p.id}
                      project={p}
                      index={i}
                      viewers={others}
                      currentUserId={user?.id}
                    />
                  );
                })}
              </motion.div>
            )}
          </>
        )}
      </main>

      <ProjectFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={handleCreated}
      />
    </div>
  );
}
