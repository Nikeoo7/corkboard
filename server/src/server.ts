import { createServer as createHttpServer } from 'node:http';
import { createApp } from './app.js';
import { attachRealtime } from './realtime/socket.js';

/** The HTTP API and the WebSocket endpoint, sharing one port. */
export function createServer() {
  const server = createHttpServer(createApp());
  const realtime = attachRealtime(server);
  return { server, realtime };
}
