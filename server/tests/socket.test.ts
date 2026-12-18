import type { AddressInfo } from 'node:net';
import { createNote, type Note } from '@corkboard/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createServer } from '../src/server';

const ORIGIN = 'http://localhost:3100';

let running: ReturnType<typeof createServer>;
let port: number;
let open: WebSocket[] = [];

beforeEach(async () => {
  running = createServer();
  await new Promise<void>((resolve) => running.server.listen(0, resolve));
  port = (running.server.address() as AddressInfo).port;
});

afterEach(async () => {
  for (const ws of open) ws.terminate();
  open = [];
  running.realtime.close();
  await new Promise<void>((resolve) => running.server.close(() => resolve()));
});

/** Opens a connection and collects every message, so none is missed. */
async function connect(path: string, origin: string | undefined = ORIGIN) {
  const ws = new WebSocket(`ws://localhost:${port}${path}`, { headers: origin ? { origin } : {} });
  open.push(ws);
  const inbox: unknown[] = [];
  const waiting: Array<(message: unknown) => void> = [];
  ws.on('message', (data) => {
    const message = JSON.parse(data.toString());
    const next = waiting.shift();
    if (next) next(message);
    else inbox.push(message);
  });
  await new Promise<void>((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  return {
    ws,
    next: () =>
      new Promise<unknown>((resolve) => {
        if (inbox.length > 0) resolve(inbox.shift());
        else waiting.push(resolve);
      }),
  };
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

const addNote = (note: Note) => JSON.stringify({ type: 'action', action: { type: 'add', note } });

describe('WebSocket endpoint', () => {
  it('sends the board as soon as someone connects', async () => {
    const a = await connect('/ws?board=t1');
    expect(await a.next()).toEqual({ type: 'snapshot', notes: [] });
  });

  it('passes a change from one person to another, and shows it to a late joiner', async () => {
    const a = await connect('/ws?board=t2');
    await a.next();
    const b = await connect('/ws?board=t2');
    await b.next();

    const note = createNote(0, 'n1');
    a.ws.send(addNote(note));
    expect(await b.next()).toEqual({ type: 'action', action: { type: 'add', note } });

    const late = await connect('/ws?board=t2');
    expect(await late.next()).toEqual({ type: 'snapshot', notes: [note] });
  });

  it('refuses a missing or invalid board id', async () => {
    expect(await connectRefused('/ws', ORIGIN)).toBe(400);
    expect(await connectRefused('/ws?board=bad%20id', ORIGIN)).toBe(400);
  });

  it('refuses pages from another website', async () => {
    expect(await connectRefused('/ws?board=t3', 'https://evil.example')).toBe(403);
  });

  it('refuses other paths', async () => {
    expect(await connectRefused('/elsewhere?board=t3', ORIGIN)).toBe(404);
  });

  it('closes the connection of someone who sends nonsense', async () => {
    const a = await connect('/ws?board=t4');
    await a.next();
    const closed = new Promise<number>((resolve) => a.ws.once('close', (code) => resolve(code)));

    a.ws.send(JSON.stringify({ type: 'action', action: { type: 'replace', notes: [] } }));

    expect(await closed).toBe(1008);
  });

  it('still answers normal HTTP requests on the same port', async () => {
    const res = await fetch(`http://localhost:${port}/api/health`);
    expect(res.status).toBe(200);
  });
});
