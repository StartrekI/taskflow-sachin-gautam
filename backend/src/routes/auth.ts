import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from '../db';
import { config } from '../config';
import { HttpError } from '../middleware/errors';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(1, 'is required').max(100),
  email: z.string().trim().toLowerCase().email('must be a valid email'),
  password: z.string().min(8, 'must be at least 8 characters').max(100),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('must be a valid email'),
  password: z.string().min(1, 'is required'),
});

function signToken(user: { id: string; email: string }) {
  const options: jwt.SignOptions = { expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'] };
  return jwt.sign(
    { user_id: user.id, email: user.email },
    config.jwtSecret,
    options
  );
}

router.post('/register', async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [body.email]);
    if (existing.rowCount) {
      throw new HttpError(400, 'validation failed', { email: 'is already in use' });
    }
    const hash = await bcrypt.hash(body.password, config.bcryptRounds);
    const result = await pool.query(
      `INSERT INTO users (name, email, password)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at`,
      [body.name, body.email, hash]
    );
    const user = result.rows[0];
    const token = signToken(user);
    res.status(201).json({
      token,
      user: { id: user.id, name: user.name, email: user.email },
    });
  } catch (e) {
    next(e);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const result = await pool.query(
      'SELECT id, name, email, password FROM users WHERE email = $1',
      [body.email]
    );
    if (!result.rowCount) throw new HttpError(401, 'invalid credentials');
    const user = result.rows[0];
    const ok = await bcrypt.compare(body.password, user.password);
    if (!ok) throw new HttpError(401, 'invalid credentials');
    const token = signToken(user);
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email },
    });
  } catch (e) {
    next(e);
  }
});

export default router;
