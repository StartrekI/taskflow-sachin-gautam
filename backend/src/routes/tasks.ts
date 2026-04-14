import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db';
import { requireAuth } from '../middleware/auth';
import { HttpError } from '../middleware/errors';
import { publish, publishUser } from '../events';
import { createNotification } from '../notifications';
import { isProjectMember } from '../lib/access';

const router = Router();
router.use(requireAuth);

const updateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(2000).optional().nullable(),
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  assignee_id: z.string().uuid().optional().nullable(),
  due_date: z
    .union([
      z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD'),
      z.literal(''),
      z.null(),
    ])
    .optional(),
});

router.patch('/:id', async (req, res, next) => {
  try {
    const body = updateSchema.parse(req.body);
    const result = await pool.query(
      `SELECT t.*, p.owner_id AS project_owner_id
       FROM tasks t JOIN projects p ON p.id = t.project_id
       WHERE t.id = $1`,
      [req.params.id]
    );
    if (!result.rowCount) throw new HttpError(404, 'not found');
    const task = result.rows[0];
    const userId = req.user!.user_id;
    const canEdit =
      task.project_owner_id === userId ||
      task.assignee_id === userId ||
      task.created_by === userId ||
      (await isProjectMember(task.project_id, userId));
    if (!canEdit) throw new HttpError(403, 'forbidden');

    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;
    const allowed = ['title', 'description', 'status', 'priority', 'assignee_id', 'due_date'] as const;
    for (const key of allowed) {
      if (body[key] !== undefined) {
        fields.push(`${key} = $${idx++}`);
        values.push(key === 'due_date' ? body[key] || null : body[key]);
      }
    }
    if (!fields.length) {
      delete task.project_owner_id;
      return res.json(task);
    }
    fields.push(`updated_at = NOW()`);
    values.push(req.params.id);
    await pool.query(
      `UPDATE tasks SET ${fields.join(', ')} WHERE id = $${idx}`,
      values
    );
    const updatedResult = await pool.query(
      `SELECT t.*, u.name AS assignee_name, u.email AS assignee_email
       FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.id = $1`,
      [req.params.id]
    );
    const updatedTask = updatedResult.rows[0];
    publish(updatedTask.project_id, { type: 'task.updated', payload: { task: updatedTask } });
    const previousAssignee = task.assignee_id as string | null;
    const nextAssignee = updatedTask.assignee_id as string | null;
    if (previousAssignee !== nextAssignee) {
      if (nextAssignee && nextAssignee !== userId) {
        publishUser(nextAssignee, {
          type: 'task.assigned',
          payload: { task: updatedTask, project_id: updatedTask.project_id },
        });
        const project = await pool.query('SELECT name FROM projects WHERE id = $1', [updatedTask.project_id]);
        void createNotification({
          user_id: nextAssignee,
          type: 'task.assigned',
          title: 'You were assigned a task',
          body: `${updatedTask.title} — in ${project.rows[0]?.name ?? 'a project'}`,
          data: { task_id: updatedTask.id, project_id: updatedTask.project_id },
        });
      }
      if (previousAssignee && previousAssignee !== userId) {
        publishUser(previousAssignee, {
          type: 'task.unassigned',
          payload: { task_id: updatedTask.id, project_id: updatedTask.project_id },
        });
      }
    }
    res.json(updatedTask);
  } catch (e) {
    next(e);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT t.created_by, t.project_id, p.owner_id AS project_owner_id
       FROM tasks t JOIN projects p ON p.id = t.project_id
       WHERE t.id = $1`,
      [req.params.id]
    );
    if (!result.rowCount) throw new HttpError(404, 'not found');
    const userId = req.user!.user_id;
    const { created_by, project_owner_id, project_id } = result.rows[0];
    if (created_by !== userId && project_owner_id !== userId) {
      throw new HttpError(403, 'forbidden');
    }
    await pool.query('DELETE FROM tasks WHERE id = $1', [req.params.id]);
    publish(project_id, { type: 'task.deleted', payload: { task_id: req.params.id } });
    res.status(204).send();
  } catch (e) {
    next(e);
  }
});

export default router;
