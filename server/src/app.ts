import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { MemoryBoardStore, type BoardStore } from './boards/store.js';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { boardsRouter } from './routes/boards.js';
import healthRouter from './routes/health.js';

interface AppOptions {
  store?: BoardStore;
  createsPerHour?: number;
  /** How many proxies are in front of the server (see TRUST_PROXY). */
  trustProxy?: number;
}

// Building the app in a function (separate from listen) lets tests create it without a real server.
export function createApp({
  store = new MemoryBoardStore(),
  createsPerHour,
  trustProxy = env.TRUST_PROXY,
}: AppOptions = {}) {
  const app = express();
  // Behind a proxy every request seems to come from the proxy. This tells Express to read the
  // visitor's real address from the proxy's X-Forwarded-For header, but only that many hops deep.
  if (trustProxy > 0) app.set('trust proxy', trustProxy);

  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGIN }));
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/boards', boardsRouter(store, { createsPerHour }));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
