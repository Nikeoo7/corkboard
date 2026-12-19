import { createServer as createHttpServer } from 'node:http';
import { createApp } from './app.js';
import { MemoryBoardStore, type BoardStore } from './boards/store.js';
import { RoomManager } from './realtime/rooms.js';
import type { SaverTiming } from './realtime/saver.js';
import { attachRealtime } from './realtime/socket.js';

interface ServerOptions {
  /** Where boards are saved. Without it they only live in memory. */
  store?: BoardStore;
  /** How often boards are saved (tests make this fast). */
  saveTiming?: SaverTiming;
  /** How many boards one address may create per hour. */
  createsPerHour?: number;
}

/** The HTTP API and the WebSocket endpoint, sharing one port. */
export function createServer({
  store = new MemoryBoardStore(),
  saveTiming,
  createsPerHour,
}: ServerOptions = {}) {
  const server = createHttpServer(createApp({ store, createsPerHour }));
  const realtime = attachRealtime(server, store, new RoomManager(store, saveTiming));
  return { server, realtime, store };
}
