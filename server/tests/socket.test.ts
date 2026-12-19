import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { createServer } from '../src/server';

const ORIGIN = 'http://localhost:3100';

let running: ReturnType<typeof createServer>;
let port: number;
let open: WebSocket[] = [];
let editKey: string;
let viewKey: string;

beforeEach(async () => {
  running = createServer();
  await new Promise<void>((resolve) => running.server.listen(0, resolve));
  port = (running.server.address() as AddressInfo).port;
  ({ editKey, viewKey } = await running.store.create());
});

afterEach(async () => {
  for (const ws of open) ws.terminate();
  open = [];
  await running.realtime.close();
  await new Promise<void>((resolve) => running.server.close(() => resolve()));
});

/**
 * Opens a connection. The server sends its first message the moment the connection is accepted,
 * so we start listening for it right away, before the connection has finished opening.
 */
function connect(path: string, origin: string | undefined = ORIGIN) {
  const ws = new WebSocket(`ws://localhost:${port}${path}`, { headers: origin ? { origin } : {} });
  open.push(ws);
  const firstMessage = new Promise<Buffer>((resolve) =>
    ws.once('message', (data) => resolve(data as Buffer)),
  );
  return new Promise<{ ws: WebSocket; firstMessage: Promise<Buffer> }>((resolve, reject) => {
    ws.once('open', () => resolve({ ws, firstMessage }));
    ws.once('error', reject);
  });
}

/** Tries to connect and reports how the server answered (a status code), without throwing. */
function connectRefused(path: string, origin?: string) {
  return new Promise<number>((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}${path}`, {
      headers: origin ? { origin } : {},
    });
    ws.once('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
    ws.once('open', () => reject(new Error('The connection should have been refused')));
    ws.once('error', () => undefined);
  });
}

const closeCode = (ws: WebSocket) =>
  new Promise<number>((resolve) => ws.once('close', (code) => resolve(code)));

describe('WebSocket endpoint', () => {
  it('accepts a connection to a board and starts the handshake', async () => {
    const { firstMessage } = await connect(`/ws/${editKey}`);

    expect([...(await firstMessage).subarray(0, 2)]).toEqual([0, 0]); // sync step 1
  });

  it('accepts a view link too', async () => {
    const { firstMessage } = await connect(`/ws/${viewKey}`);

    expect([...(await firstMessage).subarray(0, 2)]).toEqual([0, 0]);
  });

  it('refuses a missing or badly shaped key', async () => {
    expect(await connectRefused('/ws', ORIGIN)).toBe(404);
    expect(await connectRefused('/ws/', ORIGIN)).toBe(404);
    expect(await connectRefused('/ws/board-1', ORIGIN)).toBe(400);
    expect(await connectRefused('/ws/bad%20id', ORIGIN)).toBe(400);
    expect(await connectRefused('/ws/%E0%A4%A', ORIGIN)).toBe(400);
  });

  it('refuses a well-formed key that belongs to no board', async () => {
    expect(await connectRefused(`/ws/${'A'.repeat(22)}`, ORIGIN)).toBe(404);
  });

  it('refuses pages from another website', async () => {
    expect(await connectRefused(`/ws/${editKey}`, 'https://evil.example')).toBe(403);
  });

  it('refuses other paths', async () => {
    expect(await connectRefused(`/elsewhere/${editKey}`, ORIGIN)).toBe(404);
  });

  it('closes a connection that sends text instead of binary', async () => {
    const { ws } = await connect(`/ws/${editKey}`);
    const closed = closeCode(ws);

    ws.send('hello');

    expect(await closed).toBe(1003);
  });

  it('closes a connection that sends a broken message', async () => {
    const { ws } = await connect(`/ws/${editKey}`);
    const closed = closeCode(ws);

    ws.send(new Uint8Array([0, 9]), { binary: true }); // sync message of a kind that does not exist

    expect(await closed).toBe(1008);
  });

  it('still answers normal HTTP requests on the same port', async () => {
    const res = await fetch(`http://localhost:${port}/api/health`);
    expect(res.status).toBe(200);
  });

  it('frees a board once everyone has left', async () => {
    const { ws } = await connect(`/ws/${editKey}`);
    expect(running.realtime.rooms.roomCount).toBe(1);

    const closed = closeCode(ws);
    ws.close();
    await closed;

    // The board is saved first, so it is freed a moment later.
    await vi.waitFor(() => expect(running.realtime.rooms.roomCount).toBe(0));
  });

  it('closes a connection that sends far too many messages', async () => {
    const { ws } = await connect(`/ws/${editKey}`);
    const closed = closeCode(ws);

    for (let i = 0; i < 600; i++) ws.send(new Uint8Array([3]), { binary: true });

    expect(await closed).toBe(1008);
  });
});
