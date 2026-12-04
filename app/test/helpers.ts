import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import { openDb } from '../src/db.ts';
import { createServer } from '../src/server.ts';

process.env.NODE_ENV = 'test';

export type TestServer = { baseUrl: string; close: () => Promise<void>; db: DatabaseSync };

// Starts the app on a random port with a fresh in-memory database.
export async function startTestServer(): Promise<TestServer> {
  const db = openDb(':memory:');
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    db,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
      }),
  };
}

// Calls the API and returns the status and parsed JSON body.
export async function api(baseUrl: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> {
  const res = await fetch(baseUrl + path, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

// Fixtures, created through the API. Invented data only.
export async function createSession(baseUrl: string, overrides: Record<string, unknown> = {}): Promise<any> {
  const res = await api(baseUrl, 'POST', '/sessions', {
    title: 'Mini Movers',
    ageBand: '2-4',
    startsAt: '2026-12-05T09:00:00Z',
    durationMinutes: 45,
    capacity: 10,
    pricePence: 650,
    ...overrides,
  });
  if (res.status !== 201) throw new Error(`createSession failed: ${res.status}`);
  return res.body;
}

export async function createParent(baseUrl: string): Promise<any> {
  const res = await api(baseUrl, 'POST', '/parents', { firstName: 'Priya', email: 'priya@example.com', phone: '07700 900101' });
  if (res.status !== 201) throw new Error(`createParent failed: ${res.status}`);
  return res.body;
}

export async function createChild(baseUrl: string, parentId: string, ageBand = '2-4'): Promise<any> {
  const res = await api(baseUrl, 'POST', `/parents/${parentId}/children`, { firstName: 'Arlo', ageBand });
  if (res.status !== 201) throw new Error(`createChild failed: ${res.status}`);
  return res.body;
}

export async function createBooking(baseUrl: string, overrides: { capacity?: number; pricePence?: number } = {}): Promise<any> {
  const session = await createSession(baseUrl, overrides);
  const parent = await createParent(baseUrl);
  const child = await createChild(baseUrl, parent.id);
  const res = await api(baseUrl, 'POST', '/bookings', { sessionId: session.id, childId: child.id });
  if (res.status !== 201) throw new Error(`createBooking failed: ${res.status}`);
  return { booking: res.body, session, parent, child };
}
