import { BOARD_KEY_PATTERN } from '@corkboard/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { MemoryBoardStore } from '../src/boards/store';
import { createApp } from '../src/app';

function setup(createsPerHour?: number) {
  const store = new MemoryBoardStore();
  return { store, app: createApp({ store, createsPerHour }) };
}

describe('POST /api/boards', () => {
  it('makes a board and returns two different keys', async () => {
    const { app, store } = setup();

    const res = await request(app).post('/api/boards');

    expect(res.status).toBe(201);
    expect(res.body.editKey).toMatch(BOARD_KEY_PATTERN);
    expect(res.body.viewKey).toMatch(BOARD_KEY_PATTERN);
    expect(res.body.editKey).not.toBe(res.body.viewKey);
    expect(store.size).toBe(1);
  });

  it('is never cached, because the answer holds secret keys', async () => {
    const { app } = setup();

    const res = await request(app).post('/api/boards');

    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('stops one address from making too many boards', async () => {
    const { app, store } = setup(2);

    await request(app).post('/api/boards');
    await request(app).post('/api/boards');
    const res = await request(app).post('/api/boards');

    expect(res.status).toBe(429);
    expect(store.size).toBe(2);
  });
});

describe('GET /api/boards/:key', () => {
  it('tells an edit link its mode, and where the view link is', async () => {
    const { app } = setup();
    const { editKey, viewKey } = (await request(app).post('/api/boards')).body;

    const res = await request(app).get(`/api/boards/${editKey}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ mode: 'edit', viewKey });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('tells a view link its mode, and never reveals the edit key', async () => {
    const { app } = setup();
    const { editKey, viewKey } = (await request(app).post('/api/boards')).body;

    const res = await request(app).get(`/api/boards/${viewKey}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ mode: 'view' });
    expect(JSON.stringify(res.body)).not.toContain(editKey);
  });

  it('answers 404 for a key that opens nothing', async () => {
    const { app } = setup();

    const res = await request(app).get(`/api/boards/${'A'.repeat(22)}`);

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Board not found');
  });

  it('answers 404 for something that is not shaped like a key', async () => {
    const { app } = setup();

    expect((await request(app).get('/api/boards/short')).status).toBe(404);
    expect((await request(app).get(`/api/boards/${'x'.repeat(23)}`)).status).toBe(404);
  });
});
