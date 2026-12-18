import type { Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { BOARD_ID_PATTERN, clientMessageSchema } from '@corkboard/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import { env } from '../config/env';
import { RoomManager, type Client } from './rooms';

const MAX_MESSAGE_BYTES = 64 * 1024;
const HEARTBEAT_MS = 30_000;

function refuse(socket: Duplex, status: number, reason: string) {
  socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

/**
 * Lets browsers open a WebSocket at /ws?board=<id> on the same port as the HTTP API.
 * Before accepting a connection it checks the path, the page's origin and the board id.
 */
export function attachRealtime(server: HttpServer, rooms = new RoomManager()) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  const alive = new WeakSet<WebSocket>();

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '', 'http://localhost');
    if (url.pathname !== '/ws') return refuse(socket, 404, 'Not Found');

    // Browsers always send the page's origin. Refusing other origins stops a random website
    // from opening a connection to this server in a visitor's browser.
    const origin = req.headers.origin;
    if (origin !== undefined && origin !== env.CLIENT_ORIGIN)
      return refuse(socket, 403, 'Forbidden');

    const boardId = url.searchParams.get('board') ?? '';
    if (!BOARD_ID_PATTERN.test(boardId)) return refuse(socket, 400, 'Bad Request');

    wss.handleUpgrade(req, socket, head, (ws) => connect(ws, boardId));
  });

  function connect(ws: WebSocket, boardId: string) {
    const client: Client = {
      send(message) {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
      },
    };

    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    ws.on('error', () => ws.terminate());
    ws.on('close', () => rooms.leave(boardId, client));

    ws.on('message', (data, isBinary) => {
      let json: unknown;
      try {
        if (isBinary) throw new Error('binary');
        json = JSON.parse(data.toString());
      } catch {
        return ws.close(1003, 'Messages must be JSON text');
      }
      const message = clientMessageSchema.safeParse(json);
      if (!message.success) return ws.close(1008, 'Invalid message');
      rooms.receive(boardId, client, message.data.action);
    });

    rooms.join(boardId, client);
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
