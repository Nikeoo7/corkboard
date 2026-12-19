import { BOARD_KEY_PATTERN, type BoardAccessInfo } from '@corkboard/shared';
import { Router } from 'express';
import type { BoardStore } from '../boards/store.js';
import { rateLimit } from '../middleware/rate-limit.js';

interface BoardRoutesOptions {
  /** How many boards one address may create per hour. */
  createsPerHour?: number;
}

export function boardsRouter(store: BoardStore, { createsPerHour = 30 }: BoardRoutesOptions = {}) {
  const router = Router();

  // These answers contain secret keys, so no browser or proxy may keep a copy.
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  /** POST /api/boards: makes a new board and returns the keys of its edit link and view link. */
  router.post(
    '/',
    rateLimit({ windowMs: 60 * 60 * 1000, max: createsPerHour }),
    async (_req, res) => {
      res.status(201).json(await store.create());
    },
  );

  /** GET /api/boards/:key: what does this link allow? The web app asks before it opens the board. */
  router.get('/:key', async (req, res) => {
    const { key } = req.params;
    const access = BOARD_KEY_PATTERN.test(key) ? await store.resolve(key) : null;
    if (!access) {
      res.status(404).json({ error: { message: 'Board not found' } });
      return;
    }
    // Only the edit link holder is told the view link's key. A viewer cannot work their way up.
    const info: BoardAccessInfo =
      access.mode === 'edit' ? { mode: 'edit', viewKey: access.viewKey } : { mode: 'view' };
    res.json(info);
  });

  return router;
}
