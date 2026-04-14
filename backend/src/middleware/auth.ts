import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';

export interface AuthPayload {
  user_id: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  let token: string | undefined;

  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    token = header.slice(7);
  } else if (typeof req.query.token === 'string' && req.query.token.length > 0) {
    // EventSource can't set custom headers; JWT is self-contained so this is safe.
    token = req.query.token;
  }

  if (!token) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret) as AuthPayload & jwt.JwtPayload;
    req.user = { user_id: payload.user_id, email: payload.email };
    next();
  } catch {
    return res.status(401).json({ error: 'unauthorized' });
  }
}
