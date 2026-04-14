import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { ArrowLeft, Plus, Trash2, Edit3, Inbox, Radio } from 'lucide-react';
import Navbar from '../components/Navbar';
import Spinner from '../components/Spinner';
import TaskCard from '../components/TaskCard';
import TaskModal from '../components/TaskModal';
import KanbanColumn from '../components/KanbanColumn';
import FilterBar, { StatusFilter, AssigneeFilter } from '../components/FilterBar';
import ProjectFormModal from '../components/ProjectFormModal';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import ProjectStatsStrip from '../components/ProjectStatsStrip';
import { api, ApiError } from '../api/client';
import { Project, ProjectStats, Task, TaskStatus } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useProjectEvents, ProjectEvent, Viewer } from '../hooks/useProjectEvents';
import CollaboratorsBadge from '../components/CollaboratorsBadge';
import ProjectActivity from '../components/ProjectActivity';

const COLUMNS: TaskStatus[] = ['todo', 'in_progress', 'done'];

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [stats, setStats] = useState<ProjectStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterStatus, setFilterStatus] = useState<StatusFilter>('all');
  const [filterAssignee, setFilterAssignee] = useState<AssigneeFilter>('all');

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [initialStatus, setInitialStatus] = useState<TaskStatus>('todo');

  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);

  const [activeDragTask, setActiveDragTask] = useState<Task | null>(null);
  const [viewers, setViewers] = useState<Viewer[]>([]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const isOwner = project && user && project.owner_id === user.id;

  async function loadStats(projectId: string) {
    try {
      const s = await api<ProjectStats>(`/projects/${projectId}/stats`);
      setStats(s);
    } catch {
      /* stats are best-effort — the page still works without them */
    }
  }

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api<Project>(`/projects/${id}`);
        if (cancelled) return;
        setProject(res);
        setTasks(res.tasks || []);
        loadStats(res.id);
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Failed to load project');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const filteredTasks = useMemo(
    () =>
      tasks.filter((t) => {
        if (filterAssignee === 'mine' && t.assignee_id !== user?.id) return false;
        return true;
      }),
    [tasks, filterAssignee, user]
  );

  const visibleColumns = filterStatus === 'all' ? COLUMNS : COLUMNS.filter((c) => c === filterStatus);

  function openNewTask(status: TaskStatus) {
    setEditingTask(null);
    setInitialStatus(status);
    setTaskModalOpen(true);
  }

  function openEditTask(task: Task) {
    setEditingTask(task);
    setTaskModalOpen(true);
  }

  function handleTaskSaved(saved: Task) {
    setTasks((prev) => {
      const exists = prev.find((t) => t.id === saved.id);
      if (exists) return prev.map((t) => (t.id === saved.id ? saved : t));
      return [saved, ...prev];
    });
    if (project) loadStats(project.id);
  }

  function handleTaskDeleted(taskId: string) {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    if (project) loadStats(project.id);
  }

  async function handleStatusChange(task: Task, newStatus: TaskStatus) {
    if (task.status === newStatus) return;
    const prev = tasks;
    setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, status: newStatus } : t)));
    try {
      const updated = await api<Task>(`/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      setTasks((ts) => ts.map((t) => (t.id === updated.id ? updated : t)));
      if (project) loadStats(project.id);
    } catch (err) {
      setTasks(prev);
      setError(err instanceof ApiError ? err.message : 'Failed to update task');
      setTimeout(() => setError(null), 3000);
    }
  }

  async function handleDeleteProject() {
    if (!project) return;
    await api(`/projects/${project.id}`, { method: 'DELETE' });
    navigate('/');
  }

  function handleRealtimeEvent(event: ProjectEvent) {
    switch (event.type) {
      case 'task.created':
        setTasks((prev) =>
          prev.find((t) => t.id === event.payload.task.id)
            ? prev
            : [event.payload.task, ...prev]
        );
        break;
      case 'task.updated':
        setTasks((prev) => prev.map((t) => (t.id === event.payload.task.id ? event.payload.task : t)));
        break;
      case 'task.deleted':
        setTasks((prev) => prev.filter((t) => t.id !== event.payload.task_id));
        break;
      case 'project.updated':
        setProject((prev) => (prev ? { ...prev, ...event.payload.project } : prev));
        break;
      case 'presence':
        setViewers(event.payload.viewers);
        return; // presence changes don't affect stats
    }
    if (project) loadStats(project.id);
  }

  const otherViewers = useMemo(
    () => (user ? viewers.filter((v) => v.user_id !== user.id) : viewers),
    [viewers, user]
  );

  const liveState = useProjectEvents(project?.id ?? null, {
    onEvent: handleRealtimeEvent,
    enabled: !!project,
  });

  function handleDragStart(event: DragStartEvent) {
    const task = tasks.find((t) => t.id === event.active.id);
    if (task) setActiveDragTask(task);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDragTask(null);
    const { active, over } = event;
    if (!over) return;
    const task = tasks.find((t) => t.id === active.id);
    const targetStatus = over.id as TaskStatus;
    if (!task || !COLUMNS.includes(targetStatus) || task.status === targetStatus) return;
    handleStatusChange(task, targetStatus);
  }

  if (loading) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <div className="flex items-center justify-center py-24">
          <Spinner />
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <div className="max-w-7xl mx-auto px-4 py-24 text-center">
          <h2 className="text-2xl font-bold mb-2">Project not found</h2>
          <p className="text-fg/50 mb-6">
            {error || "It may have been deleted or you don't have access."}
          </p>
          <Link to="/" className="btn-secondary">
            <ArrowLeft className="w-4 h-4" /> Back to projects
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Navbar />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm text-fg/50 hover:text-fg transition-colors mb-6"
          >
            <ArrowLeft className="w-4 h-4" /> All projects
          </Link>

          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-3 mb-2">
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                  {project.name}
                </h1>
                <LiveBadge state={liveState} viewers={otherViewers} />
                <CollaboratorsBadge
                  projectId={project.id}
                  viewers={viewers}
                  currentUserId={user?.id}
                />
              </div>
              <p className="text-fg/50 max-w-2xl">
                {project.description || 'No description yet.'}
              </p>
            </div>
            {isOwner && (
              <div className="flex gap-2 shrink-0">
                <button onClick={() => setEditProjectOpen(true)} className="btn-secondary">
                  <Edit3 className="w-4 h-4" />
                  <span className="hidden sm:inline">Edit</span>
                </button>
                <button onClick={() => setDeleteProjectOpen(true)} className="btn-danger">
                  <Trash2 className="w-4 h-4" />
                  <span className="hidden sm:inline">Delete</span>
                </button>
              </div>
            )}
          </div>

          <div className="mb-8">
            <ProjectStatsStrip stats={stats} />
          </div>

          {error && (
            <motion.div
              initial={{ opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-5 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 text-sm"
            >
              {error}
            </motion.div>
          )}

          <div className="mb-6">
            <FilterBar
              status={filterStatus}
              assignee={filterAssignee}
              onStatusChange={setFilterStatus}
              onAssigneeChange={setFilterAssignee}
            />
          </div>

          <DndContext
            sensors={sensors}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <div
              className={`grid gap-5 ${
                visibleColumns.length === 1 ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-3'
              }`}
            >
              {visibleColumns.map((col) => (
                <KanbanColumn
                  key={col}
                  status={col}
                  tasks={filteredTasks.filter((t) => t.status === col)}
                  onAddTask={openNewTask}
                  onOpenTask={openEditTask}
                  onStatusChange={handleStatusChange}
                />
              ))}
            </div>

            <DragOverlay>
              {activeDragTask ? (
                <div className="w-[320px] rotate-2 opacity-95">
                  <TaskCard task={activeDragTask} onClick={() => {}} />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>

          {filteredTasks.length === 0 && tasks.length === 0 && (
            <div className="mt-8 glass rounded-2xl">
              <EmptyState
                icon={<Inbox className="w-7 h-7" />}
                title="No tasks yet"
                description="Break the work down. Add your first task to get started."
                action={
                  <button onClick={() => openNewTask('todo')} className="btn-primary">
                    <Plus className="w-4 h-4" />
                    Add a task
                  </button>
                }
              />
            </div>
          )}

          <div className="mt-10">
            <ProjectActivity
              projectId={project.id}
              onOpenTask={(taskId) => {
                const t = tasks.find((x) => x.id === taskId);
                if (t) openEditTask(t);
              }}
            />
          </div>
        </motion.div>
      </main>

      <TaskModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        projectId={project.id}
        task={editingTask}
        initialStatus={initialStatus}
        onSaved={handleTaskSaved}
        onDeleted={handleTaskDeleted}
      />

      <ProjectFormModal
        open={editProjectOpen}
        onClose={() => setEditProjectOpen(false)}
        project={project}
        onSaved={(p) => setProject(p)}
      />

      <ConfirmDialog
        open={deleteProjectOpen}
        onClose={() => setDeleteProjectOpen(false)}
        onConfirm={handleDeleteProject}
        title="Delete this project?"
        description="This will permanently delete the project and all of its tasks. This action cannot be undone."
        confirmLabel="Delete project"
      />
    </div>
  );
}

function LiveBadge({
  state,
  viewers,
}: {
  state: 'connecting' | 'open' | 'closed';
  viewers: Viewer[];
}) {
  // Only surface "Live" when someone else is actively viewing the project —
  // the user's own connection alone isn't interesting. When the socket is
  // dropped or reconnecting we still want to communicate that explicitly.
  if (state === 'closed') {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-[10px] font-semibold uppercase tracking-wider text-fg/40 bg-fg/5 border-fg/10"
        title="Realtime: Offline"
      >
        <Radio className="w-3 h-3" />
        Offline
      </span>
    );
  }
  if (state === 'connecting') {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-[10px] font-semibold uppercase tracking-wider text-amber-500 dark:text-amber-300 bg-amber-500/10 border-amber-500/20"
        title="Realtime: Connecting"
      >
        <Radio className="w-3 h-3" />
        Connecting
      </span>
    );
  }
  const names = viewers.map((v) => v.name).join(', ');
  const label = viewers.length > 0 ? `Live · ${viewers.length}` : 'Live';
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-[10px] font-semibold uppercase tracking-wider text-emerald-500 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/20"
      title={viewers.length > 0 ? `Viewing now: ${names}` : 'Realtime: connected'}
    >
      <Radio className="w-3 h-3 animate-pulse" />
      {label}
    </span>
  );
}
