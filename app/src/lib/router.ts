import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { sendError } from './http.ts';
import { log } from './log.ts';

export type Context = {
  req: IncomingMessage;
  res: ServerResponse;
  params: Record<string, string>;
  query: Record<string, string>;
  db: DatabaseSync;
};

export type Handler = (ctx: Context) => void | Promise<void>;

type Route = { method: string; segments: string[]; handler: Handler };

export type Router = {
  get: (path: string, handler: Handler) => void;
  post: (path: string, handler: Handler) => void;
  patch: (path: string, handler: Handler) => void;
  delete: (path: string, handler: Handler) => void;
  handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
};

function splitPath(path: string): string[] {
  return path.split('/').filter((segment) => segment !== '');
}

// Returns the :param values if `segments` matches the route pattern, otherwise null.
function matchRoute(pattern: string[], segments: string[]): Record<string, string> | null {
  if (pattern.length !== segments.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i].startsWith(':')) params[pattern[i].slice(1)] = decodeURIComponent(segments[i]);
    else if (pattern[i] !== segments[i]) return null;
  }
  return params;
}

export function createRouter(db: DatabaseSync): Router {
  const routes: Route[] = [];
  const add = (method: string) => (path: string, handler: Handler) => {
    routes.push({ method, segments: splitPath(path), handler });
  };

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const segments = splitPath(url.pathname);
    const query = Object.fromEntries(url.searchParams);

    for (const route of routes) {
      if (route.method !== req.method) continue;
      const params = matchRoute(route.segments, segments);
      if (!params) continue;
      try {
        await route.handler({ req, res, params, query, db });
      } catch (err) {
        log.error('http.unhandled_error', { method: req.method ?? '', path: url.pathname, error: err instanceof Error ? err.name : 'unknown' });
        if (!res.headersSent) sendError(res, 500, 'internal_error', 'Something went wrong');
      }
      return;
    }
    sendError(res, 404, 'not_found', 'Route not found');
  }

  return { get: add('GET'), post: add('POST'), patch: add('PATCH'), delete: add('DELETE'), handle };
}
