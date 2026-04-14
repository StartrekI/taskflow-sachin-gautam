import { pool } from './db';
import { publishUser } from './events';
import { logger } from './logger';

export interface NotificationInput {
  user_id: string;
  type: string;
  title: string;
  body?: string | null;
  data?: Record<string, unknown>;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  data: Record<string, unknown>;
  read_at: string | null;
  snoozed_until: string | null;
  created_at: string;
}

export async function createNotification(
  n: NotificationInput
): Promise<NotificationRow | null> {
  try {
    const result = await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, data)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       ON CONFLICT DO NOTHING
       RETURNING *`,
      [n.user_id, n.type, n.title, n.body ?? null, JSON.stringify(n.data ?? {})]
    );
    const row = result.rows[0] ?? null;
    if (row) {
      publishUser(n.user_id, {
        type: 'notification.created',
        payload: { notification: row },
      });
    }
    return row;
  } catch (err) {
    logger.error({ err, notification: n }, 'failed to create notification');
    return null;
  }
}

// Safe to call on a timer — the unique DB index deduplicates.
export async function generateDueTodayNotifications(): Promise<number> {
  try {
    const result = await pool.query(
      `SELECT t.id AS task_id, t.title, t.assignee_id, t.project_id, p.name AS project_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       WHERE t.assignee_id IS NOT NULL
         AND t.status <> 'done'
         AND t.due_date = CURRENT_DATE`
    );
    let created = 0;
    const today = new Date().toISOString().slice(0, 10);
    for (const row of result.rows) {
      const n = await createNotification({
        user_id: row.assignee_id,
        type: 'task.due_today',
        title: 'Due today',
        body: `${row.title} is due today in ${row.project_name}`,
        data: {
          task_id: row.task_id,
          project_id: row.project_id,
          for_date: today,
        },
      });
      if (n) created += 1;
    }
    return created;
  } catch (err) {
    logger.error({ err }, 'failed due-today scan');
    return 0;
  }
}
