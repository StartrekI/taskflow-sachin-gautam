import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db';
import { requireAuth } from '../middleware/auth';
import { HttpError } from '../middleware/errors';
import { publish } from '../events';
import { createNotification } from '../notifications';
import { assertTaskAccess } from '../lib/access';
import { DELETED_COMMENT_BODY } from '../constants';

const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  body: z.string().trim().min(1, 'is required').max(4000),
  mention_ids: z.array(z.string().uuid()).max(20).optional(),
});

const updateSchema = z.object({
  body: z.string().trim().min(1, 'is required').max(4000),
  mention_ids: z.array(z.string().uuid()).max(20).optional(),
});

async function loadComment(commentId: string) {
  const result = await pool.query(
    `SELECT c.*, u.name AS author_name, u.email AS author_email
       FROM task_comments c
       JOIN users u ON u.id = c.author_id
      WHERE c.id = $1`,
    [commentId]
  );
  return result.rows[0] ?? null;
}

function presentComment(row: Record<string, unknown>) {
  // Soft-delete: hide body but keep the row so the thread stays coherent.
  if (row.deleted_at) {
    return { ...row, body: DELETED_COMMENT_BODY };
  }
  return row;
}

// GET /tasks/:taskId/comments — full thread, oldest first.
router.get('/:taskId/comments', async (req, res, next) => {
  try {
    await assertTaskAccess(req.params.taskId, req.user!.user_id);
    const result = await pool.query(
      `SELECT c.*, u.name AS author_name, u.email AS author_email
         FROM task_comments c
         JOIN users u ON u.id = c.author_id
        WHERE c.task_id = $1
        ORDER BY c.created_at ASC`,
      [req.params.taskId]
    );
    res.json({ comments: result.rows.map(presentComment) });
  } catch (e) {
    next(e);
  }
});

router.post('/:taskId/comments', async (req, res, next) => {
  try {
    const userId = req.user!.user_id;
    const { task, project } = await assertTaskAccess(req.params.taskId, userId);
    const body = createSchema.parse(req.body);
    const mentionIds = Array.from(new Set(body.mention_ids ?? []));

    const inserted = await pool.query(
      `INSERT INTO task_comments (task_id, author_id, body, mentions)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [task.id, userId, body.body, mentionIds]
    );
    const created = await loadComment(inserted.rows[0].id);

    publish(project.id, { type: 'comment.created', payload: { comment: created } });

    // Mention beats comment; author excluded; one notification per recipient.
    const mentioned = new Set(mentionIds.filter((id) => id !== userId));
    const stakeholders = new Set<string>(
      [task.assignee_id, task.created_by, project.owner_id]
        .filter((id): id is string => !!id)
    );
    stakeholders.delete(userId);
    for (const m of mentioned) stakeholders.delete(m);

    for (const mid of mentioned) {
      void createNotification({
        user_id: mid,
        type: 'task.mentioned',
        title: `${created.author_name} mentioned you`,
        body: `On "${task.title}" — in ${project.name}`,
        data: { task_id: task.id, project_id: project.id, comment_id: created.id },
      });
    }
    for (const sid of stakeholders) {
      void createNotification({
        user_id: sid,
        type: 'task.commented',
        title: `${created.author_name} commented`,
        body: `On "${task.title}" — in ${project.name}`,
        data: { task_id: task.id, project_id: project.id, comment_id: created.id },
      });
    }

    res.status(201).json(presentComment(created));
  } catch (e) {
    next(e);
  }
});

router.patch('/:taskId/comments/:commentId', async (req, res, next) => {
  try {
    const userId = req.user!.user_id;
    const { project } = await assertTaskAccess(req.params.taskId, userId);
    const body = updateSchema.parse(req.body);
    const existing = await loadComment(req.params.commentId);
    if (!existing || existing.task_id !== req.params.taskId) throw new HttpError(404, 'not found');
    if (existing.author_id !== userId) throw new HttpError(403, 'forbidden');
    if (existing.deleted_at) throw new HttpError(410, 'gone');

    const mentionIds = Array.from(new Set(body.mention_ids ?? existing.mentions ?? []));
    await pool.query(
      `UPDATE task_comments
          SET body = $1, mentions = $2, edited_at = NOW()
        WHERE id = $3`,
      [body.body, mentionIds, req.params.commentId]
    );
    const updated = await loadComment(req.params.commentId);
    publish(project.id, { type: 'comment.updated', payload: { comment: updated } });
    res.json(presentComment(updated));
  } catch (e) {
    next(e);
  }
});

router.delete('/:taskId/comments/:commentId', async (req, res, next) => {
  try {
    const userId = req.user!.user_id;
    const { project } = await assertTaskAccess(req.params.taskId, userId);
    const existing = await loadComment(req.params.commentId);
    if (!existing || existing.task_id !== req.params.taskId) throw new HttpError(404, 'not found');
    // Author OR project owner can delete.
    if (existing.author_id !== userId && project.owner_id !== userId) {
      throw new HttpError(403, 'forbidden');
    }
    if (existing.deleted_at) {
      // Already soft-deleted — idempotent.
      return res.status(204).send();
    }
    await pool.query(
      'UPDATE task_comments SET deleted_at = NOW() WHERE id = $1',
      [req.params.commentId]
    );
    publish(project.id, {
      type: 'comment.deleted',
      payload: { comment_id: req.params.commentId, task_id: req.params.taskId },
    });
    res.status(204).send();
  } catch (e) {
    next(e);
  }
});

export default router;
