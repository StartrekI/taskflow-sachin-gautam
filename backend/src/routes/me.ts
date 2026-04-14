import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { pool } from '../db';
import { HttpError } from '../middleware/errors';
import { getAllPresence, publishUser, subscribePresenceBroadcast, subscribeUser } from '../events';
import { NOTIFICATIONS_LIMIT, SSE_HEARTBEAT_MS } from '../constants';

const router = Router();
router.use(requireAuth);

const notificationPatchSchema = z.object({
  read: z.boolean().optional(),
  snooze_until: z.union([z.string().datetime(), z.null()]).optional(),
});

// Returns projects, tasks, and users in one trip to feed the command palette.
router.get('/search', async (req, res, next) => {
  try {
    const userId = req.user!.user_id;
    const q = String(req.query.q ?? '').trim();
    if (!q) return res.json({ projects: [], tasks: [], users: [] });
    const pattern = `%${q.replace(/[%_]/g, '\\$&')}%`;
    const [projects, tasks, users] = await Promise.all([
      pool.query(
        `SELECT DISTINCT p.id, p.name, p.description, p.owner_id
         FROM projects p
         LEFT JOIN tasks t ON t.project_id = p.id
         WHERE (p.owner_id = $1 OR t.assignee_id = $1)
           AND (p.name ILIKE $2 OR COALESCE(p.description,'') ILIKE $2)
         ORDER BY p.name
         LIMIT 8`,
        [userId, pattern]
      ),
      pool.query(
        `SELECT t.id, t.title, t.description, t.status, t.priority, t.due_date,
                t.project_id, p.name AS project_name
         FROM tasks t
         JOIN projects p ON p.id = t.project_id
         WHERE (p.owner_id = $1 OR EXISTS (
                  SELECT 1 FROM tasks tx
                  WHERE tx.project_id = p.id AND tx.assignee_id = $1
                ))
           AND (t.title ILIKE $2 OR COALESCE(t.description,'') ILIKE $2)
         ORDER BY (t.assignee_id = $1) DESC, t.due_date NULLS LAST, t.created_at DESC
         LIMIT 12`,
        [userId, pattern]
      ),
      pool.query(
        `SELECT id, name, email FROM users
         WHERE name ILIKE $1 OR email ILIKE $1
         ORDER BY name
         LIMIT 6`,
        [pattern]
      ),
    ]);
    res.json({
      projects: projects.rows,
      tasks: tasks.rows,
      users: users.rows,
    });
  } catch (e) {
    next(e);
  }
});

router.get('/notifications', async (req, res, next) => {
  try {
    const userId = req.user!.user_id;
    const unreadOnly = req.query.unread === '1' || req.query.unread === 'true';
    const includeSnoozed = req.query.include_snoozed !== '0';
    const clauses: string[] = ['user_id = $1'];
    if (unreadOnly) clauses.push('read_at IS NULL');
    if (!includeSnoozed) clauses.push('(snoozed_until IS NULL OR snoozed_until <= NOW())');
    const result = await pool.query(
      `SELECT * FROM notifications
       WHERE ${clauses.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, NOTIFICATIONS_LIMIT]
    );
    const unreadCount = await pool.query(
      `SELECT COUNT(*)::int AS n FROM notifications
       WHERE user_id = $1 AND read_at IS NULL
         AND (snoozed_until IS NULL OR snoozed_until <= NOW())`,
      [userId]
    );
    res.json({
      notifications: result.rows,
      unread_count: unreadCount.rows[0].n,
    });
  } catch (e) {
    next(e);
  }
});

router.patch('/notifications/:id', async (req, res, next) => {
  try {
    const body = notificationPatchSchema.parse(req.body);
    const userId = req.user!.user_id;
    const existing = await pool.query(
      'SELECT * FROM notifications WHERE id = $1 AND user_id = $2',
      [req.params.id, userId]
    );
    if (!existing.rowCount) throw new HttpError(404, 'not found');

    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;
    if (body.read !== undefined) {
      fields.push(`read_at = $${idx++}`);
      values.push(body.read ? new Date().toISOString() : null);
    }
    if (body.snooze_until !== undefined) {
      fields.push(`snoozed_until = $${idx++}`);
      values.push(body.snooze_until);
    }
    if (!fields.length) return res.json(existing.rows[0]);
    values.push(req.params.id);
    const updated = await pool.query(
      `UPDATE notifications SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    publishUser(userId, {
      type: 'notification.updated',
      payload: { notification: updated.rows[0] },
    });
    res.json(updated.rows[0]);
  } catch (e) {
    next(e);
  }
});

router.post('/notifications/read_all', async (req, res, next) => {
  try {
    const userId = req.user!.user_id;
    await pool.query(
      'UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL',
      [userId]
    );
    res.status(204).send();
  } catch (e) {
    next(e);
  }
});

// Single trip — client just renders the bucketed shape.
router.get('/today', async (req, res, next) => {
  try {
    const userId = req.user!.user_id;
    const result = await pool.query(
      `SELECT t.*, p.name AS project_name, u.name AS assignee_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.status <> 'done'
         AND (t.assignee_id = $1 OR (t.created_by = $1 AND t.assignee_id IS NOT NULL AND t.assignee_id <> $1))
       ORDER BY
         (t.due_date IS NULL),
         t.due_date ASC,
         CASE t.priority WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END DESC`,
      [userId]
    );
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const week = new Date(today);
    week.setDate(week.getDate() + 7);
    const overdue: typeof result.rows = [];
    const dueToday: typeof result.rows = [];
    const thisWeek: typeof result.rows = [];
    const later: typeof result.rows = [];
    const noDueDate: typeof result.rows = [];
    const delegated: typeof result.rows = [];
    for (const row of result.rows) {
      // Rows the caller created but assigned to someone else go in their own
      // bucket so the user can track without clogging "my work" sections.
      if (row.assignee_id !== userId) {
        delegated.push(row);
        continue;
      }
      if (!row.due_date) {
        noDueDate.push(row);
        continue;
      }
      const due = new Date(row.due_date as string);
      due.setHours(0, 0, 0, 0);
      if (due < today) overdue.push(row);
      else if (due.getTime() === today.getTime()) dueToday.push(row);
      else if (due <= week) thisWeek.push(row);
      else later.push(row);
    }
    res.json({
      overdue,
      due_today: dueToday,
      this_week: thisWeek,
      later,
      no_due_date: noDueDate,
      delegated,
    });
  } catch (e) {
    next(e);
  }
});

// Enriched with project name so cross-project views can render context.
router.get('/tasks', async (req, res, next) => {
  try {
    const userId = req.user!.user_id;
    const result = await pool.query(
      `SELECT t.*,
              p.name AS project_name,
              p.owner_id AS project_owner_id,
              u.name AS assignee_name,
              u.email AS assignee_email
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.assignee_id = $1 OR p.owner_id = $1 OR t.created_by = $1
       ORDER BY t.due_date NULLS LAST, t.created_at DESC`,
      [userId]
    );
    res.json({ tasks: result.rows });
  } catch (e) {
    next(e);
  }
});

// Fans out presence changes so the Projects page doesn't need N sockets.
router.get('/events', async (req, res, next) => {
  try {
    const userId = req.user!.user_id;

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    res.write(`event: hello\ndata: ${JSON.stringify({ connected: true })}\n\n`);

    // Seed the client with the current presence snapshot so badges render
    // immediately on page load, without waiting for someone else to move.
    for (const entry of getAllPresence()) {
      res.write(
        `data: ${JSON.stringify({ type: 'project.presence', payload: entry })}\n\n`
      );
    }

    const unsubscribeUser = subscribeUser(userId, (event) => {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    });

    const unsubscribePresence = subscribePresenceBroadcast((entry) => {
      res.write(
        `data: ${JSON.stringify({ type: 'project.presence', payload: entry })}\n\n`
      );
    });

    const heartbeat = setInterval(() => {
      res.write(`: ping\n\n`);
    }, SSE_HEARTBEAT_MS);

    const cleanup = () => {
      clearInterval(heartbeat);
      unsubscribeUser();
      unsubscribePresence();
      res.end();
    };
    req.on('close', cleanup);
    req.on('error', cleanup);
  } catch (e) {
    next(e);
  }
});

export default router;
