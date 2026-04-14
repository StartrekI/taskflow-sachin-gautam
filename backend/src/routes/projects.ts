import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db';
import { requireAuth } from '../middleware/auth';
import { HttpError } from '../middleware/errors';
import { addViewer, getViewers, publish, publishUser, removeViewer, subscribe } from '../events';
import { createNotification } from '../notifications';
import { assertProjectAccess } from '../lib/access';
import {
  ACTIVITY_LIMIT,
  DEFAULT_PAGE_SIZE,
  DELETED_COMMENT_BODY,
  MAX_PAGE_SIZE,
  SSE_HEARTBEAT_MS,
} from '../constants';

const router = Router();
router.use(requireAuth);

const createProjectSchema = z.object({
  name: z.string().min(1, 'is required').max(200),
  description: z.string().max(2000).optional().nullable(),
});

const updateProjectSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional().nullable(),
});

const dueDateSchema = z
  .union([
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD'),
    z.literal(''),
    z.null(),
  ])
  .optional();

const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'is required').max(200),
  description: z.string().max(2000).optional().nullable(),
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  assignee_id: z.string().uuid().optional().nullable(),
  due_date: dueDateSchema,
});

function parsePagination(query: Record<string, unknown>) {
  const page = Math.max(1, parseInt(String(query.page ?? '1'), 10) || 1);
  const limit = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, parseInt(String(query.limit ?? String(DEFAULT_PAGE_SIZE)), 10) || DEFAULT_PAGE_SIZE)
  );
  return { page, limit, offset: (page - 1) * limit };
}

// GET /projects — projects the user owns or is assigned tasks in
router.get('/', async (req, res, next) => {
  try {
    const userId = req.user!.user_id;
    const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>);

    const countResult = await pool.query(
      `SELECT COUNT(DISTINCT p.id)::int AS n
       FROM projects p
       LEFT JOIN tasks t ON t.project_id = p.id
       WHERE p.owner_id = $1 OR t.assignee_id = $1`,
      [userId]
    );
    const total = countResult.rows[0].n;

    // `next_due_date` and `max_priority_rank` are scoped to the caller's
    // assigned open tasks so "nearest deadline" / "highest priority" sorts
    // reflect what the signed-in user actually has to do in each project.
    const result = await pool.query(
      `SELECT DISTINCT p.*,
         (SELECT COUNT(*) FROM tasks WHERE project_id = p.id)                                AS task_count,
         (SELECT COUNT(*) FROM tasks WHERE project_id = p.id AND status <> 'done')           AS open_task_count,
         (SELECT COUNT(*) FROM tasks
            WHERE project_id = p.id AND assignee_id = $1 AND status <> 'done')               AS my_open_task_count,
         (SELECT COUNT(*) FROM tasks
            WHERE project_id = p.id AND assignee_id = $1)                                    AS my_task_count,
         (SELECT COUNT(*) FROM tasks
            WHERE project_id = p.id
              AND status <> 'done'
              AND due_date IS NOT NULL
              AND due_date < CURRENT_DATE)                                                   AS overdue_count,
         (SELECT COUNT(*) FROM tasks WHERE project_id = p.id AND status = 'todo')            AS todo_count,
         (SELECT COUNT(*) FROM tasks WHERE project_id = p.id AND status = 'in_progress')     AS in_progress_count,
         (SELECT COUNT(*) FROM tasks WHERE project_id = p.id AND status = 'done')            AS done_count,
         (SELECT MIN(due_date) FROM tasks
            WHERE project_id = p.id
              AND assignee_id = $1
              AND status <> 'done'
              AND due_date IS NOT NULL)                                                      AS next_due_date,
         (SELECT MAX(
            CASE priority WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 END
          ) FROM tasks
            WHERE project_id = p.id AND assignee_id = $1 AND status <> 'done')               AS max_priority_rank,
         (SELECT MAX(updated_at) FROM tasks WHERE project_id = p.id)                         AS last_task_activity,
         (
           SELECT jsonb_build_object(
             'id', t.id,
             'title', t.title,
             'due_date', t.due_date,
             'priority', t.priority
           )
           FROM tasks t
           WHERE t.project_id = p.id
             AND t.assignee_id = $1
             AND t.status <> 'done'
           ORDER BY (t.due_date IS NULL), t.due_date ASC,
                    CASE t.priority WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END DESC
           LIMIT 1
         )                                                                                    AS my_next_task,
         (
           SELECT ARRAY(
             SELECT DISTINCT person FROM (
               SELECT p.owner_id AS person
               UNION
               SELECT assignee_id FROM tasks
                WHERE project_id = p.id AND assignee_id IS NOT NULL
             ) m
           )
         )                                                                                    AS member_ids,
         (
           SELECT COALESCE(
             jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name) ORDER BY u.name),
             '[]'::jsonb
           )
           FROM users u
           WHERE u.id = p.owner_id
              OR u.id IN (
                   SELECT DISTINCT assignee_id FROM tasks
                   WHERE project_id = p.id AND assignee_id IS NOT NULL
                 )
         )                                                                                    AS members
       FROM projects p
       LEFT JOIN tasks t ON t.project_id = p.id
       WHERE p.owner_id = $1 OR t.assignee_id = $1
       ORDER BY p.created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );
    res.json({
      projects: result.rows.map((r) => {
        const rank = r.max_priority_rank ? Number(r.max_priority_rank) : null;
        const max_priority =
          rank === 3 ? 'high' : rank === 2 ? 'medium' : rank === 1 ? 'low' : null;
        return {
        ...r,
        task_count: Number(r.task_count),
        open_task_count: Number(r.open_task_count),
        my_open_task_count: Number(r.my_open_task_count),
        my_task_count: Number(r.my_task_count),
        overdue_count: Number(r.overdue_count),
        todo_count: Number(r.todo_count),
        in_progress_count: Number(r.in_progress_count),
        done_count: Number(r.done_count),
        next_due_date: r.next_due_date,
        max_priority,
        last_activity_at:
          r.last_task_activity && new Date(r.last_task_activity) > new Date(r.updated_at ?? r.created_at)
            ? r.last_task_activity
            : r.updated_at ?? r.created_at,
        member_ids: r.member_ids ?? [],
        members: r.members ?? [],
        my_next_task: r.my_next_task ?? null,
        };
      }),
      pagination: { page, limit, total, total_pages: Math.ceil(total / limit) },
    });
  } catch (e) {
    next(e);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const body = createProjectSchema.parse(req.body);
    const result = await pool.query(
      `INSERT INTO projects (name, description, owner_id)
       VALUES ($1, $2, $3) RETURNING *`,
      [body.name, body.description ?? null, req.user!.user_id]
    );
    res.status(201).json(result.rows[0]);
  } catch (e) {
    next(e);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const project = await assertProjectAccess(req.params.id, req.user!.user_id);
    const tasks = await pool.query(
      `SELECT t.*, u.name AS assignee_name, u.email AS assignee_email
       FROM tasks t
       LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.project_id = $1
       ORDER BY t.created_at DESC`,
      [req.params.id]
    );
    res.json({ ...project, tasks: tasks.rows });
  } catch (e) {
    next(e);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const body = updateProjectSchema.parse(req.body);
    const project = await pool.query('SELECT * FROM projects WHERE id = $1', [req.params.id]);
    if (!project.rowCount) throw new HttpError(404, 'not found');
    if (project.rows[0].owner_id !== req.user!.user_id) {
      throw new HttpError(403, 'forbidden');
    }

    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;
    if (body.name !== undefined) {
      fields.push(`name = $${idx++}`);
      values.push(body.name);
    }
    if (body.description !== undefined) {
      fields.push(`description = $${idx++}`);
      values.push(body.description);
    }
    if (!fields.length) return res.json(project.rows[0]);
    values.push(req.params.id);
    const result = await pool.query(
      `UPDATE projects SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    const updated = result.rows[0];
    publish(req.params.id, { type: 'project.updated', payload: { project: updated } });
    res.json(updated);
  } catch (e) {
    next(e);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const project = await pool.query('SELECT owner_id FROM projects WHERE id = $1', [req.params.id]);
    if (!project.rowCount) throw new HttpError(404, 'not found');
    if (project.rows[0].owner_id !== req.user!.user_id) {
      throw new HttpError(403, 'forbidden');
    }
    await pool.query('DELETE FROM projects WHERE id = $1', [req.params.id]);
    res.status(204).send();
  } catch (e) {
    next(e);
  }
});

// GET /projects/:id/activity — every comment across the project's tasks,
// newest first. Powers the "Discussion" panel on the project detail page.
router.get('/:id/activity', async (req, res, next) => {
  try {
    await assertProjectAccess(req.params.id, req.user!.user_id);
    const result = await pool.query(
      `SELECT c.*,
              u.name AS author_name,
              u.email AS author_email,
              t.id AS task_id,
              t.title AS task_title,
              t.status AS task_status
         FROM task_comments c
         JOIN users u ON u.id = c.author_id
         JOIN tasks t ON t.id = c.task_id
        WHERE t.project_id = $1
        ORDER BY c.created_at DESC
        LIMIT $2`,
      [req.params.id, ACTIVITY_LIMIT]
    );
    const presented = result.rows.map((r) =>
      r.deleted_at ? { ...r, body: DELETED_COMMENT_BODY } : r
    );
    res.json({ comments: presented });
  } catch (e) {
    next(e);
  }
});

router.get('/:id/collaborators', async (req, res, next) => {
  try {
    await assertProjectAccess(req.params.id, req.user!.user_id);
    const result = await pool.query(
      `WITH project_users AS (
         SELECT u.id, u.name, u.email,
                CASE WHEN u.id = (SELECT owner_id FROM projects WHERE id = $1) THEN 'owner'
                     ELSE 'member' END AS role,
                COALESCE((
                  SELECT COUNT(*)::int FROM tasks t
                  WHERE t.project_id = $1 AND t.assignee_id = u.id
                ), 0) AS task_count,
                COALESCE((
                  SELECT COUNT(*)::int FROM tasks t
                  WHERE t.project_id = $1 AND t.assignee_id = u.id AND t.status <> 'done'
                ), 0) AS open_task_count
         FROM users u
         WHERE u.id = (SELECT owner_id FROM projects WHERE id = $1)
            OR u.id IN (
                 SELECT DISTINCT assignee_id FROM tasks
                 WHERE project_id = $1 AND assignee_id IS NOT NULL
               )
       )
       SELECT * FROM project_users
       ORDER BY role = 'owner' DESC, name ASC`,
      [req.params.id]
    );
    res.json({ collaborators: result.rows });
  } catch (e) {
    next(e);
  }
});

router.get('/:id/stats', async (req, res, next) => {
  try {
    await assertProjectAccess(req.params.id, req.user!.user_id);

    const byStatus = await pool.query(
      `SELECT status, COUNT(*)::int AS count
       FROM tasks WHERE project_id = $1
       GROUP BY status`,
      [req.params.id]
    );
    const byAssignee = await pool.query(
      `SELECT COALESCE(u.id::text, 'unassigned') AS assignee_id,
              COALESCE(u.name, 'Unassigned')    AS assignee_name,
              COUNT(*)::int                     AS count
       FROM tasks t
       LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.project_id = $1
       GROUP BY u.id, u.name
       ORDER BY count DESC`,
      [req.params.id]
    );

    const statusCounts: Record<string, number> = { todo: 0, in_progress: 0, done: 0 };
    for (const row of byStatus.rows) statusCounts[row.status] = row.count;

    res.json({
      total: Object.values(statusCounts).reduce((a, b) => a + b, 0),
      by_status: statusCounts,
      by_assignee: byAssignee.rows,
    });
  } catch (e) {
    next(e);
  }
});

router.get('/:id/tasks', async (req, res, next) => {
  try {
    await assertProjectAccess(req.params.id, req.user!.user_id);
    const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>);

    const clauses: string[] = ['project_id = $1'];
    const values: unknown[] = [req.params.id];
    let i = 2;
    if (req.query.status) {
      clauses.push(`status = $${i++}`);
      values.push(req.query.status);
    }
    if (req.query.assignee) {
      clauses.push(`assignee_id = $${i++}`);
      values.push(req.query.assignee);
    }

    const countSql = `SELECT COUNT(*)::int AS n FROM tasks WHERE ${clauses.join(' AND ')}`;
    const countResult = await pool.query(countSql, values);
    const total = countResult.rows[0].n;

    values.push(limit, offset);
    const result = await pool.query(
      `SELECT * FROM tasks WHERE ${clauses.join(' AND ')}
       ORDER BY created_at DESC LIMIT $${i++} OFFSET $${i}`,
      values
    );
    res.json({
      tasks: result.rows,
      pagination: { page, limit, total, total_pages: Math.ceil(total / limit) },
    });
  } catch (e) {
    next(e);
  }
});

router.post('/:id/tasks', async (req, res, next) => {
  try {
    const body = createTaskSchema.parse(req.body);
    const userId = req.user!.user_id;
    await assertProjectAccess(req.params.id, userId);
    const inserted = await pool.query(
      `INSERT INTO tasks
         (title, description, status, priority, project_id, assignee_id, due_date, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        body.title,
        body.description ?? null,
        body.status ?? 'todo',
        body.priority ?? 'medium',
        req.params.id,
        body.assignee_id ?? null,
        body.due_date || null,
        userId,
      ]
    );
    const result = await pool.query(
      `SELECT t.*, u.name AS assignee_name, u.email AS assignee_email
       FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.id = $1`,
      [inserted.rows[0].id]
    );
    const task = result.rows[0];
    publish(req.params.id, { type: 'task.created', payload: { task } });
    if (task.assignee_id && task.assignee_id !== userId) {
      publishUser(task.assignee_id, {
        type: 'task.assigned',
        payload: { task, project_id: req.params.id },
      });
      const project = await pool.query('SELECT name FROM projects WHERE id = $1', [req.params.id]);
      void createNotification({
        user_id: task.assignee_id,
        type: 'task.assigned',
        title: 'You were assigned a task',
        body: `${task.title} — in ${project.rows[0]?.name ?? 'a project'}`,
        data: { task_id: task.id, project_id: req.params.id },
      });
    }
    res.status(201).json(task);
  } catch (e) {
    next(e);
  }
});

// SSE — stream project events (task.created, task.updated, task.deleted, project.updated)
router.get('/:id/events', async (req, res, next) => {
  try {
    const userId = req.user!.user_id;
    await assertProjectAccess(req.params.id, userId);

    const userRow = await pool.query('SELECT name FROM users WHERE id = $1', [userId]);
    const viewerName = userRow.rows[0]?.name ?? req.user!.email;

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // disable nginx/proxy buffering
    res.flushHeaders();

    // Initial hello so the client knows the connection is live.
    res.write(`event: hello\ndata: ${JSON.stringify({ connected: true, user_id: userId })}\n\n`);

    const unsubscribe = subscribe(req.params.id, (event) => {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    });

    // Seed this client with the current viewer list before registering them, then
    // register — which broadcasts an updated presence snapshot to everyone.
    res.write(
      `data: ${JSON.stringify({ type: 'presence', payload: { viewers: getViewers(req.params.id) } })}\n\n`
    );
    addViewer(req.params.id, { user_id: userId, name: viewerName });

    // Heartbeat keeps proxies from closing idle SSE streams.
    const heartbeat = setInterval(() => {
      res.write(`: ping\n\n`);
    }, SSE_HEARTBEAT_MS);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      clearInterval(heartbeat);
      unsubscribe();
      removeViewer(req.params.id, userId);
      res.end();
    };
    req.on('close', cleanup);
    req.on('error', cleanup);
  } catch (e) {
    next(e);
  }
});

export default router;
