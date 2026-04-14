import express from 'express';
import cors from 'cors';
import { config } from './config';
import { logger } from './logger';
import { pool } from './db';
import { runMigrations } from './migrate';
import { seedIfEmpty } from './seed';
import authRouter from './routes/auth';
import projectsRouter from './routes/projects';
import tasksRouter from './routes/tasks';
import commentsRouter from './routes/comments';
import usersRouter from './routes/users';
import meRouter from './routes/me';
import { generateDueTodayNotifications } from './notifications';
import { DUE_TODAY_SWEEP_MS } from './constants';
import { errorHandler, notFound } from './middleware/errors';

async function main() {
  await runMigrations();
  if (config.seedOnStart) await seedIfEmpty();

  const app = express();
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  app.use('/auth', authRouter);
  app.use('/projects', projectsRouter);
  app.use('/tasks', tasksRouter);
  app.use('/tasks', commentsRouter);
  app.use('/users', usersRouter);
  app.use('/me', meRouter);

  app.use(notFound);
  app.use(errorHandler);

  const server = app.listen(config.port, () => {
    logger.info({ port: config.port }, 'TaskFlow API listening');
  });

  // Unique index on (user_id, type, task_id, for_date) dedupes across ticks,
  // so re-running the sweep is safe.
  const dueTodayTick = async () => {
    const n = await generateDueTodayNotifications();
    if (n > 0) logger.info({ created: n }, 'due-today notifications created');
  };
  void dueTodayTick();
  const dueTodayInterval = setInterval(dueTodayTick, DUE_TODAY_SWEEP_MS);
  dueTodayInterval.unref();

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'graceful shutdown');
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error({ err }, 'fatal startup error');
  process.exit(1);
});
