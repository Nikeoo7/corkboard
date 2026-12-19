import type { RequestHandler } from 'express';

interface RateLimitOptions {
  /** The length of one window. */
  windowMs: number;
  /** How many requests one address may make per window. */
  max: number;
}

/**
 * Answers "429 Too Many Requests" when one address asks too often. It counts per address in the
 * server's memory (fine for one server; a bigger setup would share the counts, for example in Redis).
 * Behind a proxy every request seems to come from the proxy until TRUST_PROXY is set (see app.ts).
 */
export function rateLimit({ windowMs, max }: RateLimitOptions): RequestHandler {
  const windows = new Map<string, { count: number; resetAt: number }>();

  return (req, res, next) => {
    const now = Date.now();

    // Forget finished windows now and then, so the table cannot grow without end.
    if (windows.size > 1000) {
      for (const [address, window] of windows) if (window.resetAt <= now) windows.delete(address);
    }

    const address = req.ip ?? 'unknown';
    let window = windows.get(address);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + windowMs };
      windows.set(address, window);
    }
    window.count += 1;

    if (window.count > max) {
      res.set('Retry-After', String(Math.ceil((window.resetAt - now) / 1000)));
      res.status(429).json({ error: { message: 'Too many requests, try again later' } });
      return;
    }
    next();
  };
}
