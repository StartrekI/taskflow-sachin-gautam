import { pool } from '../db';
import { HttpError } from '../middleware/errors';

// Don't reimplement this inline; routes should call the assertions below.
export async function isProjectMember(projectId: string, userId: string): Promise<boolean> {
  const member = await pool.query(
    'SELECT 1 FROM tasks WHERE project_id = $1 AND assignee_id = $2 LIMIT 1',
    [projectId, userId]
  );
  return (member.rowCount ?? 0) > 0;
}

export interface ProjectRow {
  id: string;
  name: string;
  description: string | null;
  owner_id: string;
  created_at: string;
}

// 404 if the project doesn't exist, 403 if caller isn't owner or member.
export async function assertProjectAccess(
  projectId: string,
  userId: string
): Promise<ProjectRow> {
  const result = await pool.query('SELECT * FROM projects WHERE id = $1', [projectId]);
  if (!result.rowCount) throw new HttpError(404, 'not found');
  const project = result.rows[0] as ProjectRow;
  if (project.owner_id === userId) return project;
  if (await isProjectMember(projectId, userId)) return project;
  throw new HttpError(403, 'forbidden');
}

export interface TaskContext {
  task: {
    id: string;
    title: string;
    project_id: string;
    assignee_id: string | null;
    created_by: string;
  };
  project: {
    id: string;
    name: string;
    owner_id: string;
  };
}

// Same rule as assertProjectAccess, but keyed by task id and returns both records.
export async function assertTaskAccess(taskId: string, userId: string): Promise<TaskContext> {
  const result = await pool.query(
    `SELECT t.id, t.title, t.project_id, t.assignee_id, t.created_by,
            p.id AS p_id, p.name AS p_name, p.owner_id AS p_owner
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
      WHERE t.id = $1`,
    [taskId]
  );
  if (!result.rowCount) throw new HttpError(404, 'task not found');
  const row = result.rows[0];
  if (row.p_owner !== userId && !(await isProjectMember(row.project_id, userId))) {
    throw new HttpError(403, 'forbidden');
  }
  return {
    task: {
      id: row.id,
      title: row.title,
      project_id: row.project_id,
      assignee_id: row.assignee_id,
      created_by: row.created_by,
    },
    project: {
      id: row.p_id,
      name: row.p_name,
      owner_id: row.p_owner,
    },
  };
}
