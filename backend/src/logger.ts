import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'taskflow-api' },
  timestamp: pino.stdTimeFunctions.isoTime,
});
