import type { Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { BOARD_KEY_PATTERN } from '@corkboard/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import type { BoardAccess, BoardStore } from '../boards/store.js';
import { env } from '../config/env.js';
import { RoomManager, type Room } from './rooms.js';
import { TokenBucket } from './token-bucket.js';

// A full board (200 notes of 500 characters) is around 100 KB; this leaves plenty of room.
const MAX_MESSAGE_BYTES = 1024 * 1024;
const HEARTBEAT_MS = 30_000;

// How fast one connection may send: a burst of 200, then 100 a second. Typing, dragging and mouse
// pointers stay far below this; a script flooding the server does not.
const BURST_MESSAGES = 200;
const MESSAGES_PER_SECOND = 100;

// Messages that arrive while the board is still loading wait in line; this is the longest line.
const MAX_WAITING_MESSAGES = 100;

// The y-websocket client connects to <server url>/<key>, so the board key is the last path part.
const PATH = /^\/ws\/([^/]+)$/;

function refuse(socket: Duplex, status: number, reason: string) {
  if (socket.destroyed) return;
  socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

/**
 * Lets browsers open a WebSocket at /ws/<key> on the same port as the HTTP API. The key says which
 * board to open and whether this link may change it. Before accepting a connection the server
 * checks the path, the page's origin, and that the key belongs to a board.
 */
export function attachRealtime(
  server: HttpServer,
  store: BoardStore,
  rooms: RoomManager = new RoomManager(store),
) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  const alive = new WeakSet<WebSocket>();

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '', 'http://localhost');
    const match = PATH.exec(url.pathname);
    if (!match) return refuse(socket, 404, 'Not Found');

    // Browsers always send the page's origin. Refusing other origins stops a random website
    // from opening a connection to this server in a visitor's browser.
    const origin = req.headers.origin;
    if (origin !== undefined && origin !== env.CLIENT_ORIGIN)
      return refuse(socket, 403, 'Forbidden');

    let key: string;
    try {
      key = decodeURIComponent(match[1]);
    } catch {
      return refuse(socket, 400, 'Bad Request');
    }
    if (!BOARD_KEY_PATTERN.test(key)) return refuse(socket, 400, 'Bad Request');

    // Looking up the key asks the database, which takes a moment. If the browser gives up meanwhile,
    // the socket reports an error and we just let it go.
    socket.on('error', () => socket.destroy());
    store.resolve(key).then(
      (access) => {
        if (!access) return refuse(socket, 404, 'Not Found');
        if (socket.destroyed) return;
        wss.handleUpgrade(req, socket, head, (ws) => void connect(ws, access));
      },
      () => refuse(socket, 503, 'Service Unavailable'),
    );
  });

  async function connect(ws: WebSocket, access: BoardAccess) {
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    ws.on('error', () => ws.terminate());

    const bucket = new TokenBucket(BURST_MESSAGES, MESSAGES_PER_SECOND);
    const waiting: Uint8Array[] = []; // messages that arrived before the board finished loading
    let room: Room | null = null;
    let closed = false;

    const handle = (target: Room, bytes: Uint8Array) => {
      try {
        target.receive(ws, bytes);
      } catch {
        ws.close(1008, 'Invalid message');
      }
    };

    ws.on('close', () => {
      closed = true;
      if (room) rooms.leave(room, ws);
    });

    // The listener is attached before the board is loaded: the browser starts talking at once,
    // and a message that arrives while nobody is listening is lost for good.
    ws.on('message', (data, isBinary) => {
      if (!isBinary) return ws.close(1003, 'Messages must be binary');
      if (!bucket.take()) return ws.close(1008, 'Too many messages');
      const bytes = new Uint8Array(
        Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer),
      );
      if (room) return handle(room, bytes);
      if (waiting.length >= MAX_WAITING_MESSAGES) return ws.close(1008, 'Too many messages');
      waiting.push(bytes);
    });

    try {
      room = await rooms.join(access.boardId, ws, access.mode);
    } catch (error) {
      console.error(`Could not open board ${access.boardId}:`, error);
      ws.close(1011, 'Board unavailable');
      return;
    }
    // The browser may have left while the board was loading.
    if (closed) return rooms.leave(room, ws);

    for (const bytes of waiting.splice(0)) handle(room, bytes);
  }

  // Every 30 seconds: drop connections that did not answer the last ping (closed laptops, lost Wi-Fi).
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  return {
    rooms,
    /** Disconnects everyone and saves every open board. */
    async close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      await rooms.closeAll();
    },
  };
}
