import { Router } from 'express';
import { pool } from '../db';
import { requireAuth } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

// Return all users so new teammates can be assigned without prior collaboration.
router.get('/', async (_req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email FROM users ORDER BY name`
    );
    res.json({ users: result.rows });
  } catch (e) {
    next(e);
  }
});

export default router;
