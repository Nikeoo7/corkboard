import { env } from './config/env.js';
import { createServer } from './server.js';

const { server, realtime } = createServer();

server.listen(env.PORT, () => {
  console.log(`Corkboard server listening on http://localhost:${env.PORT} (WebSocket at /ws)`);
});

// Stop cleanly when the process is asked to quit (Ctrl+C, or the host redeploying).
function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`);
  realtime.close();
  server.close(() => process.exit(0));
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
