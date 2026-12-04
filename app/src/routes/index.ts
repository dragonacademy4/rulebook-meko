import type { Router } from '../lib/router.ts';
import { register as registerBookings } from './bookings.ts';
import { register as registerChildren } from './children.ts';
import { register as registerParents } from './parents.ts';
import { register as registerPayments } from './payments.ts';
import { register as registerSessions } from './sessions.ts';

// Every route module is registered here.
export function registerRoutes(router: Router): void {
  registerSessions(router);
  registerParents(router);
  registerChildren(router);
  registerBookings(router);
  registerPayments(router);
}
