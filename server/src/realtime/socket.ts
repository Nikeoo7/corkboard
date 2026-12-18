import type { Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { BOARD_ID_PATTERN } from '@corkboard/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import { env } from '../config/env.js';
import { RoomManager } from './rooms.js';

// A full board (200 notes of 500 characters) is around 100 KB; this leaves plenty of room.
const MAX_MESSAGE_BYTES = 1024 * 1024;
const HEARTBEAT_MS = 30_000;

// The y-websocket client connects to <server url>/<board id>, so the board id is the last path part.
const PATH = /^\/ws\/([^/]+)$/;

function refuse(socket: Duplex, status: number, reason: string) {
  socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

/**
 * Lets browsers open a WebSocket at /ws/<board id> on the same port as the HTTP API.
 * Before accepting a connection it checks the path, the page's origin and the board id.
 */
export function attachRealtime(server: HttpServer, rooms = new RoomManager()) {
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

    let boardId: string;
    try {
      boardId = decodeURIComponent(match[1]);
    } catch {
      return refuse(socket, 400, 'Bad Request');
    }
    if (!BOARD_ID_PATTERN.test(boardId)) return refuse(socket, 400, 'Bad Request');

    wss.handleUpgrade(req, socket, head, (ws) => connect(ws, boardId));
  });

  function connect(ws: WebSocket, boardId: string) {
    const room = rooms.join(boardId, ws);

    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    ws.on('error', () => ws.terminate());
    ws.on('close', () => rooms.leave(room, ws));

    ws.on('message', (data, isBinary) => {
      if (!isBinary) return ws.close(1003, 'Messages must be binary');
      try {
        const bytes = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
        room.receive(ws, new Uint8Array(bytes));
      } catch {
        ws.close(1008, 'Invalid message');
      }
    });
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
    close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
