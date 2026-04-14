import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { logger } from '../logger';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields?: Record<string, string>
  ) {
    super(message);
  }
}

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ error: 'not found' });
}

interface PgError {
  code?: string;
  constraint?: string;
  detail?: string;
  column?: string;
  message: string;
}

function isPgError(err: unknown): err is PgError {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code: unknown }).code === 'string' &&
    /^[A-Z0-9]{5}$/.test((err as { code: string }).code)
  );
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join('.') || '_';
      if (!fields[key]) fields[key] = issue.message;
    }
    return res.status(400).json({ error: 'validation failed', fields });
  }

  if (err instanceof HttpError) {
    const body: Record<string, unknown> = { error: err.message };
    if (err.fields) body.fields = err.fields;
    return res.status(err.status).json(body);
  }

  // body-parser JSON parse errors (and any other express error with a status)
  if (
    err &&
    typeof err === 'object' &&
    'type' in err &&
    (err as { type: unknown }).type === 'entity.parse.failed'
  ) {
    return res.status(400).json({ error: 'invalid JSON body' });
  }
  if (
    err &&
    typeof err === 'object' &&
    'type' in err &&
    (err as { type: unknown }).type === 'entity.too.large'
  ) {
    return res.status(413).json({ error: 'payload too large' });
  }

  // Postgres driver errors — turn expected data issues into 400s
  if (isPgError(err)) {
    switch (err.code) {
      case '22P02': // invalid_text_representation (bad UUID, bad enum)
      case '22007': // invalid_datetime_format
      case '22008': // datetime_field_overflow
        return res
          .status(400)
          .json({ error: 'validation failed', fields: { _: 'invalid value' } });
      case '23503': {
        // foreign_key_violation
        const field = err.constraint?.includes('assignee')
          ? 'assignee_id'
          : err.constraint?.includes('project')
            ? 'project_id'
            : '_';
        return res
          .status(400)
          .json({ error: 'validation failed', fields: { [field]: 'references a record that does not exist' } });
      }
      case '23505': {
        // unique_violation
        const field = err.constraint?.includes('email') ? 'email' : '_';
        return res
          .status(400)
          .json({ error: 'validation failed', fields: { [field]: 'is already in use' } });
      }
      case '23502': // not_null_violation
        return res
          .status(400)
          .json({ error: 'validation failed', fields: { [err.column || '_']: 'is required' } });
    }
  }

  logger.error({ err }, 'unhandled error');
  return res.status(500).json({ error: 'internal server error' });
}
