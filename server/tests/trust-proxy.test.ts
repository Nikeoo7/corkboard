import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { MemoryBoardStore } from '../src/boards/store';
import { createApp } from '../src/app';

/** Makes one board as a visitor who says (in the proxy header) that they come from `address`. */
function create(app: ReturnType<typeof createApp>, address: string) {
  return request(app).post('/api/boards').set('X-Forwarded-For', address);
}

describe('trust proxy and the rate limiter', () => {
  it('without a proxy, a faked header changes nothing: the limit still applies', async () => {
    const app = createApp({ store: new MemoryBoardStore(), createsPerHour: 1, trustProxy: 0 });

    expect((await create(app, '1.1.1.1')).status).toBe(201);
    expect((await create(app, '2.2.2.2')).status).toBe(429);
  });

  it('behind one proxy, each real visitor address gets its own limit', async () => {
    const app = createApp({ store: new MemoryBoardStore(), createsPerHour: 1, trustProxy: 1 });

    expect((await create(app, '1.1.1.1')).status).toBe(201);
    expect((await create(app, '1.1.1.1')).status).toBe(429);
    expect((await create(app, '2.2.2.2')).status).toBe(201);
  });
});
