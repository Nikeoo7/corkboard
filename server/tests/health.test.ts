import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();

describe('GET /api/health', () => {
  it('says the server is up', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.uptimeSeconds).toBe('number');
  });

  it('lets the web app origin call it from a browser (CORS)', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'http://localhost:3100');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3100');
  });

  it('never grants permission to other origins', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    // With one allowed origin, cors always answers with that origin. A browser running on
    // another site sees a mismatch and blocks the response, so what matters is that the
    // other origin is never granted and the header is never a wildcard.
    const allowed = res.headers['access-control-allow-origin'];
    expect(allowed).toBe('http://localhost:3100');
    expect(allowed).not.toBe('https://evil.example');
    expect(allowed).not.toBe('*');
  });
});

describe('unknown routes', () => {
  it('answer 404 with a JSON error', async () => {
    const res = await request(app).get('/api/nope');

    expect(res.status).toBe(404);
    expect(res.body.error.message).toContain('/api/nope');
  });
});
