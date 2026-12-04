import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openDb } from './db.ts';
import { log } from './lib/log.ts';
import { createServer } from './server.ts';

const port = Number(process.env.PORT ?? 3000);
const dataDir = join(import.meta.dirname, '..', 'data');

mkdirSync(dataDir, { recursive: true });
const db = openDb(join(dataDir, 'club.db'));

createServer(db).listen(port, () => {
  log.info('server.started', { port });
});
