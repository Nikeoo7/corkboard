import { Router } from 'express';

const router = Router();

/** GET /api/health: used by the web app, hosting platforms and tests to see if the server is up. */
router.get('/', (_req, res) => {
  res.json({ status: 'ok', uptimeSeconds: Math.round(process.uptime()) });
});

export default router;
