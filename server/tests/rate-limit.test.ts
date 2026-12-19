import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rateLimit } from '../src/middleware/rate-limit';

function appWithLimit(max: number, windowMs = 60_000) {
  const app = express();
  app.use(rateLimit({ windowMs, max }));
  app.get('/', (_req, res) => {
    res.send('ok');
  });
  return app;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); // only the clock, so real requests still work
});
afterEach(() => {
  vi.useRealTimers();
});

describe('rateLimit', () => {
  it('lets requests through until the limit, then answers 429 with Retry-After', async () => {
    const app = appWithLimit(2);

    expect((await request(app).get('/')).status).toBe(200);
    expect((await request(app).get('/')).status).toBe(200);
    const third = await request(app).get('/');

    expect(third.status).toBe(429);
    expect(Number(third.headers['retry-after'])).toBeGreaterThan(0);
    expect(third.body.error.message).toMatch(/too many/i);
  });

  it('starts counting again when the window is over', async () => {
    const app = appWithLimit(1, 1000);
    await request(app).get('/');
    expect((await request(app).get('/')).status).toBe(429);

    vi.setSystemTime(Date.now() + 1500);

    expect((await request(app).get('/')).status).toBe(200);
  });
});
