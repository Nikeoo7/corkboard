import { MongoBoardStore } from './boards/mongo-store.js';
import { MemoryBoardStore, type BoardStore } from './boards/store.js';
import { env } from './config/env.js';
import { createServer } from './server.js';

async function openStore(): Promise<BoardStore> {
  if (!env.MONGODB_URI) {
    console.warn(
      'MONGODB_URI is not set: boards are kept in memory only and are lost when the server stops.',
    );
    return new MemoryBoardStore();
  }
  try {
    const store = await MongoBoardStore.connect(env.MONGODB_URI, env.MONGODB_DB);
    console.log(`Boards are saved in MongoDB (database "${env.MONGODB_DB}")`);
    return store;
  } catch (error) {
    // Only the error message is printed, never the connection string.
    console.error('Could not connect to MongoDB:', error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

const store = await openStore();
const { server, realtime } = createServer({ store });

server.listen(env.PORT, () => {
  console.log(`Corkboard server listening on http://localhost:${env.PORT} (WebSocket at /ws)`);
});

// Stop cleanly when the process is asked to quit (Ctrl+C, or the host redeploying). Every open
// board is saved first, so the last few seconds of work are not lost.
let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal} received, saving boards and shutting down`);
  setTimeout(() => process.exit(1), 10_000).unref(); // never hang forever
  server.close();
  await realtime.close();
  await store.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
