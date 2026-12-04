import { createServer as createHttpServer, type Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { createRouter } from './lib/router.ts';
import { registerRoutes } from './routes/index.ts';

export function createServer(db: DatabaseSync): Server {
  const router = createRouter(db);
  registerRoutes(router);
  return createHttpServer((req, res) => {
    void router.handle(req, res);
  });
}
